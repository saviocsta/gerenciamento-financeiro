import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  ChevronRight,
  FolderKanban,
  FolderPlus,
  Landmark,
  TrendingDown,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CanIBuyButton,
  CycleProgressStrip,
  UpcomingBillsCard,
  type UpcomingBillItem,
} from "@/components/dashboard/inicio-interactive-sections";
import { ReorderableDashboard } from "@/components/dashboard/reorderable-dashboard";
import { WidgetAndRemindersSync } from "@/components/native/widget-and-reminders-sync";
import { FirstUseWizard } from "@/components/onboarding/first-use-wizard";
import { PlanBadge } from "@/components/plans/plan-icon";
import { MoneyValue } from "@/components/privacy/privacy-provider";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import {
  computeAccountsOverview,
  isNeutralForBudgetTotals,
} from "@/lib/finance/accounts";
import { computeCardStatementSummary } from "@/lib/finance/credit-cards";
import { shouldShowFirstUseOnboarding } from "@/lib/onboarding/eligibility";
import { computeCategoryBudgetStatus } from "@/lib/finance/categories";
import { resolveCategoryIconId } from "@/lib/finance/category-icons";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { addYearMonths, calculateMonthlyForecast } from "@/lib/finance/forecast";
import { sumCents } from "@/lib/finance/money";
import { calculatePayCycleSummary } from "@/lib/finance/pay-cycles";
import { normalizeDashboardOrder } from "@/lib/keyboard/shortcuts";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { mapPayScheduleRowToResolved } from "@/lib/supabase/pay-schedule-mapper";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Início",
};

const SHORT_MONTHS_PT = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

