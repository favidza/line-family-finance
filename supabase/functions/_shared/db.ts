import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.1";
import { env } from "./env.ts";

let cached: SupabaseClient | null = null;

/** Service-role client. Never expose this key to the LIFF app. */
export function db(): SupabaseClient {
  if (!cached) {
    cached = createClient(env.supabaseUrl, env.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}
