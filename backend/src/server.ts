import express from 'express';
import { randomUUID } from 'node:crypto';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env,isSupabaseConfigured } from './env.js';
import { supabaseAdmin,supabasePublic } from './supabase.js';
import { requireAuth,type AuthRequest } from './auth.js';

const app=express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({origin:env.APP_ORIGIN,methods:['GET','POST','PATCH','DELETE'],allowedHeaders:['Content-Type','Authorization']}));
app.use(express.json({limit:'12mb'}));
app.use('/api',rateLimit({windowMs:60_000,limit:100,standardHeaders:true,legacyHeaders:false}));

const authLimiter=rateLimit({windowMs:15*60_000,limit:10,standardHeaders:true,legacyHeaders:false,message:{error:'Too many authentication attempts. Please try again later.'}});
const registerSchema=z.object({
  email:z.string().trim().email().max(254),
  password:z.string().min(8).max(128),
  fullName:z.string().trim().min(1).max(80)
});
const loginSchema=z.object({
  email:z.string().trim().email().max(254),
  password:z.string().min(1).max(128)
});

app.get('/healthz',(_req,res)=>res.json({ok:true,service:'jipjip-api'}));
app.get('/readyz',(_req,res)=>{
  const ready=isSupabaseConfigured&&Boolean(supabaseAdmin);
  res.status(ready?200:503).json({ready,dependencies:{supabase:ready}});
});

// Read-only connectivity check. Safe diagnostic details stay in server logs.
app.get('/dbz',rateLimit({windowMs:60_000,limit:20,standardHeaders:true,legacyHeaders:false}),async(_req,res)=>{
  if(!supabaseAdmin)return res.status(503).json({ok:false,database:'not_configured'});
  try {
    const {error}=await supabaseAdmin.from('profiles').select('id').limit(1);
    if(error) {
      console.error('[dbz] Supabase query failed:', {code:error.code ?? 'unknown',message:error.message});
      return res.status(503).json({ok:false,database:'unavailable'});
    }
    return res.json({ok:true,database:'connected'});
  } catch (error) {
    console.error('[dbz] Unexpected database check failure:',error instanceof Error?error.message:'unknown');
    return res.status(503).json({ok:false,database:'unavailable'});
  }
});

// Create a Supabase Auth user. The database trigger creates the matching profile.
app.post('/api/auth/register',authLimiter,async(req,res)=>{
  if(!supabasePublic)return res.status(503).json({error:'Authentication is not configured'});
  const parsed=registerSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid registration details',details:parsed.error.flatten().fieldErrors});
  const {email,password,fullName}=parsed.data;
  const {data,error}=await supabasePublic.auth.signUp({email,password,options:{data:{full_name:fullName}}});
  if(error) {
    console.warn('[auth/register] Supabase rejected registration:',error.message);
    return res.status(400).json({error:'Could not create account. Check the details or try signing in.'});
  }
  if(!data.user)return res.status(400).json({error:'Account could not be created'});
  if(!data.session)return res.status(202).json({ok:true,verificationRequired:true,message:'Check your email to verify your account.'});
  return res.status(201).json({ok:true,verificationRequired:false,user:{id:data.user.id,email:data.user.email},session:data.session});
});

// Sign in and return the Supabase session to the trusted HTTPS client.
app.post('/api/auth/login',authLimiter,async(req,res)=>{
  if(!supabasePublic)return res.status(503).json({error:'Authentication is not configured'});
  const parsed=loginSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid email or password format'});
  const {email,password}=parsed.data;
  const {data,error}=await supabasePublic.auth.signInWithPassword({email,password});
  if(error||!data.user||!data.session)return res.status(401).json({error:'Email or password is incorrect'});
  return res.json({ok:true,user:{id:data.user.id,email:data.user.email},session:data.session});
});

app.get('/api/me',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const {data,error}=await supabaseAdmin.from('profiles').select('id,username,full_name,avatar_url,country,province,created_at').eq('id',req.user!.id).maybeSingle();
  if(error)return res.status(500).json({error:'Could not load profile'});
  return res.json({user:{id:req.user!.id,email:req.user!.email},profile:data});
});


