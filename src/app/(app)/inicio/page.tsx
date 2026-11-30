import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarClock,
  ChevronRight,
  FolderKanban,
  FolderPlus,
  Tag,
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
import { mapPayScheduleRowToResolved } from "@/lib/supabase/pay-schedule-mapper";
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
    schedules: data.paySchedules.map(mapPayScheduleRowToResolved),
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

  const showRemainingSeparately =
    cycleSummary.remainingCents !== cycleSummary.availablePerDayCents;

  const cycleBlock = (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <PlanBadge
            icon={activePlan.icon}
            color={activePlan.color}
            size="md"
          />
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold tracking-tight text-[var(--fg)] sm:text-xl">
              {activePlan.name}
            </h1>
            <p className="inline-flex items-center gap-1 text-xs tabular-nums text-[var(--fg-muted)]">
              <CalendarClock className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              Próx. pagamento: {formatIsoDateBr(cycleSummary.nextPayDate)} (
              {cycleSummary.remainingDays}{" "}
              {cycleSummary.remainingDays === 1 ? "dia" : "dias"})
            </p>
          </div>
        </div>
      </div>

      {/* Destaque único: Disponível por dia (+ Sobra apenas quando diferente) */}
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-4 py-3.5">
        <div>
          <p className="text-xs font-semibold text-[var(--accent)]">
            Disponível por dia
          </p>
          <p
            className={`mt-0.5 text-2xl font-extrabold tracking-tight tabular-nums sm:text-3xl ${
              cycleSummary.availablePerDayCents < 0
                ? "text-[var(--danger)]"
                : "text-[var(--fg)]"
            }`}
          >
            {formatCentsToBrl(cycleSummary.availablePerDayCents)}
          </p>
        </div>

        {showRemainingSeparately && (
          <div className="text-right">
            <p className="text-[11px] font-medium text-[var(--fg-muted)]">
              Sobra no ciclo
            </p>
            <p
              className={`mt-0.5 text-base font-bold tabular-nums ${
                cycleSummary.remainingCents < 0
                  ? "text-[var(--danger)]"
                  : "text-[var(--fg)]"
              }`}
            >
              {formatCentsToBrl(cycleSummary.remainingCents)}
            </p>
          </div>
        )}
      </div>

      {/* Linha compacta com Saldo inicial, Entradas e Saídas */}
      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--border)] pt-3.5 sm:gap-4">
        <div>
          <p className="text-[11px] font-medium text-[var(--fg-muted)]">
            Saldo inicial
          </p>
          <p className="mt-0.5 text-sm font-bold tabular-nums text-[var(--fg)] sm:text-base">
            {formatCentsToBrl(cycleSummary.openingBalanceCents)}
          </p>
        </div>
        <div className="border-l border-[var(--border)] pl-2.5 sm:pl-4">
          <p className="text-[11px] font-medium text-[var(--fg-muted)]">
            Entradas
          </p>
          <p className="mt-0.5 text-sm font-bold tabular-nums text-[var(--success)] sm:text-base">
            +{formatCentsToBrl(cycleSummary.totalInflowsCents)}
          </p>
        </div>
        <div className="border-l border-[var(--border)] pl-2.5 sm:pl-4">
          <p className="text-[11px] font-medium text-[var(--fg-muted)]">
            Saídas
          </p>
          <p className="mt-0.5 text-sm font-bold tabular-nums text-[var(--danger)] sm:text-base">
            -{formatCentsToBrl(cycleSummary.totalOutflowsCents)}
          </p>
        </div>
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
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--fg-muted)]">
          Nenhum limite de categoria acima de 80% neste mês.{" "}
          <Link
            href="/categorias"
            className="font-semibold text-[var(--accent)] hover:underline"
          >
            Definir limites
          </Link>
        </div>
      )}
    </section>
  );

  const shortcutsBlock = (
    <section
      aria-label="Mais ferramentas"
      className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
    >
      <Link
        href="/relatorios"
        className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg)]/60"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/12 text-[var(--accent)]">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[var(--fg)]">
              Relatórios, Importar e Exportar
            </h2>
            <p className="truncate text-xs text-[var(--fg-muted)]">
              Gráficos, XLSX, CSV, OFX, PDF e backup JSON
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
      </Link>

      <Link
        href="/categorias"
        className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg)]/60"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/12 text-[var(--accent)]">
            <Tag className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[var(--fg)]">
              Categorias e Cartões
            </h2>
            <p className="truncate text-xs text-[var(--fg-muted)]">
              {data.categories.length} categorias · {data.creditCards.length}{" "}
              {data.creditCards.length === 1 ? "cartão" : "cartões"}
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
      </Link>

      <Link
        href="/planejamentos"
        className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg)]/60"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/12 text-[var(--accent)]">
            <FolderKanban className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[var(--fg)]">
              Planejamentos
            </h2>
            <p className="truncate text-xs text-[var(--fg-muted)]">
              Trocar, duplicar ou comparar planejamentos lado a lado
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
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
