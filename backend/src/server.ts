import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env,isSupabaseConfigured } from './env.js';
import { supabaseAdmin } from './supabase.js';
import { requireAuth,type AuthRequest } from './auth.js';

const app=express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({origin:env.APP_ORIGIN,methods:['GET','POST','PATCH','DELETE'],allowedHeaders:['Content-Type','Authorization']}));
app.use(express.json({limit:'1mb'}));
app.use('/api',rateLimit({windowMs:60_000,limit:100,standardHeaders:true,legacyHeaders:false}));

app.get('/healthz',(_req,res)=>res.json({ok:true,service:'jipjip-api'}));
app.get('/readyz',(_req,res)=>{
  const ready=isSupabaseConfigured&&Boolean(supabaseAdmin);
  res.status(ready?200:503).json({ready,dependencies:{supabase:ready}});
});

// Performs a read-only query and logs safe diagnostic details server-side only.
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