const profileUpdateSchema=z.object({
  fullName:z.string().trim().min(1).max(80),
  username:z.string().trim().toLowerCase().regex(/^[a-z0-9_]{4,20}$/).or(z.literal('')).optional(),
  bio:z.string().trim().max(300).optional(),
  province:z.string().trim().max(100).optional()
});
app.patch('/api/me/profile',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const parsed=profileUpdateSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'សូមពិនិត្យព័ត៌មានដែលបានបញ្ចូល (Username 4-20 តួអក្សរ)'});
  const input=parsed.data;
  const update={full_name:input.fullName,username:input.username||null,bio:input.bio||null,province:input.province||null,updated_at:new Date().toISOString()};
  const {data,error}=await supabaseAdmin.from('profiles').update(update).eq('id',req.user!.id).select('id,username,full_name,bio,province,avatar_url').single();
  if(error){
    if(error.code==='23505')return res.status(409).json({error:'Username នេះមានអ្នកប្រើរួចហើយ។'});
    return res.status(500).json({error:'មិនអាចរក្សាទុក Profile បានទេ។'});
  }
  return res.json({ok:true,profile:data});
});


const friendRequestSchema=z.object({receiverId:z.string().uuid()});
const friendActionSchema=z.object({action:z.enum(['accept','reject'])});
const blockSchema=z.object({blockedId:z.string().uuid()});

app.get('/api/friends',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const uid=req.user!.id;
  const {data:links,error}=await supabaseAdmin.from('friendships').select('id,user_a,user_b,created_at').or(`user_a.eq.${uid},user_b.eq.${uid}`).order('created_at',{ascending:false});
  if(error)return res.status(500).json({error:'Could not load friends'});
  const ids=(links||[]).map((x:any)=>x.user_a===uid?x.user_b:x.user_a);
  if(!ids.length)return res.json({friends:[]});
  const {data:profiles, error:profileError}=await supabaseAdmin.from('profiles').select('id,username,full_name,avatar_url,province').in('id',ids);
  if(profileError)return res.status(500).json({error:'Could not load friend profiles'});
  const byId=new Map((profiles||[]).map((p:any)=>[p.id,p]));
  return res.json({friends:(links||[]).map((x:any)=>({friendshipId:x.id,createdAt:x.created_at,profile:byId.get(x.user_a===uid?x.user_b:x.user_a)})).filter((x:any)=>x.profile)});
});

app.get('/api/friends/requests',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const uid=req.user!.id;
  const {data:rows,error}=await supabaseAdmin.from('friend_requests').select('id,sender_id,receiver_id,status,created_at').eq('status','pending').or(`sender_id.eq.${uid},receiver_id.eq.${uid}`).order('created_at',{ascending:false});
  if(error)return res.status(500).json({error:'Could not load friend requests'});
  const ids=[...new Set((rows||[]).map((x:any)=>x.sender_id===uid?x.receiver_id:x.sender_id))];
  const {data:profiles}=ids.length?await supabaseAdmin.from('profiles').select('id,username,full_name,avatar_url').in('id',ids):{data:[]};
  const byId=new Map((profiles||[]).map((p:any)=>[p.id,p]));
  return res.json({requests:(rows||[]).map((x:any)=>({id:x.id,direction:x.receiver_id===uid?'incoming':'outgoing',createdAt:x.created_at,profile:byId.get(x.sender_id===uid?x.receiver_id:x.sender_id)})).filter((x:any)=>x.profile)});
});

app.get('/api/friends/search',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const q=String(req.query.q||'').trim();
  if(q.length<2)return res.status(400).json({error:'Enter at least 2 characters to search'});
  if(q.length>80)return res.status(400).json({error:'Search is too long'});
  let query=supabaseAdmin.from('profiles').select('id,username,full_name,avatar_url,province').neq('id',req.user!.id).limit(20);
  if(/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(q))query=query.eq('id',q);
  else query=query.or(`username.ilike.%${q.replace(/[,%()]/g,'') }%,full_name.ilike.%${q.replace(/[,%()]/g,'')}%`);
  const {data,error}=await query;
  if(error)return res.status(500).json({error:'Could not search users'});
  return res.json({users:data||[]});
});

