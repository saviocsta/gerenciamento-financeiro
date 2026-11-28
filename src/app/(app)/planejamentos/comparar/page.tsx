import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PlanComparator } from "@/components/plans/plan-comparator";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Comparar planejamentos",
};

export default async function CompararPlanejamentosPage({
  searchParams,
}: {
  searchParams: Promise<{ a?: string; b?: string }>;
}) {
  const params = await searchParams;
  const context = await getUserPlansContext();
  if (!context) {
    redirect("/entrar");
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link
          href="/planejamentos"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Voltar para planejamentos
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--fg)]">
          Comparar dois planejamentos lado a lado
        </h1>
        <p className="text-sm text-[var(--fg-muted)]">
          Escolha quaisquer dois planejamentos (ativos ou arquivados) para
          comparar saldos iniciais, datas base e diferenças calculadas em
          centavos exatos.
        </p>
      </div>

      <PlanComparator
        plans={context.plans}
        activePlanId={context.activePlan?.id ?? null}
        initialPlanAId={params.a}
        initialPlanBId={params.b}
      />
    </div>
  );
}
