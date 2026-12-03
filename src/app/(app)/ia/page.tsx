import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AiHub } from "@/components/ai/ai-hub";
import { buildPlanFinancialDigest } from "@/lib/ai/analyzer";
import { getAiMonthlyLimit, getConfiguredAiMode } from "@/lib/ai/provider";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { getPlanGoalsAndScenarios } from "@/lib/supabase/etapa4-queries";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Assistente IA",
};

export default async function IaPage() {
  const context = await getUserPlansContext();
  if (!context) redirect("/entrar");

  if (!context.activePlan) {
    return (
      <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
        <h1 className="text-xl font-bold text-[var(--fg)]">
          Crie um planejamento primeiro
        </h1>
        <p className="mt-2 text-sm text-[var(--fg-muted)]">
          O assistente financeiro opera de forma isolada dentro de cada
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

  const todayIso = todayIsoInSaoPaulo();
  const currentMonth = todayIso.slice(0, 7);
  const supabase = await createSupabaseServerClient();

  const [financial, goalsData, { data: messagesDesc }, { data: rules }, { data: usageRow }] =
    await Promise.all([
      getPlanFinancialData(context.userId, context.activePlan.id),
      getPlanGoalsAndScenarios(context.activePlan.id),
      supabase
        .from("ai_messages")
        .select("*")
        .eq("plan_id", context.activePlan.id)
        .order("created_at", { ascending: false })
        .limit(60),
      supabase
        .from("ai_categorization_rules")
        .select("*")
        .eq("plan_id", context.activePlan.id)
        .order("hits", { ascending: false }),
      supabase
        .from("ai_usage_logs")
        .select("request_count")
        .eq("user_id", context.userId)
        .eq("month", currentMonth)
        .maybeSingle(),
    ]);
  const messages = [...(messagesDesc ?? [])].reverse();

  const digest = buildPlanFinancialDigest({
    plan: context.activePlan,
    todayIso,
    schedules: financial.paySchedules,
    payEvents: financial.payEvents,
    holidays: financial.holidays,
    categories: financial.categories,
    transactions: financial.transactions,
    goals: goalsData.goals,
    accounts: financial.accounts,
    creditCards: financial.creditCards,
    creditCardStatements: financial.creditCardStatements,
  });

  const reqHeaders = await headers();
  const oidcToken = reqHeaders.get("x-vercel-oidc-token");

  return (
    <AiHub
      plan={context.activePlan}
      digest={digest}
      initialMessages={messages ?? []}
      categories={financial.categories}
      learnedRules={rules ?? []}
      mode={getConfiguredAiMode(oidcToken)}
      usage={{
        used: usageRow?.request_count ?? 0,
        limit: getAiMonthlyLimit(),
      }}
    />
  );
}