app.post('/api/friends/requests',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const parsed=friendRequestSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid receiver'});
  const senderId=req.user!.id,receiverId=parsed.data.receiverId;
  if(senderId===receiverId)return res.status(400).json({error:'You cannot add yourself'});
  const {data:target}=await supabaseAdmin.from('profiles').select('id').eq('id',receiverId).maybeSingle();
  if(!target)return res.status(404).json({error:'User not found'});
  const {data:blocks}=await supabaseAdmin.from('blocks').select('blocker_id,blocked_id').or(`and(blocker_id.eq.${senderId},blocked_id.eq.${receiverId}),and(blocker_id.eq.${receiverId},blocked_id.eq.${senderId})`).limit(1);
  if(blocks?.length)return res.status(403).json({error:'Friend request is unavailable'});
  const a=senderId<receiverId?senderId:receiverId,b=senderId<receiverId?receiverId:senderId;
  const {data:existingFriend}=await supabaseAdmin.from('friendships').select('id').eq('user_a',a).eq('user_b',b).maybeSingle();
  if(existingFriend)return res.status(409).json({error:'You are already friends'});
  const {data:existing}=await supabaseAdmin.from('friend_requests').select('id,sender_id,receiver_id,status').eq('status','pending').or(`and(sender_id.eq.${senderId},receiver_id.eq.${receiverId}),and(sender_id.eq.${receiverId},receiver_id.eq.${senderId})`).maybeSingle();
  if(existing)return res.status(409).json({error:'A pending request already exists'});
  const {data,error}=await supabaseAdmin.from('friend_requests').insert({sender_id:senderId,receiver_id:receiverId,status:'pending'}).select('id').single();
  if(error)return res.status(500).json({error:'Could not send friend request'});
  return res.status(201).json({ok:true,requestId:data.id});
});

app.patch('/api/friends/requests/:id',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const parsed=friendActionSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid action'});
  const {data:request,error:readError}=await supabaseAdmin.from('friend_requests').select('id,sender_id,receiver_id,status').eq('id',req.params.id).maybeSingle();
  if(readError||!request)return res.status(404).json({error:'Friend request not found'});
  if(request.receiver_id!==req.user!.id||request.status!=='pending')return res.status(403).json({error:'This request cannot be changed'});
  const nextStatus=parsed.data.action==='accept'?'accepted':'rejected';
  const {data:updated,error}=await supabaseAdmin.from('friend_requests').update({status:nextStatus,responded_at:new Date().toISOString()}).eq('id',request.id).eq('status','pending').select('id').maybeSingle();
  if(error||!updated)return res.status(409).json({error:'Request was already handled'});
  if(nextStatus==='accepted'){
    const a=request.sender_id<request.receiver_id?request.sender_id:request.receiver_id;
    const b=request.sender_id<request.receiver_id?request.receiver_id:request.sender_id;
    const {error:friendError}=await supabaseAdmin.from('friendships').upsert({user_a:a,user_b:b},{onConflict:'user_a,user_b',ignoreDuplicates:true});
    if(friendError)return res.status(500).json({error:'Request accepted but friendship could not be created'});
  }
  return res.json({ok:true,status:nextStatus});
});


app.delete('/api/friends/:userId',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const otherId=z.string().uuid().safeParse(req.params.userId);
  if(!otherId.success||otherId.data===req.user!.id)return res.status(400).json({error:'Invalid friend'});
  const currentId=req.user!.id;
  const a=currentId<otherId.data?currentId:otherId.data;
  const b=currentId<otherId.data?otherId.data:currentId;
  const {data,error}=await supabaseAdmin.from('friendships').delete().eq('user_a',a).eq('user_b',b).select('id').maybeSingle();
  if(error)return res.status(500).json({error:'Could not remove friend'});
  if(!data)return res.status(404).json({error:'Friendship not found'});
  return res.json({ok:true});
});

app.post('/api/friends/blocks',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const parsed=blockSchema.safeParse(req.body);
  if(!parsed.success||parsed.data.blockedId===req.user!.id)return res.status(400).json({error:'Invalid user'});
  const blockerId=req.user!.id,blockedId=parsed.data.blockedId;
  const {error}=await supabaseAdmin.from('blocks').upsert({blocker_id:blockerId,blocked_id:blockedId},{onConflict:'blocker_id,blocked_id',ignoreDuplicates:true});
  if(error)return res.status(500).json({error:'Could not block user'});
  const a=blockerId<blockedId?blockerId:blockedId,b=blockerId<blockedId?blockedId:blockerId;
  await supabaseAdmin.from('friendships').delete().eq('user_a',a).eq('user_b',b);
  await supabaseAdmin.from('friend_requests').delete().or(`and(sender_id.eq.${blockerId},receiver_id.eq.${blockedId}),and(sender_id.eq.${blockedId},receiver_id.eq.${blockerId})`);
  return res.json({ok:true});
});

