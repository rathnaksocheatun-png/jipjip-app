import type { Request,Response,NextFunction } from 'express';
import { supabasePublic } from './supabase.js';
export type AuthRequest=Request & {user?:{id:string;email?:string}};
export async function requireAuth(req:AuthRequest,res:Response,next:NextFunction){
  const header=req.header('authorization');const token=header?.startsWith('Bearer ')?header.slice(7):'';
  if(!token||!supabasePublic)return res.status(401).json({error:'Authentication required'});
  const {data,error}=await supabasePublic.auth.getUser(token);
  if(error||!data.user)return res.status(401).json({error:'Invalid or expired session'});
  req.user={id:data.user.id,email:data.user.email};next();
}
