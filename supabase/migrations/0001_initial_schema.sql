-- JiPJiP initial schema. No calling tables or call-related infrastructure.
create extension if not exists pgcrypto;
create type public.friend_request_status as enum ('pending','accepted','rejected','cancelled');
create type public.message_kind as enum ('text','image','video','audio','location','system');
create type public.report_status as enum ('pending','reviewing','resolved','rejected');
create type public.app_role as enum ('user','moderator','admin','super_admin');

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 username varchar(20) unique,
 full_name varchar(80) not null default '',
 avatar_url text,
 bio varchar(300), country text, province text,
 role public.app_role not null default 'user',
 is_suspended boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint username_format check (username is null or username ~ '^[A-Za-z0-9_]{4,20}$')
);
create table public.friend_requests (
 id uuid primary key default gen_random_uuid(), sender_id uuid not null references public.profiles(id) on delete cascade,
 receiver_id uuid not null references public.profiles(id) on delete cascade,
 status public.friend_request_status not null default 'pending', created_at timestamptz not null default now(), responded_at timestamptz,
 check(sender_id<>receiver_id)
);
create unique index one_pending_friend_request_pair on public.friend_requests(least(sender_id,receiver_id),greatest(sender_id,receiver_id)) where status='pending';
create table public.friendships (
 id uuid primary key default gen_random_uuid(), user_a uuid not null references public.profiles(id) on delete cascade,
 user_b uuid not null references public.profiles(id) on delete cascade, created_at timestamptz not null default now(),
 check(user_a<user_b), unique(user_a,user_b)
);
create table public.blocks (
 blocker_id uuid not null references public.profiles(id) on delete cascade, blocked_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(blocker_id,blocked_id), check(blocker_id<>blocked_id)
);
create table public.conversations (
 id uuid primary key default gen_random_uuid(), kind text not null default 'direct' check(kind in ('direct','group')),
 title text, created_by uuid not null references public.profiles(id), created_at timestamptz not null default now()
);
create table public.conversation_members (
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 member_role text not null default 'member' check(member_role in ('owner','admin','moderator','member')),
 joined_at timestamptz not null default now(), primary key(conversation_id,user_id)
);
create table public.messages (
 id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.conversations(id) on delete cascade,
 sender_id uuid not null references public.profiles(id), kind public.message_kind not null default 'text',
 body text, media_path text, duration_seconds integer, reply_to uuid references public.messages(id),
 created_at timestamptz not null default now(), deleted_for_everyone_at timestamptz,
 check(duration_seconds is null or duration_seconds between 0 and 3600),
 check((kind='text' and body is not null) or kind<>'text')
);
create index messages_conversation_created_idx on public.messages(conversation_id,created_at desc);
create table public.location_shares (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete cascade,
 latitude double precision not null check(latitude between -90 and 90), longitude double precision not null check(longitude between -180 and 180),
 label text, expires_at timestamptz not null, revoked_at timestamptz, created_at timestamptz not null default now(),
 check(expires_at>created_at)
);
create table public.location_share_recipients (
 share_id uuid not null references public.location_shares(id) on delete cascade,
 recipient_id uuid not null references public.profiles(id) on delete cascade, primary key(share_id,recipient_id)
);
create table public.notifications (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null, title text not null, body text, read_at timestamptz, created_at timestamptz not null default now()
);
create table public.reports (
 id uuid primary key default gen_random_uuid(), reporter_id uuid not null references public.profiles(id),
 reported_user_id uuid references public.profiles(id), category text not null, description text,
 status public.report_status not null default 'pending', created_at timestamptz not null default now(), reviewed_at timestamptz
);

-- Profiles are discoverable only by authenticated users; sensitive fields are not stored here.
-- SECURITY DEFINER helper avoids recursive RLS checks on conversation_members.
create or replace function public.is_conversation_member(_conversation_id uuid, _user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $func$
  select exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = _conversation_id
      and cm.user_id = _user_id
  );
$func$;
revoke all on function public.is_conversation_member(uuid, uuid) from public;
grant execute on function public.is_conversation_member(uuid, uuid) to authenticated;

alter table public.profiles enable row level security;
create policy "Authenticated users can read basic profiles" on public.profiles for select to authenticated using (true);
create policy "Users can insert own profile" on public.profiles for insert to authenticated with check (auth.uid()=id and role='user');
create policy "Users can update own profile" on public.profiles for update to authenticated using (auth.uid()=id) with check (auth.uid()=id and role='user');

alter table public.friend_requests enable row level security;
create policy "Participants can view requests" on public.friend_requests for select to authenticated using (auth.uid() in (sender_id,receiver_id));
create policy "Sender can create request" on public.friend_requests for insert to authenticated with check (auth.uid()=sender_id and status='pending');
create policy "Receiver can respond to request" on public.friend_requests
 for update to authenticated
 using (auth.uid()=receiver_id and status='pending')
 with check (auth.uid()=receiver_id and status in ('accepted','rejected'));
create policy "Sender can cancel request" on public.friend_requests
 for update to authenticated
 using (auth.uid()=sender_id and status='pending')
 with check (auth.uid()=sender_id and status='cancelled');

alter table public.friendships enable row level security;
create policy "Friends can view own friendship" on public.friendships for select to authenticated using (auth.uid() in (user_a,user_b));

alter table public.blocks enable row level security;
create policy "Users manage own blocks" on public.blocks for all to authenticated using (auth.uid()=blocker_id) with check (auth.uid()=blocker_id);

alter table public.conversations enable row level security;
create policy "Members can view conversations" on public.conversations
 for select to authenticated using (public.is_conversation_member(id,auth.uid()));
alter table public.conversation_members enable row level security;
create policy "Members can view membership" on public.conversation_members
 for select to authenticated using (public.is_conversation_member(conversation_id,auth.uid()));
alter table public.messages enable row level security;
create policy "Members can read messages" on public.messages
 for select to authenticated using (public.is_conversation_member(conversation_id,auth.uid()));
create policy "Members can send as self" on public.messages
 for insert to authenticated
 with check (sender_id=auth.uid() and public.is_conversation_member(conversation_id,auth.uid()));

alter table public.location_shares enable row level security;
create policy "Owner can manage location shares" on public.location_shares for all to authenticated using (owner_id=auth.uid()) with check (owner_id=auth.uid());
alter table public.location_share_recipients enable row level security;
create policy "Owner or recipient can view recipients" on public.location_share_recipients for select to authenticated using (recipient_id=auth.uid() or exists(select 1 from public.location_shares s where s.id=share_id and s.owner_id=auth.uid()));

alter table public.notifications enable row level security;
create policy "Users view own notifications" on public.notifications for select to authenticated using (user_id=auth.uid());
create policy "Users mark own notifications read" on public.notifications for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
alter table public.reports enable row level security;
create policy "Users submit reports" on public.reports for insert to authenticated with check (reporter_id=auth.uid());
create policy "Users view own reports" on public.reports for select to authenticated using (reporter_id=auth.uid());

-- Create a basic profile when a new Auth user is created.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into public.profiles(id,full_name) values(new.id,coalesce(new.raw_user_meta_data->>'full_name','')); return new; end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
