import { createClient } from '@supabase/supabase-js';
import { env,isSupabaseConfigured } from './env.js';
export const supabaseAdmin=isSupabaseConfigured?createClient(env.SUPABASE_URL!,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{autoRefreshToken:false,persistSession:false}}):null;
export const supabasePublic=env.SUPABASE_URL&&env.SUPABASE_ANON_KEY?createClient(env.SUPABASE_URL,env.SUPABASE_ANON_KEY,{auth:{autoRefreshToken:false,persistSession:false}}):null;
