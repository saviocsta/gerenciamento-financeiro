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

  const plans: PlanRow[] = (plansData ?? []).map((plan) => ({
    ...plan,
    initial_balance_cents: Number(plan.initial_balance_cents),
  }));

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
