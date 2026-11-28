import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/types";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

const hasRealSupabaseCredentials = Boolean(
  supabaseUrl &&
    anonKey &&
    serviceRoleKey &&
    !supabaseUrl.includes("seu-projeto"),
);

describe.skipIf(!hasRealSupabaseCredentials)(
  "Integração RLS — isolamento de profiles entre usuários",
  () => {
    const admin = createClient<Database>(supabaseUrl!, serviceRoleKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const emailA = `rls-user-a-${suffix}@meubolso.test`;
    const emailB = `rls-user-b-${suffix}@meubolso.test`;
    const password = `RlsTest!${suffix}`;

    let userAId = "";
    let userBId = "";

    beforeAll(async () => {
      const createdA = await admin.auth.admin.createUser({
        email: emailA,
        password,
        email_confirm: true,
        user_metadata: { full_name: "Usuário A" },
      });
      if (createdA.error || !createdA.data.user) {
        throw new Error(`Falha ao criar Usuário A: ${createdA.error?.message}`);
      }
      userAId = createdA.data.user.id;

      const createdB = await admin.auth.admin.createUser({
        email: emailB,
        password,
        email_confirm: true,
        user_metadata: { full_name: "Usuário B" },
      });
      if (createdB.error || !createdB.data.user) {
        throw new Error(`Falha ao criar Usuário B: ${createdB.error?.message}`);
      }
      userBId = createdB.data.user.id;
    });

    afterAll(async () => {
      if (userAId) await admin.auth.admin.deleteUser(userAId);
      if (userBId) await admin.auth.admin.deleteUser(userBId);
    });

    it("bloqueia acesso anônimo à tabela profiles", async () => {
      const anonClient = createClient<Database>(supabaseUrl!, anonKey!, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { data, error } = await anonClient.from("profiles").select("*");
      // Revogamos GRANT de anon (erro de permissão) ou 0 linhas via RLS
      expect(Boolean(error) || (data?.length ?? 0) === 0).toBe(true);
    });

    it("permite que Usuário A acesse apenas seu próprio perfil e bloqueia acesso ao perfil do Usuário B", async () => {
      const clientA = createClient<Database>(supabaseUrl!, anonKey!, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const signIn = await clientA.auth.signInWithPassword({
        email: emailA,
        password,
      });
      expect(signIn.error).toBeNull();

      // Usuário A vê somente o próprio perfil
      const ownRead = await clientA.from("profiles").select("*");
      expect(ownRead.error).toBeNull();
      expect(ownRead.data).toHaveLength(1);
      expect(ownRead.data?.[0]?.id).toBe(userAId);

      // Usuário A não consegue ler o perfil do Usuário B
      const crossRead = await clientA
        .from("profiles")
        .select("*")
        .eq("id", userBId);
      expect(crossRead.error).toBeNull();
      expect(crossRead.data).toHaveLength(0);

      // Usuário A não consegue atualizar o perfil do Usuário B
      const crossUpdate = await clientA
        .from("profiles")
        .update({ full_name: "Alterado indevidamente" })
        .eq("id", userBId)
        .select();
      expect(crossUpdate.data ?? []).toHaveLength(0);

      // Usuário A consegue atualizar o próprio perfil
      const ownUpdate = await clientA
        .from("profiles")
        .update({ full_name: "Usuário A Atualizado" })
        .eq("id", userAId)
        .select()
        .single();
      expect(ownUpdate.error).toBeNull();
      expect(ownUpdate.data?.full_name).toBe("Usuário A Atualizado");

      // Usuário A não consegue excluir o perfil do Usuário B
      const crossDelete = await clientA
        .from("profiles")
        .delete()
        .eq("id", userBId)
        .select();
      expect(crossDelete.data ?? []).toHaveLength(0);

      // Confirma via admin que Usuário B permanece intacto
      const checkB = await admin
        .from("profiles")
        .select("full_name")
        .eq("id", userBId)
        .single();
      expect(checkB.data?.full_name).toBe("Usuário B");
    });
  },
);
