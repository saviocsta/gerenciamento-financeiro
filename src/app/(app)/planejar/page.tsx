import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PlanningHub } from "@/components/planning/planning-hub";
import { NoActivePlanState } from "@/components/plans/no-plan-empty";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { getPlanGoalsAndScenarios } from "@/lib/supabase/etapa4-queries";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Planejar",
};

export default async function PlanejarPage() {
  const context = await getUserPlansContext();
  if (!context) redirect("/entrar");

  if (!context.activePlan) {
    return <NoActivePlanState featureName="Planejamento e Previsões" />;
  }

  const [financialData, { goals }] = await Promise.all([
    getPlanFinancialData(context.userId, context.activePlan.id),
    getPlanGoalsAndScenarios(context.activePlan.id),
  ]);

  return (
    <PlanningHub
      plan={context.activePlan}
      todayIso={todayIsoInSaoPaulo()}
      schedules={financialData.paySchedules}
      payEvents={financialData.payEvents}
      holidays={financialData.holidays}
      categories={financialData.categories}
      accounts={financialData.accounts}
      creditCards={financialData.creditCards}
      creditCardStatements={financialData.creditCardStatements}
      transactions={financialData.transactions}
      goals={goals}
    />
  );
}