app.delete('/api/friends/blocks/:userId',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const {error}=await supabaseAdmin.from('blocks').delete().eq('blocker_id',req.user!.id).eq('blocked_id',req.params.userId);
  if(error)return res.status(500).json({error:'Could not unblock user'});
  return res.json({ok:true});
});



const createLocationShareSchema=z.object({
 latitude:z.number().min(-90).max(90),
 longitude:z.number().min(-180).max(180),
 label:z.string().trim().max(80).optional(),
 expiresInMinutes:z.number().int().min(5).max(1440),
 recipientIds:z.array(z.string().uuid()).min(1).max(20)
});
app.get('/api/location-shares',requireAuth,async(req:AuthRequest,res)=>{
 if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
 const uid=req.user!.id,now=new Date().toISOString();
 const {data:owned,error:ownedError}=await supabaseAdmin.from('location_shares').select('id,owner_id,latitude,longitude,label,expires_at,created_at').eq('owner_id',uid).is('revoked_at',null).gt('expires_at',now).order('created_at',{ascending:false});
 if(ownedError)return res.status(500).json({error:'Could not load location shares'});
 const {data:received,error:receivedError}=await supabaseAdmin.from('location_share_recipients').select('share_id').eq('recipient_id',uid);
 if(receivedError)return res.status(500).json({error:'Could not load shared locations'});
 const receivedIds=(received||[]).map((x:any)=>x.share_id);
 let incoming:any[]=[];
 if(receivedIds.length){
  const {data,error}=await supabaseAdmin.from('location_shares').select('id,owner_id,latitude,longitude,label,expires_at,created_at').in('id',receivedIds).is('revoked_at',null).gt('expires_at',now);
  if(error)return res.status(500).json({error:'Could not load shared locations'});
  incoming=data||[];
 }
 const all=[...(owned||[]),...incoming],ownerIds=[...new Set(all.map((x:any)=>x.owner_id))];
 const {data:profiles,error:profileError}=ownerIds.length?await supabaseAdmin.from('profiles').select('id,username,full_name').in('id',ownerIds):{data:[],error:null};
 if(profileError)return res.status(500).json({error:'Could not load location owners'});
 const profileMap=new Map((profiles||[]).map((p:any)=>[p.id,p]));
 const shares=await Promise.all(all.map(async(x:any)=>{
  const {data:recipients}=await supabaseAdmin!.from('location_share_recipients').select('recipient_id').eq('share_id',x.id);
  return {...x,owner:profileMap.get(x.owner_id)||null,recipientIds:(recipients||[]).map((r:any)=>r.recipient_id),mine:x.owner_id===uid};
 }));
 return res.json({shares});
});
app.post('/api/location-shares',requireAuth,async(req:AuthRequest,res)=>{
 if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
 const parsed=createLocationShareSchema.safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:'Invalid location sharing details'});
 const uid=req.user!.id,input=parsed.data,recipientIds=[...new Set(input.recipientIds)];
 if(recipientIds.includes(uid))return res.status(400).json({error:'You cannot share with yourself'});
 const {data:friendships,error:friendError}=await supabaseAdmin.from('friendships').select('user_a,user_b').or(`and(user_a.eq.${uid},user_b.in.(${recipientIds.join(',')})),and(user_b.eq.${uid},user_a.in.(${recipientIds.join(',')}))`);
 if(friendError)return res.status(500).json({error:'Could not verify friends'});
 const validFriends=new Set((friendships||[]).map((x:any)=>x.user_a===uid?x.user_b:x.user_a));
 if(recipientIds.some(id=>!validFriends.has(id)))return res.status(403).json({error:'Location can only be shared with confirmed friends'});
 const {data:blocks,error:blockError}=await supabaseAdmin.from('blocks').select('blocker_id,blocked_id').or(`and(blocker_id.eq.${uid},blocked_id.in.(${recipientIds.join(',')})),and(blocked_id.eq.${uid},blocker_id.in.(${recipientIds.join(',')}))`);
 if(blockError)return res.status(500).json({error:'Could not verify privacy settings'});
 if(blocks?.length)return res.status(403).json({error:'Location sharing is unavailable for one or more selected friends'});
 const expiresAt=new Date(Date.now()+input.expiresInMinutes*60_000).toISOString();
 const {data:share,error}=await supabaseAdmin.from('location_shares').insert({owner_id:uid,latitude:input.latitude,longitude:input.longitude,label:input.label||null,expires_at:expiresAt}).select('id,owner_id,latitude,longitude,label,expires_at,created_at').single();
 if(error||!share)return res.status(500).json({error:'Could not create location share'});
 const {error:recipientError}=await supabaseAdmin.from('location_share_recipients').insert(recipientIds.map(recipient_id=>({share_id:share.id,recipient_id})));
 if(recipientError){await supabaseAdmin.from('location_shares').delete().eq('id',share.id).eq('owner_id',uid);return res.status(500).json({error:'Could not save location recipients'});}
 return res.status(201).json({ok:true,share:{...share,recipientIds,mine:true}});
});
app.post('/api/location-shares/:id/revoke',requireAuth,async(req:AuthRequest,res)=>{
 if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
 const id=z.string().uuid().safeParse(req.params.id);
 if(!id.success)return res.status(400).json({error:'Invalid location share'});
 const {data,error}=await supabaseAdmin.from('location_shares').update({revoked_at:new Date().toISOString()}).eq('id',id.data).eq('owner_id',req.user!.id).is('revoked_at',null).select('id').maybeSingle();
 if(error)return res.status(500).json({error:'Could not stop location sharing'});
 if(!data)return res.status(404).json({error:'Active location share not found'});
 return res.json({ok:true});
});

