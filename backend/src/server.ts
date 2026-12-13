import express from 'express';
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
app.use(express.json({limit:'1mb'}));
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

app.use((_req,res)=>res.status(404).json({error:'Not found'}));
app.use((err:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
  console.error('Unhandled API error',err instanceof Error?err.message:'unknown');
  res.status(500).json({error:'Internal server error'});
});
app.listen(env.PORT,'0.0.0.0',()=>console.log(`JiPJiP API listening on ${env.PORT}`));
