import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ReportsImportExport } from "@/components/reports/reports-import-export";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Relatórios e Importação",
};

export default async function RelatoriosPage() {
  const context = await getUserPlansContext();
  if (!context) redirect("/entrar");

  if (!context.activePlan) {
    return (
      <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
        <h1 className="text-xl font-bold text-[var(--fg)]">
          Crie um planejamento primeiro
        </h1>
        <p className="mt-2 text-sm text-[var(--fg-muted)]">
          Os relatórios, importações e exportações ficam organizados por
          planejamento.
        </p>
        <Link
          href="/planejamentos?novo=1"
          className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-fg)]"
        >
          Criar planejamento
        </Link>
      </div>
    );
  }

  const supabase = await createSupabaseServerClient();
  const [financial, { data: batches }] = await Promise.all([
    getPlanFinancialData(context.userId, context.activePlan.id),
    supabase
      .from("import_batches")
      .select("*")
      .eq("plan_id", context.activePlan.id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  return (
    <ReportsImportExport
      plan={context.activePlan}
      todayIso={todayIsoInSaoPaulo()}
      categories={financial.categories}
      transactions={financial.transactions}
      paySchedules={financial.paySchedules}
      payEvents={financial.payEvents}
      holidays={financial.holidays}
      importBatches={batches ?? []}
    />
  );
}