function formatYmShort(ym: string): string {
  const [year, month] = ym.split("-");
  const idx = Number(month) - 1;
  return `${SHORT_MONTHS_PT[idx] ?? month}/${(year ?? "").slice(-2)}`;
}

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
        <EmptyState
          icon={FolderPlus}
          title={`Bem-vindo, ${firstName}! Crie seu primeiro planejamento`}
          description="Ao criar um planejamento, as 12 categorias padrão são geradas automaticamente e você já pode acompanhar saldo, contas e previsões."
          action={
            <Link
              href="/planejamentos?novo=1"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-fg)] shadow-sm hover:opacity-95"
            >
              Criar primeiro planejamento
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          }
        />
      </div>
    );
  }

  const todayIso = todayIsoInSaoPaulo();
  const currentMonth = todayIso.slice(0, 7);
  const data = await getPlanFinancialData(context.userId, activePlan.id);

  const scheduleInputs = data.paySchedules.map(mapPayScheduleRowToResolved);
  const eventInputs = data.payEvents.map((e) => ({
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
  }));
  const txInputs = data.transactions.map((t) => ({
    id: t.id,
    type: t.type,
    amountCents: t.amount_cents,
    date: t.date,
    status: t.status,
    isCltPayrollLoan: t.is_clt_payroll_loan,
    isNeutralTransferOrCardPayment: isNeutralForBudgetTotals(t),
    installmentTotal: t.installment_total,
  }));

  const accountsOverview = computeAccountsOverview(
    data.accounts.map((a) => ({
      id: a.id,
      name: a.name,
      color: a.color,
      initialBalanceCents: a.initial_balance_cents,
      balanceDate: a.balance_date,
      isActive: a.is_active,
      sortOrder: a.sort_order,
    })),
    data.transactions.map((t) => ({
      id: t.id,
      accountId: t.account_id,
      creditCardId: t.credit_card_id,
      type: t.type,
      amountCents: t.amount_cents,
      date: t.date,
      status: t.status,
      transferGroupId: t.transfer_group_id,
      statementPaymentId: t.statement_payment_id,
    })),
  );

  const showOnboarding = shouldShowFirstUseOnboarding({
    onboardingCompleted: Boolean(profile?.onboarding_completed),
    transactionsCount: data.transactions.length,
    paySchedulesCount: data.paySchedules.length,
    accountsCount: data.accounts.length,
    creditCardsCount: data.creditCards.length,
  });
  const holidayInputs = data.holidays.map((h) => ({
    date: h.date,
    name: h.name,
    scope: h.scope,
    isRecurringAnnual: h.is_recurring_annual,
  }));

  const cycleSummary = calculatePayCycleSummary({
    initialBalanceCents: activePlan.initial_balance_cents,
    initialBalanceDate: activePlan.initial_balance_date,
    referenceDate: todayIso,
    schedules: scheduleInputs,
    manualEvents: eventInputs,
    transactions: txInputs,
    customHolidays: holidayInputs,
  });

  // Pendências já descontadas dentro do ciclo atual até o próximo pagamento
  const pendingInCycle = data.transactions.filter(
    (t) =>
      t.type === "expense" &&
      !t.is_clt_payroll_loan &&
      !isNeutralForBudgetTotals(t) &&
      t.status === "pending" &&
      t.date >= cycleSummary.cycleStartDate &&
      t.date <= cycleSummary.cycleEndDate,
  );
  const pendingBillsInCycleCents = sumCents(
    pendingInCycle.map((t) => t.amount_cents),
  );

  // Previsão de 6 meses para aviso de mês negativo
  const forecast6m = calculateMonthlyForecast({
    initialBalanceCents: activePlan.initial_balance_cents,
    initialBalanceDate: activePlan.initial_balance_date,
    startMonth: currentMonth,
    endMonth: addYearMonths(currentMonth, 5),
    schedules: scheduleInputs,
    manualEvents: eventInputs,
    transactions: txInputs,
    customHolidays: holidayInputs,
    todayIso,
  });
  const firstNegativeMonth = forecast6m.negativeMonths[0] ?? null;

  // Próximas contas pendentes (atrasadas recentes ou a vencer)
  const categoryMap = new Map(data.categories.map((c) => [c.id, c]));
  const upcomingBills: UpcomingBillItem[] = data.transactions
    .filter(
      (t) =>
        t.type === "expense" &&
        !t.is_clt_payroll_loan &&
        !isNeutralForBudgetTotals(t) &&
        t.status === "pending",
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5)
    .map((t) => {
      const cat = t.category_id ? categoryMap.get(t.category_id) : undefined;
      return {
        id: t.id,
        description: t.description,
        date: t.date,
        amountCents: t.amount_cents,
        categoryName: cat?.name ?? "Sem categoria",
        categoryIcon: resolveCategoryIconId(cat?.icon, cat?.name),
        categoryColor: cat?.color ?? "#64748B",
        isMandatory: t.is_mandatory,
      };
    });

  // Alertas de categorias >= 80% no mês atual
  const spentByCat = new Map<string, number>();
  for (const tx of data.transactions) {
    if (
      tx.date.slice(0, 7) !== currentMonth ||
      tx.type === "income" ||
      tx.is_clt_payroll_loan ||
      isNeutralForBudgetTotals(tx) ||
      !tx.category_id
    ) {
      continue;
    }
    spentByCat.set(
      tx.category_id,
      (spentByCat.get(tx.category_id) ?? 0) + tx.amount_cents,
    );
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

  // Eventos "Previsto" de datas passadas que aguardam confirmação de recebimento
  const unconfirmedPastEvents = data.payEvents.filter(
    (ev) =>
      ev.event_type !== "no_salary" &&
      ev.status === "expected" &&
      ev.amount_cents > 0 &&
      ev.adjusted_date < todayIso,
  );

  const initialOrder = normalizeDashboardOrder(profile?.dashboard_layout);

  const showRemainingSeparately =
    cycleSummary.remainingCents !== cycleSummary.availablePerDayCents;

  const hasAnyAlert =
    Boolean(firstNegativeMonth) ||
    categoryAlerts.length > 0 ||
    unconfirmedPastEvents.length > 0;

  const cycleBlock = (
    <section className="space-y-4">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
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
              <p className="text-xs text-[var(--fg-muted)]">
                Visão até o próximo pagamento
              </p>
            </div>
          </div>

          <CanIBuyButton
            initialBalanceCents={activePlan.initial_balance_cents}
            initialBalanceDate={activePlan.initial_balance_date}
            referenceDate={todayIso}
            schedules={scheduleInputs}
            manualEvents={eventInputs}
            transactions={txInputs}
            customHolidays={holidayInputs}
          />
        </div>

        {/* Destaque único: Disponível por dia (+ Sobra apenas quando diferente) */}
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-4 py-3.5">
          <div>
            <p className="text-xs font-semibold text-[var(--accent)]">
              Disponível por dia
            </p>
            <p
              className={`mt-0.5 text-2xl font-extrabold tracking-tight sm:text-3xl ${
                cycleSummary.availablePerDayCents < 0
                  ? "text-[var(--danger)]"
                  : "text-[var(--fg)]"
              }`}
            >
              <MoneyValue cents={cycleSummary.availablePerDayCents} />
            </p>
          </div>

          {showRemainingSeparately && (
            <div className="text-right">
              <p className="text-[11px] font-medium text-[var(--fg-muted)]">
                Sobra no ciclo
              </p>
              <p
                className={`mt-0.5 text-base font-bold ${
                  cycleSummary.remainingCents < 0
                    ? "text-[var(--danger)]"
                    : "text-[var(--fg)]"
                }`}
              >
                <MoneyValue cents={cycleSummary.remainingCents} />
              </p>
            </div>
          )}
        </div>

        {/* Barra compacta do ciclo até o próximo pagamento */}
        <CycleProgressStrip
          totalDays={cycleSummary.totalDays}
          remainingDays={cycleSummary.remainingDays}
          cycleStartDate={cycleSummary.cycleStartDate}
          nextPayDate={cycleSummary.nextPayDate}
          pendingBillsInCycleCount={pendingInCycle.length}
          pendingBillsInCycleCents={pendingBillsInCycleCents}
        />

        {/* Linha compacta com Saldo inicial, Entradas e Saídas */}
        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--border)] pt-3.5 sm:gap-4">
          <div>
            <p className="text-[11px] font-medium text-[var(--fg-muted)]">
              Saldo inicial
            </p>
            <p className="mt-0.5 text-sm font-bold text-[var(--fg)] sm:text-base">
              <MoneyValue cents={cycleSummary.openingBalanceCents} />
            </p>
          </div>
          <div className="border-l border-[var(--border)] pl-2.5 sm:pl-4">
            <p className="text-[11px] font-medium text-[var(--fg-muted)]">
              Entradas
            </p>
            <p className="mt-0.5 text-sm font-bold text-[var(--success)] sm:text-base">
              <MoneyValue cents={cycleSummary.totalInflowsCents} prefix="+" />
            </p>
          </div>
          <div className="border-l border-[var(--border)] pl-2.5 sm:pl-4">
            <p className="text-[11px] font-medium text-[var(--fg-muted)]">
              Saídas
            </p>
            <p className="mt-0.5 text-sm font-bold text-[var(--danger)] sm:text-base">
              <MoneyValue cents={cycleSummary.totalOutflowsCents} prefix="-" />
            </p>
          </div>
        </div>
      </div>

      {/* Próximas contas com botão rápido "Marcar como paga" */}
      <UpcomingBillsCard bills={upcomingBills} todayIso={todayIso} />
    </section>
  );

  // Só renderiza bloco de alertas quando houver alerta real (mês negativo ou limite >= 80%)
  const alertsBlock = hasAnyAlert ? (
    <section className="space-y-2.5">
      {firstNegativeMonth && (
        <Link
          href="/planejar"
          className="flex items-center justify-between gap-3 rounded-2xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-700 transition-colors hover:bg-red-500/15 dark:text-red-300"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <TrendingDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-bold">
                Atenção: saldo negativo previsto em{" "}
                {formatYmShort(firstNegativeMonth.month)}
              </p>
              <p className="mt-0.5 opacity-90">
                Fechamento projetado:{" "}
                <MoneyValue
                  cents={firstNegativeMonth.closingBalanceCents}
                  className="font-bold"
                />
                {forecast6m.negativeMonths.length > 1
                  ? ` (${forecast6m.negativeMonths.length} meses no vermelho)`
                  : ""}
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      )}

      {unconfirmedPastEvents.length > 0 && (
        <Link
          href="/pagamentos?aba=eventos"
          className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 transition-colors hover:bg-amber-500/15 dark:text-amber-200"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-bold">
                {unconfirmedPastEvents.length === 1
                  ? `Confirmar recebimento: ${unconfirmedPastEvents[0]!.label}`
                  : `${unconfirmedPastEvents.length} eventos previstos aguardam confirmação`}
              </p>
              <p className="mt-0.5 opacity-90">
                Eventos marcados como &ldquo;Previsto&rdquo; em datas passadas não
                entram no saldo realizado até você confirmar o recebimento.
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      )}

      {categoryAlerts.map(({ category, status }) => (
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
            Gasto de <MoneyValue cents={status.spentCents} /> sobre limite de{" "}
            <MoneyValue cents={status.monthlyLimitCents ?? 0} /> neste mês.
          </span>
        </Alert>
      ))}
    </section>
  ) : null;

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
              Relatórios e Resumo do Mês
            </h2>
            <p className="truncate text-xs text-[var(--fg-muted)]">
              Gráfico de rosca, resumo mensal, XLSX, CSV, OFX e PDF
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
      </Link>

      <Link
        href="/categorias?aba=contas"
        className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg)]/60"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/12 text-[var(--accent)]">
            <Landmark className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[var(--fg)]">
              Contas e Cartões
            </h2>
            <p className="truncate text-xs text-[var(--fg-muted)]">
              {accountsOverview.summaries.length > 0 ? (
                <>
                  Total em contas:{" "}
                  <strong className="text-[var(--fg)]">
                    <MoneyValue
                      cents={accountsOverview.totalCurrentBalanceCents}
                    />
                  </strong>{" "}
                  · {data.creditCards.length}{" "}
                  {data.creditCards.length === 1 ? "cartão" : "cartões"}
                </>
              ) : (
                <>
                  {data.categories.length} categorias · {data.creditCards.length}{" "}
                  {data.creditCards.length === 1 ? "cartão" : "cartões"}
                </>
              )}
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
              Trocar, duplicar ou comparar
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
      </Link>
    </section>
  );

  const reminderBills = data.transactions
    .filter(
      (t) =>
        t.type === "expense" &&
        !t.is_clt_payroll_loan &&
        !isNeutralForBudgetTotals(t) &&
        t.date >= todayIso,
    )
    .slice(0, 30)
    .map((t) => ({
      id: t.id,
      description: t.description,
      amountCents: t.amount_cents,
      dueDateIso: t.date,
      status: t.status,
    }));

  const reminderCardStatements = data.creditCards
    .filter((c) => c.is_active)
    .map((card) => {
      const summary = computeCardStatementSummary(
        {
          id: card.id,
          name: card.name,
          color: card.color,
          limitCents: card.limit_cents,
          personalLimitCents: card.personal_limit_cents,
          closingDay: card.closing_day,
          dueDay: card.due_day,
          last4: card.last4,
          isActive: card.is_active,
        },
        currentMonth,
        data.transactions.map((t) => ({
          id: t.id,
          creditCardId: t.credit_card_id,
          statementMonth: t.statement_month,
          type: t.type,
          amountCents: t.amount_cents,
          date: t.date,
          status: t.status,
          statementPaymentId: t.statement_payment_id,
          notes: t.notes,
        })),
        {
          referenceDateIso: todayIso,
          statements: data.creditCardStatements.map((s) => ({
            id: s.id,
            creditCardId: s.credit_card_id,
            statementMonth: s.statement_month,
            status: s.status,
            paidAmountCents: s.paid_amount_cents,
            paidAt: s.paid_at,
            paidAccountId: s.paid_account_id,
          })),
        },
      );
      return {
        cardId: card.id,
        cardName: card.name,
        statementMonth: currentMonth,
        dueDateIso: summary.dueDateIso,
        pendingCents: summary.statementPendingCents,
        statementStatus: summary.statementStatus,
      };
    });

  return (
    <div className="space-y-6">
      <WidgetAndRemindersSync
        availablePerDayCents={cycleSummary.availablePerDayCents}
        cycleLabel={`${cycleSummary.remainingDays} dia${cycleSummary.remainingDays === 1 ? "" : "s"} até o pagamento`}
        bills={reminderBills}
        cardStatements={reminderCardStatements}
      />
      {params.aviso === "senha_atualizada" && (
        <Alert variant="success" title="Senha atualizada">
          Sua nova senha foi salva com sucesso.
        </Alert>
      )}

      {showOnboarding && (
        <FirstUseWizard
          planId={activePlan.id}
          todayIso={todayIso}
          firstName={firstName}
        />
      )}

      <ReorderableDashboard
        initialOrder={initialOrder}
        blocks={{
          cycle_summary: {
            title: "Ciclo e próximas contas",
            content: cycleBlock,
          },
          ...(alertsBlock
            ? {
                budget_alerts: {
                  title: "Alertas",
                  content: alertsBlock,
                },
              }
            : {}),
          quick_shortcuts: {
            title: "Mais ferramentas",
            content: shortcutsBlock,
          },
        }}
      />
    </div>
  );
}
