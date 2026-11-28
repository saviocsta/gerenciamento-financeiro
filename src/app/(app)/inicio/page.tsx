import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarClock,
  CreditCard,
  FolderPlus,
  ListChecks,
  Sparkles,
  Tag,
  TrendingUp,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ReorderableDashboard } from "@/components/dashboard/reorderable-dashboard";
import { PlanBadge } from "@/components/plans/plan-icon";
import { Alert } from "@/components/ui/alert";
import { computeCategoryBudgetStatus } from "@/lib/finance/categories";
import { formatIsoDateBr, todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { formatCentsToBrl } from "@/lib/finance/money";
import { calculatePayCycleSummary } from "@/lib/finance/pay-cycles";
import { normalizeDashboardOrder } from "@/lib/keyboard/shortcuts";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Início",
};

export default async function InicioPage({
  searchParams,
}: {
  searchParams: Promise<{ aviso?: string }>;
}) {
  const params = await searchParams;
  const context = await getUserPlansContext();
  if (!context) redirect("/entrar");

  const { profile, email, activePlan } = context;
  const firstName =
    (profile?.full_name || email.split("@")[0] || "Olá")
      .trim()
      .split(/\s+/)[0];

  if (!activePlan) {
    return (
      <div className="space-y-6">
        {params.aviso === "senha_atualizada" && (
          <Alert variant="success" title="Senha atualizada">
            Sua nova senha foi salva com sucesso.
          </Alert>
        )}
        <section className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-xs">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--accent)]">
            <FolderPlus className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            Bem-vindo, {firstName}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--fg)]">
            Crie seu primeiro planejamento financeiro
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[var(--fg-muted)]">
            Ao criar um planejamento, as 12 categorias padrão são geradas
            automaticamente e você já pode configurar pagamentos, cartões e
            lançamentos.
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/planejamentos?novo=1"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-fg)] shadow-sm hover:opacity-95"
            >
              Criar primeiro planejamento
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const todayIso = todayIsoInSaoPaulo();
  const currentMonth = todayIso.slice(0, 7);
  const data = await getPlanFinancialData(context.userId, activePlan.id);

  const cycleSummary = calculatePayCycleSummary({
    initialBalanceCents: activePlan.initial_balance_cents,
    initialBalanceDate: activePlan.initial_balance_date,
    referenceDate: todayIso,
    schedules: data.paySchedules.map((s) => ({
      id: s.id,
      name: s.name,
      frequency: s.frequency,
      ruleType: s.rule_type,
      dayValue: s.day_value,
      secondDayValue: s.second_day_value,
      customDays: s.custom_days,
      countSaturday: s.count_saturday,
      anticipateNonBusinessDay: s.anticipate_non_business_day,
      postponeIfSaturday: s.postpone_if_saturday,
      defaultAmountCents: s.default_amount_cents,
      q1NetCents: s.q1_net_cents,
      q2NetCents: s.q2_net_cents,
      cltLoanEndMonth: s.clt_loan_end_month,
      cltLoanTotalCents: s.clt_loan_total_cents,
      cltLoanQ1Cents: s.clt_loan_q1_cents,
      cltLoanQ2Cents: s.clt_loan_q2_cents,
      isActive: s.is_active,
      effectiveFrom: s.effective_from,
      effectiveTo: s.effective_to,
    })),
    manualEvents: data.payEvents.map((e) => ({
      id: e.id,
      payScheduleId: e.pay_schedule_id,
      referenceMonth: e.reference_month,
      eventType: e.event_type,
      label: e.label,
      scheduledDate: e.scheduled_date,
      adjustedDate: e.adjusted_date,
      amountCents: e.amount_cents,
      status: e.status,
      notes: e.notes,
    })),
    transactions: data.transactions.map((t) => ({
      id: t.id,
      type: t.type,
      amountCents: t.amount_cents,
      date: t.date,
      status: t.status,
      isCltPayrollLoan: t.is_clt_payroll_loan,
    })),
    customHolidays: data.holidays.map((h) => ({
      date: h.date,
      name: h.name,
      scope: h.scope,
      isRecurringAnnual: h.is_recurring_annual,
    })),
  });

  // Alertas de categorias >= 80% no mês atual
  const spentByCat = new Map<string, number>();
  for (const tx of data.transactions) {
    if (tx.date.slice(0, 7) !== currentMonth || tx.type === "income" || !tx.category_id) {
      continue;
    }
    spentByCat.set(tx.category_id, (spentByCat.get(tx.category_id) ?? 0) + tx.amount_cents);
  }

  const categoryAlerts = data.categories
    .map((cat) => ({
      category: cat,
      status: computeCategoryBudgetStatus({
        spentCents: spentByCat.get(cat.id) ?? 0,
        monthlyLimitCents: cat.monthly_limit_cents,
        alertThresholdPct: cat.alert_threshold_pct,
      }),
    }))
    .filter(
      (item) =>
        item.status.level === "warning_80" || item.status.level === "exceeded",
    );

  const initialOrder = normalizeDashboardOrder(profile?.dashboard_layout);

  const cycleBlock = (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <PlanBadge
            icon={activePlan.icon}
            color={activePlan.color}
            size="lg"
          />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              Visão entre pagamentos · Olá, {firstName}
            </p>
            <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--fg)]">
              {activePlan.name}
            </h1>
            <p className="mt-0.5 text-xs tabular-nums text-[var(--fg-muted)]">
              Ciclo atual: {formatIsoDateBr(cycleSummary.cycleStartDate)} até{" "}
              {formatIsoDateBr(cycleSummary.cycleEndDate)} (
              {cycleSummary.remainingDays} dia
              {cycleSummary.remainingDays === 1 ? "" : "s"} até o próximo
              pagamento em {formatIsoDateBr(cycleSummary.nextPayDate)})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/pagamentos"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] shadow-xs hover:opacity-95"
          >
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
            Salário e Renda
          </Link>
          <Link
            href="/lancamentos"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
          >
            <ListChecks className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            Gastos e Entradas
          </Link>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <article className="rounded-xl bg-[var(--bg)] p-4">
          <p className="text-xs font-medium text-[var(--fg-muted)]">
            Saldo inicial
          </p>
          <p className="mt-1 text-lg font-bold tabular-nums text-[var(--fg)]">
            {formatCentsToBrl(cycleSummary.openingBalanceCents)}
          </p>
        </article>
        <article className="rounded-xl bg-[var(--bg)] p-4">
          <p className="text-xs font-medium text-[var(--fg-muted)]">
            Entradas no ciclo
          </p>
          <p className="mt-1 text-lg font-bold tabular-nums text-[var(--success)]">
            +{formatCentsToBrl(cycleSummary.totalInflowsCents)}
          </p>
        </article>
        <article className="rounded-xl bg-[var(--bg)] p-4">
          <p className="text-xs font-medium text-[var(--fg-muted)]">
            Saídas no ciclo
          </p>
          <p className="mt-1 text-lg font-bold tabular-nums text-[var(--danger)]">
            -{formatCentsToBrl(cycleSummary.totalOutflowsCents)}
          </p>
        </article>
        <article className="rounded-xl bg-[var(--bg)] p-4">
          <p className="text-xs font-medium text-[var(--fg-muted)]">Sobra</p>
          <p
            className={`mt-1 text-lg font-bold tabular-nums ${
              cycleSummary.remainingCents < 0
                ? "text-[var(--danger)]"
                : "text-[var(--fg)]"
            }`}
          >
            {formatCentsToBrl(cycleSummary.remainingCents)}
          </p>
        </article>
        <article className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 p-4">
          <p className="text-xs font-semibold text-[var(--accent)]">
            Disponível por dia
          </p>
          <p
            className={`mt-1 text-xl font-extrabold tabular-nums ${
              cycleSummary.availablePerDayCents < 0
                ? "text-[var(--danger)]"
                : "text-[var(--fg)]"
            }`}
          >
            {formatCentsToBrl(cycleSummary.availablePerDayCents)}
          </p>
        </article>
      </div>
    </section>
  );

  const alertsBlock = (
    <section className="space-y-2">
      {categoryAlerts.length > 0 ? (
        categoryAlerts.map(({ category, status }) => (
          <Alert
            key={category.id}
            variant={status.level === "exceeded" ? "error" : "warning"}
            title={
              status.level === "exceeded"
                ? `Limite excedido em ${category.name} (${status.usagePct}%)`
                : `Alerta de limite em ${category.name} (${status.usagePct}%)`
            }
          >
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Gasto de {formatCentsToBrl(status.spentCents)} sobre limite de{" "}
              {formatCentsToBrl(status.monthlyLimitCents ?? 0)} neste mês.
            </span>
          </Alert>
        ))
      ) : (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 text-xs text-[var(--fg-muted)]">
          Nenhum limite de categoria acima de 80% neste mês. Defina limites em{" "}
          <Link
            href="/categorias"
            className="font-semibold text-[var(--accent)] hover:underline"
          >
            Categorias
          </Link>{" "}
          para receber alertas automáticos aqui.
        </div>
      )}
    </section>
  );

  const shortcutsBlock = (
    <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Link
        href="/lancamentos"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--accent)]"
      >
        <ListChecks className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
        <h2 className="mt-3 text-base font-bold text-[var(--fg)]">
          {data.transactions.length} lançamento
          {data.transactions.length === 1 ? "" : "s"}
        </h2>
        <p className="mt-1 text-xs text-[var(--fg-muted)]">
          Únicos, recorrentes, parcelas, filtros, desfazer/refazer e lixeira.
        </p>
      </Link>

      <Link
        href="/planejar"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--accent)]"
      >
        <TrendingUp className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
        <h2 className="mt-3 text-base font-bold text-[var(--fg)]">
          Previsão, Metas e Calendário
        </h2>
        <p className="mt-1 text-xs text-[var(--fg-muted)]">
          Rolagem de saldo, simulador &ldquo;e se?&rdquo;, tabela editável e metas.
        </p>
      </Link>

      <Link
        href="/relatorios"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--accent)]"
      >
        <BarChart3 className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
        <h2 className="mt-3 text-base font-bold text-[var(--fg)]">
          Relatórios, Importar e Exportar
        </h2>
        <p className="mt-1 text-xs text-[var(--fg-muted)]">
          Gráficos e importação/exportação em XLSX, CSV, OFX, PDF e JSON.
        </p>
      </Link>

      <Link
        href="/ia"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--accent)]"
      >
        <Sparkles className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
        <h2 className="mt-3 text-base font-bold text-[var(--fg)]">
          Assistente IA do Planejamento
        </h2>
        <p className="mt-1 text-xs text-[var(--fg-muted)]">
          Sugestões concretas de economia em R$ e categorização inteligente.
        </p>
      </Link>

      <Link
        href="/categorias"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--accent)]"
      >
        <Tag className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
        <h2 className="mt-3 text-base font-bold text-[var(--fg)]">
          {data.categories.length} categorias · {data.creditCards.length}{" "}
          {data.creditCards.length === 1 ? "cartão" : "cartões"}
        </h2>
        <p className="mt-1 text-xs text-[var(--fg-muted)]">
          Limites mensais com alerta em 80%, mesclagem e faturas de cartões.
        </p>
      </Link>

      <Link
        href="/pagamentos"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--accent)]"
      >
        <CreditCard className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
        <h2 className="mt-3 text-base font-bold text-[var(--fg)]">
          Salário e Renda ({data.paySchedules.length}{" "}
          {data.paySchedules.length === 1 ? "regra" : "regras"})
        </h2>
        <p className="mt-1 text-xs text-[var(--fg-muted)]">
          Cadastre quanto você ganha por mês, dia útil de pagamento, 13º, férias
          e renda extra.
        </p>
      </Link>
    </section>
  );

  return (
    <div className="space-y-6">
      {params.aviso === "senha_atualizada" && (
        <Alert variant="success" title="Senha atualizada">
          Sua nova senha foi salva com sucesso.
        </Alert>
      )}

      <ReorderableDashboard
        initialOrder={initialOrder}
        blocks={{
          cycle_summary: {
            title: "Ciclo entre pagamentos",
            content: cycleBlock,
          },
          budget_alerts: {
            title: "Alertas de orçamento",
            content: alertsBlock,
          },
          quick_shortcuts: {
            title: "Atalhos do planejamento",
            content: shortcutsBlock,
          },
        }}
      />
    </div>
  );
}
