import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseUrl = configuredUrl?.replace(/\/rest\/v1\/?$/, "");
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.",
  );
}

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey);
