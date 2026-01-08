import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

interface ImportMetaEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  env: ImportMetaEnv;
}

export function getSupabase() {
  const url = (import.meta as unknown as ImportMeta).env?.VITE_SUPABASE_URL as
    | string
    | undefined;
  const anon = (import.meta as unknown as ImportMeta).env
    ?.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !anon) return null;
  if (client) return client;
  client = createClient(url, anon, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return client;
}
