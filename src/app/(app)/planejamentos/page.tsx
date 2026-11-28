import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PlansManager } from "@/components/plans/plans-manager";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Planejamentos",
};

export default async function PlanejamentosPage({
  searchParams,
}: {
  searchParams: Promise<{ novo?: string }>;
}) {
  const params = await searchParams;
  const context = await getUserPlansContext();
  if (!context) {
    redirect("/entrar");
  }

  return (
    <PlansManager
      activePlans={context.activePlans}
      archivedPlans={context.archivedPlans}
      activePlanId={context.activePlan?.id ?? null}
      todayIso={todayIsoInSaoPaulo()}
      openCreateInitially={params.novo === "1"}
    />
  );
}
