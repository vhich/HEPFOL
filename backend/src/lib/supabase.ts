import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env";

// Service role client for server-side verification and user-scoped queries.
// Every caller MUST filter explicitly by the verified user ID.
export const supabase = createClient(env.supabaseUrl, env.supabaseServiceKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});
