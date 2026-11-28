import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { resolveActivePlan } from "@/lib/finance/plans";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PlanRow, ProfileRow } from "@/lib/supabase/types";

export interface UserPlansContext {
  userId: string;
  email: string;
  userCreatedAt: string | null;
  profile: ProfileRow | null;
  plans: PlanRow[];
  activePlans: PlanRow[];
  archivedPlans: PlanRow[];
  activePlan: PlanRow | null;
}

export async function getUserPlansContext(): Promise<UserPlansContext | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const [{ data: profile }, { data: plansData }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase
      .from("plans")
      .select("*")
      .eq("user_id", user.id)
      .order("is_archived", { ascending: true })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  let plans: PlanRow[] = (plansData ?? []).map((plan) => ({
    ...plan,
    initial_balance_cents: Number(plan.initial_balance_cents),
  }));

  // Elimina o bloqueio inicial de "preciso criar planejamento primeiro":
  // se o usuário ainda não tem nenhum espaço financeiro, cria "Minhas Finanças" automaticamente.
  if (plans.length === 0) {
    const { data: createdDefault } = await supabase
      .from("plans")
      .insert({
        user_id: user.id,
        name: "Minhas Finanças",
        description: "Seu espaço principal para salário e contas do mês",
        color: "#0F766E",
        icon: "wallet",
        initial_balance_cents: 0,
        initial_balance_date: todayIsoInSaoPaulo(),
        sort_order: 0,
      })
      .select("*")
      .maybeSingle();

    if (createdDefault) {
      const normalizedPlan: PlanRow = {
        ...createdDefault,
        initial_balance_cents: Number(createdDefault.initial_balance_cents),
      };
      plans = [normalizedPlan];
      await supabase
        .from("profiles")
        .update({ active_plan_id: normalizedPlan.id })
        .eq("id", user.id);
    }
  }

  const activePlans = plans.filter((plan) => !plan.is_archived);
  const archivedPlans = plans.filter((plan) => plan.is_archived);
  const activePlan = resolveActivePlan(plans, profile?.active_plan_id);

  return {
    userId: user.id,
    email: user.email ?? "",
    userCreatedAt: user.created_at ?? null,
    profile: profile ?? null,
    plans,
    activePlans,
    archivedPlans,
    activePlan,
  };
}
