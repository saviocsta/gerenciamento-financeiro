import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import {
  requireSupabasePublicConfig,
  requireSupabaseServiceRoleKey,
} from "./env";
import type { Database } from "./types";

export async function createSupabaseServerClient() {
  const { url, anonKey } = requireSupabasePublicConfig();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Chamado de Server Component onde cookies são somente leitura;
          // o proxy/middleware renova a sessão nas requisições seguintes.
        }
      },
    },
  });
}

/**
 * Cliente administrativo usando service_role exclusivamente no servidor.
 * NUNCA importar em Client Components.
 */
export function createSupabaseAdminClient() {
  const { url } = requireSupabasePublicConfig();
  const serviceRoleKey = requireSupabaseServiceRoleKey();

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