const directChatSchema=z.object({friendId:z.string().uuid()});
const sendMessageSchema=z.object({body:z.string().trim().min(1).max(4000)});

async function isChatMember(conversationId:string,userId:string){
  const {data,error}=await supabaseAdmin!.from('conversation_members').select('conversation_id').eq('conversation_id',conversationId).eq('user_id',userId).maybeSingle();
  return !error&&Boolean(data);
}

app.get('/api/chats',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const uid=req.user!.id;
  const {data:members,error}=await supabaseAdmin.from('conversation_members').select('conversation_id,member_role,joined_at').eq('user_id',uid).order('joined_at',{ascending:false});
  if(error)return res.status(500).json({error:'Could not load chats'});
  const ids=(members||[]).map((m:any)=>m.conversation_id);
  if(!ids.length)return res.json({chats:[]});
  const {data:conversations,error:convError}=await supabaseAdmin.from('conversations').select('id,kind,title,created_at').in('id',ids).order('created_at',{ascending:false});
  if(convError)return res.status(500).json({error:'Could not load conversations'});
  const {data:allMembers,error:memberError}=await supabaseAdmin.from('conversation_members').select('conversation_id,user_id').in('conversation_id',ids);
  if(memberError)return res.status(500).json({error:'Could not load chat members'});
  const otherIds=[...new Set((allMembers||[]).filter((m:any)=>m.user_id!==uid).map((m:any)=>m.user_id))];
  const {data:profiles,error:profileError}=otherIds.length?await supabaseAdmin.from('profiles').select('id,username,full_name,avatar_url').in('id',otherIds):{data:[],error:null};
  if(profileError)return res.status(500).json({error:'Could not load chat profiles'});
  const profileById=new Map((profiles||[]).map((p:any)=>[p.id,p]));
  const memberByConversation=new Map<string,any[]>();
  for(const m of allMembers||[]){const list=memberByConversation.get(m.conversation_id)||[];list.push(m);memberByConversation.set(m.conversation_id,list);}
  const chats=await Promise.all((conversations||[]).map(async(c:any)=>{
    const others=(memberByConversation.get(c.id)||[]).filter((m:any)=>m.user_id!==uid).map((m:any)=>profileById.get(m.user_id)).filter(Boolean);
    const {data:last}=await supabaseAdmin!.from('messages').select('id,body,kind,created_at,sender_id').eq('conversation_id',c.id).is('deleted_for_everyone_at',null).order('created_at',{ascending:false}).limit(1).maybeSingle();
    return {id:c.id,kind:c.kind,title:c.title,others,lastMessage:last||null};
  }));
  return res.json({chats});
});

