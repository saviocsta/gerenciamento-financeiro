import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { GoalRow, ScenarioRow } from "@/lib/supabase/types";

export async function getPlanGoalsAndScenarios(
  planId: string,
): Promise<{ goals: GoalRow[]; scenarios: ScenarioRow[] }> {
  const supabase = await createSupabaseServerClient();
  const [{ data: goals }, { data: scenarios }] = await Promise.all([
    supabase
      .from("goals")
      .select("*")
      .eq("plan_id", planId)
      .order("created_at", { ascending: true }),
    supabase
      .from("scenarios")
      .select("*")
      .eq("plan_id", planId)
      .order("created_at", { ascending: false }),
  ]);

  return {
    goals: (goals ?? []).map((g) => ({
      ...g,
      target_cents: Number(g.target_cents),
      current_cents: Number(g.current_cents),
      monthly_contribution_cents: Number(g.monthly_contribution_cents),
    })),
    scenarios: scenarios ?? [],
  };
}
