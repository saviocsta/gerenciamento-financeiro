import { createBrowserClient } from "@supabase/ssr";
import { requireSupabasePublicConfig } from "./env";
import type { Database } from "./types";

export function createSupabaseBrowserClient() {
  const { url, anonKey } = requireSupabasePublicConfig();
  return createBrowserClient<Database>(url, anonKey);
}