app.post('/api/chats/direct',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const parsed=directChatSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid friend'});
  const uid=req.user!.id,friendId=parsed.data.friendId;
  if(uid===friendId)return res.status(400).json({error:'Cannot start a chat with yourself'});
  const a=uid<friendId?uid:friendId,b=uid<friendId?friendId:uid;
  const {data:friendship}=await supabaseAdmin.from('friendships').select('id').eq('user_a',a).eq('user_b',b).maybeSingle();
  if(!friendship)return res.status(403).json({error:'Chat is available only between confirmed friends'});
  const {data:blocks}=await supabaseAdmin.from('blocks').select('blocker_id').or(`and(blocker_id.eq.${uid},blocked_id.eq.${friendId}),and(blocker_id.eq.${friendId},blocked_id.eq.${uid})`).limit(1);
  if(blocks?.length)return res.status(403).json({error:'Chat is unavailable'});
  const {data:mine}=await supabaseAdmin.from('conversation_members').select('conversation_id').eq('user_id',uid);
  const conversationIds=(mine||[]).map((m:any)=>m.conversation_id);
  if(conversationIds.length){
    const {data:directs}=await supabaseAdmin.from('conversations').select('id').in('id',conversationIds).eq('kind','direct');
    const directIds=(directs||[]).map((c:any)=>c.id);
    if(directIds.length){
      const {data:shared}=await supabaseAdmin.from('conversation_members').select('conversation_id').eq('user_id',friendId).in('conversation_id',directIds);
      const existingConversationId=shared?.[0]?.conversation_id;if(existingConversationId)return res.json({ok:true,conversationId:existingConversationId,existing:true});
    }
  }
  const {data:conversation,error:createError}=await supabaseAdmin.from('conversations').insert({kind:'direct',created_by:uid}).select('id').single();
  if(createError||!conversation)return res.status(500).json({error:'Could not create chat'});
  const {error:membersError}=await supabaseAdmin.from('conversation_members').insert([{conversation_id:conversation.id,user_id:uid,member_role:'member'},{conversation_id:conversation.id,user_id:friendId,member_role:'member'}]);
  if(membersError){await supabaseAdmin.from('conversations').delete().eq('id',conversation.id);return res.status(500).json({error:'Could not add chat members'});}
  return res.status(201).json({ok:true,conversationId:conversation.id,existing:false});
});

