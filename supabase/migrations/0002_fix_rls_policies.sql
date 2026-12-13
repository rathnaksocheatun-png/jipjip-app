-- JiPJiP migration 0002: repair RLS membership checks and friend-request transitions.
-- Safe to apply after 0001 on an existing database.

create or replace function public.is_conversation_member(_conversation_id uuid, _user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = _conversation_id
      and cm.user_id = _user_id
  );
$$;
revoke all on function public.is_conversation_member(uuid, uuid) from public;
grant execute on function public.is_conversation_member(uuid, uuid) to authenticated;

drop policy if exists "Members can view conversations" on public.conversations;
create policy "Members can view conversations" on public.conversations
 for select to authenticated using (public.is_conversation_member(id,auth.uid()));

drop policy if exists "Members can view membership" on public.conversation_members;
create policy "Members can view membership" on public.conversation_members
 for select to authenticated using (public.is_conversation_member(conversation_id,auth.uid()));

drop policy if exists "Members can read messages" on public.messages;
create policy "Members can read messages" on public.messages
 for select to authenticated using (public.is_conversation_member(conversation_id,auth.uid()));

drop policy if exists "Members can send as self" on public.messages;
create policy "Members can send as self" on public.messages
 for insert to authenticated
 with check (sender_id=auth.uid() and public.is_conversation_member(conversation_id,auth.uid()));

drop policy if exists "Participants can respond to request" on public.friend_requests;
drop policy if exists "Receiver can respond to request" on public.friend_requests;
create policy "Receiver can respond to request" on public.friend_requests
 for update to authenticated
 using (auth.uid()=receiver_id and status='pending')
 with check (auth.uid()=receiver_id and status in ('accepted','rejected'));

drop policy if exists "Sender can cancel request" on public.friend_requests;
create policy "Sender can cancel request" on public.friend_requests
 for update to authenticated
 using (auth.uid()=sender_id and status='pending')
 with check (auth.uid()=sender_id and status='cancelled');
