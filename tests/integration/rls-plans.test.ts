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
  "Integração RLS — isolamento de planejamentos (plans) entre usuários",
  () => {
    const admin = createClient<Database>(supabaseUrl!, serviceRoleKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const emailA = `rls-plan-a-${suffix}@meubolso.test`;
    const emailB = `rls-plan-b-${suffix}@meubolso.test`;
    const password = `RlsPlan!${suffix}`;

    let userAId = "";
    let userBId = "";
    let planBId = "";

    beforeAll(async () => {
      const createdA = await admin.auth.admin.createUser({
        email: emailA,
        password,
        email_confirm: true,
        user_metadata: { full_name: "Planejador A" },
      });
      if (createdA.error || !createdA.data.user) {
        throw new Error(`Falha ao criar Usuário A: ${createdA.error?.message}`);
      }
      userAId = createdA.data.user.id;

      const createdB = await admin.auth.admin.createUser({
        email: emailB,
        password,
        email_confirm: true,
        user_metadata: { full_name: "Planejador B" },
      });
      if (createdB.error || !createdB.data.user) {
        throw new Error(`Falha ao criar Usuário B: ${createdB.error?.message}`);
      }
      userBId = createdB.data.user.id;

      const planB = await admin
        .from("plans")
        .insert({
          user_id: userBId,
          name: "Privado do Usuário B",
          initial_balance_cents: 500000,
        })
        .select("id")
        .single();
      if (planB.error || !planB.data) {
        throw new Error(`Falha ao criar plano B: ${planB.error?.message}`);
      }
      planBId = planB.data.id;
    });

    afterAll(async () => {
      if (userAId) await admin.auth.admin.deleteUser(userAId);
      if (userBId) await admin.auth.admin.deleteUser(userBId);
    });

    it("garante isolamento total de leitura, escrita, exclusão e active_plan_id", async () => {
      const clientA = createClient<Database>(supabaseUrl!, anonKey!, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const login = await clientA.auth.signInWithPassword({
        email: emailA,
        password,
      });
      expect(login.error).toBeNull();

      // Cria planejamento próprio
      const ownPlan = await clientA
        .from("plans")
        .insert({
          user_id: userAId,
          name: "Pessoal A",
          initial_balance_cents: 120000,
        })
        .select("id")
        .single();
      expect(ownPlan.error).toBeNull();
      expect(ownPlan.data?.id).toBeTruthy();

      // Não enxerga plano do Usuário B
      const listA = await clientA.from("plans").select("*");
      expect(listA.error).toBeNull();
      expect(listA.data).toHaveLength(1);
      expect(listA.data?.[0]?.id).toBe(ownPlan.data?.id);

      // Não consegue atualizar ou excluir plano do Usuário B
      const crossUpdate = await clientA
        .from("plans")
        .update({ name: "Alterado por A" })
        .eq("id", planBId)
        .select();
      expect(crossUpdate.data ?? []).toHaveLength(0);

      const crossDelete = await clientA
        .from("plans")
        .delete()
        .eq("id", planBId)
        .select();
      expect(crossDelete.data ?? []).toHaveLength(0);

      // Não consegue definir active_plan_id para o plano do Usuário B
      const crossActive = await clientA
        .from("profiles")
        .update({ active_plan_id: planBId })
        .eq("id", userAId);
      expect(crossActive.error).not.toBeNull();
    });
  },
);