const sendMediaSchema=z.object({kind:z.enum(['image','audio']),mimeType:z.string().max(100),dataBase64:z.string().min(1).max(11_200_000),durationSeconds:z.number().int().min(0).max(3600).optional()});
const mediaTypes:Record<string,{ext:string;maxBytes:number}>={'image/jpeg':{ext:'jpg',maxBytes:5*1024*1024},'image/png':{ext:'png',maxBytes:5*1024*1024},'image/webp':{ext:'webp',maxBytes:5*1024*1024},'image/gif':{ext:'gif',maxBytes:5*1024*1024},'audio/mp4':{ext:'m4a',maxBytes:8*1024*1024},'audio/webm':{ext:'webm',maxBytes:8*1024*1024},'audio/ogg':{ext:'ogg',maxBytes:8*1024*1024},'audio/mpeg':{ext:'mp3',maxBytes:8*1024*1024}};
async function signedMediaUrl(path:string){const {data,error}=await supabaseAdmin!.storage.from('chat-media').createSignedUrl(path,3600);return error?null:data.signedUrl;}
app.post('/api/chats/:id/media',requireAuth,async(req:AuthRequest,res)=>{
 if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
 const id=z.string().uuid().safeParse(req.params.id),parsed=sendMediaSchema.safeParse(req.body);
 if(!id.success||!parsed.success)return res.status(400).json({error:'Invalid media upload'});
 if(!await isChatMember(id.data,req.user!.id))return res.status(403).json({error:'You are not a member of this chat'});
 const input=parsed.data,allowed=mediaTypes[input.mimeType];
 if(!allowed||!input.mimeType.startsWith(input.kind+'/'))return res.status(400).json({error:'Unsupported file type'});
 const buffer=Buffer.from(input.dataBase64,'base64');
 if(!buffer.length||buffer.length>allowed.maxBytes)return res.status(413).json({error:'File is too large'});
 const path=id.data+'/'+req.user!.id+'/'+randomUUID()+'.'+allowed.ext;
 const {error:uploadError}=await supabaseAdmin.storage.from('chat-media').upload(path,buffer,{contentType:input.mimeType,upsert:false});
 if(uploadError){console.error('[chat/media] storage upload failed:',uploadError.message);return res.status(500).json({error:'Could not upload media. Check chat-media storage setup.'});}
 const {data,error}=await supabaseAdmin.from('messages').insert({conversation_id:id.data,sender_id:req.user!.id,kind:input.kind,media_path:path,duration_seconds:input.kind==='audio'?(input.durationSeconds||0):null}).select('id,sender_id,kind,media_path,duration_seconds,created_at').single();
 if(error){await supabaseAdmin.storage.from('chat-media').remove([path]);return res.status(500).json({error:'Could not save media message'});}
 const url=await signedMediaUrl(path);
 return res.status(201).json({ok:true,message:{...data,mediaUrl:url}});
});
app.get('/api/chats/:id/messages',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const id=z.string().uuid().safeParse(req.params.id);
  if(!id.success)return res.status(400).json({error:'Invalid chat'});
  if(!await isChatMember(id.data,req.user!.id))return res.status(403).json({error:'You are not a member of this chat'});
  const parsedLimit=z.coerce.number().int().min(1).max(100).catch(50).parse(req.query.limit);
  const {data,error}=await supabaseAdmin.from('messages').select('id,sender_id,kind,body,media_path,duration_seconds,created_at,reply_to').eq('conversation_id',id.data).is('deleted_for_everyone_at',null).order('created_at',{ascending:true}).limit(parsedLimit);
  if(error)return res.status(500).json({error:'Could not load messages'});
  const messages=await Promise.all((data||[]).map(async(m:any)=>({...m,mediaUrl:m.media_path?await signedMediaUrl(m.media_path):null})));
  return res.json({messages});
});

app.post('/api/chats/:id/messages',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const id=z.string().uuid().safeParse(req.params.id),parsed=sendMessageSchema.safeParse(req.body);
  if(!id.success||!parsed.success)return res.status(400).json({error:'Message must contain 1-4000 characters'});
  if(!await isChatMember(id.data,req.user!.id))return res.status(403).json({error:'You are not a member of this chat'});
  const {data,error}=await supabaseAdmin.from('messages').insert({conversation_id:id.data,sender_id:req.user!.id,kind:'text',body:parsed.data.body}).select('id,sender_id,kind,body,created_at').single();
  if(error)return res.status(500).json({error:'Could not send message'});
  return res.status(201).json({ok:true,message:data});
});

const reportSchema=z.object({
  reportedUserId:z.string().uuid().optional(),
  category:z.enum(['spam','harassment','impersonation','inappropriate','other']),
  description:z.string().trim().max(1000).optional()
});

app.post('/api/reports',requireAuth,async(req:AuthRequest,res)=>{
  if(!supabaseAdmin)return res.status(503).json({error:'Backend is not configured'});
  const parsed=reportSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid report'});
  const reporterId=req.user!.id;
  const reportedUserId=parsed.data.reportedUserId;
  if(reportedUserId===reporterId)return res.status(400).json({error:'You cannot report yourself'});
  if(reportedUserId){
    const {data:target,error:targetError}=await supabaseAdmin.from('profiles').select('id').eq('id',reportedUserId).maybeSingle();
    if(targetError||!target)return res.status(404).json({error:'Reported user not found'});
  }
  const {data,error}=await supabaseAdmin.from('reports').insert({
    reporter_id:reporterId,
    reported_user_id:reportedUserId||null,
    category:parsed.data.category,
    description:parsed.data.description||null
  }).select('id,category,status,created_at').single();
  if(error)return res.status(500).json({error:'Could not submit report'});
  return res.status(201).json({ok:true,report:data});
});

app.use((_req,res)=>res.status(404).json({error:'Not found'}));
app.use((err:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
  console.error('Unhandled API error',err instanceof Error?err.message:'unknown');
  res.status(500).json({error:'Internal server error'});
});
app.listen(env.PORT,'0.0.0.0',()=>console.log(`JiPJiP API listening on ${env.PORT}`));
