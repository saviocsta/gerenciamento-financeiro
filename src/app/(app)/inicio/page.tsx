import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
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
import { MoneyValue } from "@/components/privacy/privacy-provider";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import {
  filterTransactionsRespectingAccountBalanceDates,
  isNeutralForBudgetTotals,
  resolvePlanBalanceBase,
} from "@/lib/finance/accounts";
import {
  buildBudgetTransactionsWithCardStatements,
  computeCardStatementSummary,
  formatShortDayMonthPt,
} from "@/lib/finance/credit-cards";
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
  searchParams: Promise<{ aviso?: string; editar?: string }>;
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
  const accountInputs = data.accounts.map((a) => ({
    id: a.id,
    name: a.name,
    color: a.color,
    initialBalanceCents: a.initial_balance_cents,
    balanceDate: a.balance_date,
    isActive: a.is_active,
    sortOrder: a.sort_order,
  }));

  const balanceBase = resolvePlanBalanceBase({
    planInitialBalanceCents: activePlan.initial_balance_cents,
    planInitialBalanceDate: activePlan.initial_balance_date,
    accounts: accountInputs,
    transactions: data.transactions.map((t) => ({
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
  });

  const effectiveTransactions = filterTransactionsRespectingAccountBalanceDates(
    data.transactions,
    accountInputs,
  );

  const cardInputs = data.creditCards.map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
    limitCents: c.limit_cents,
    personalLimitCents: c.personal_limit_cents,
    closingDay: c.closing_day,
    dueDay: c.due_day,
    last4: c.last4,
    isActive: c.is_active,
  }));
  const statementInputs = data.creditCardStatements.map((s) => ({
    id: s.id,
    creditCardId: s.credit_card_id,
    statementMonth: s.statement_month,
    status: s.status,
    paidAmountCents: s.paid_amount_cents,
    paidAt: s.paid_at,
    paidAccountId: s.paid_account_id,
  }));

  // Compras no cartão não entram como contas avulsas no "Disponível por dia" nem nas previsões:
  // cada cartão entra pela sua fatura consolidada com valor e data de vencimento reais.
  const { budgetTransactions: txInputs, statementBills } =
    buildBudgetTransactionsWithCardStatements({
      cards: cardInputs,
      transactions: effectiveTransactions.map((t) => ({
        id: t.id,
        creditCardId: t.credit_card_id,
        statementMonth: t.statement_month,
        type: t.type,
        amountCents: t.amount_cents,
        date: t.date,
        status: t.status,
        statementPaymentId: t.statement_payment_id,
        notes: t.notes,
        isCltPayrollLoan: t.is_clt_payroll_loan,
        isNeutralTransferOrCardPayment: isNeutralForBudgetTotals(t),
        installmentTotal: t.installment_total,
      })),
      statements: statementInputs,
      referenceDateIso: todayIso,
    });

  const registeredCardIds = new Set(data.creditCards.map((c) => c.id));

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
    initialBalanceCents: balanceBase.initialBalanceCents,
    initialBalanceDate: balanceBase.initialBalanceDate,
    referenceDate: todayIso,
    schedules: scheduleInputs,
    manualEvents: eventInputs,
    transactions: txInputs,
    customHolidays: holidayInputs,
  });

  // Pendências já descontadas dentro do ciclo atual até o próximo pagamento
  // (contas fora do cartão + faturas consolidadas que vencem no ciclo)
  const pendingNonCardInCycle = effectiveTransactions.filter(
    (t) =>
      t.type === "expense" &&
      !(t.credit_card_id && registeredCardIds.has(t.credit_card_id)) &&
      !t.is_clt_payroll_loan &&
      !isNeutralForBudgetTotals(t) &&
      t.status === "pending" &&
      t.date >= cycleSummary.cycleStartDate &&
      t.date <= cycleSummary.cycleEndDate,
  );
  const pendingStatementsInCycle = statementBills.filter(
    (b) =>
      b.pendingCents > 0 &&
      b.dueDateIso >= cycleSummary.cycleStartDate &&
      b.dueDateIso <= cycleSummary.cycleEndDate,
  );
  const pendingInCycleCount =
    pendingNonCardInCycle.length + pendingStatementsInCycle.length;
  const pendingBillsInCycleCents = sumCents([
    ...pendingNonCardInCycle.map((t) => t.amount_cents),
    ...pendingStatementsInCycle.map((b) => b.pendingCents),
  ]);

  // Previsão de 6 meses para aviso de mês negativo
  const forecast6m = calculateMonthlyForecast({
    initialBalanceCents: balanceBase.initialBalanceCents,
    initialBalanceDate: balanceBase.initialBalanceDate,
    startMonth: currentMonth,
    endMonth: addYearMonths(currentMonth, 5),
    schedules: scheduleInputs,
    manualEvents: eventInputs,
    transactions: txInputs,
    customHolidays: holidayInputs,
    todayIso,
  });
  const firstNegativeMonth = forecast6m.negativeMonths[0] ?? null;

  // Próximas contas pendentes: contas fora do cartão + faturas consolidadas de cada cartão
  // (nunca exibe compras individuais no cartão como contas a pagar)
  const categoryMap = new Map(data.categories.map((c) => [c.id, c]));
  const nonCardUpcomingBills: UpcomingBillItem[] = data.transactions
    .filter(
      (t) =>
        t.type === "expense" &&
        !(t.credit_card_id && registeredCardIds.has(t.credit_card_id)) &&
        !t.is_clt_payroll_loan &&
        !isNeutralForBudgetTotals(t) &&
        t.status === "pending",
    )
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

  const cardStatementUpcomingBills: UpcomingBillItem[] = statementBills
    .filter((b) => b.pendingCents > 0)
    .map((b) => ({
      id: b.id,
      description: b.description,
      date: b.dueDateIso,
      amountCents: b.pendingCents,
      categoryName: `Fecha ${formatShortDayMonthPt(b.closingDateIso)}`,
      categoryIcon: "credit-card",
      categoryColor: b.cardColor || "#8B5CF6",
      isMandatory: true,
      isCardStatement: true,
      href: "/categorias?aba=cartoes",
    }));

  const allUpcomingBills = [
    ...nonCardUpcomingBills,
    ...cardStatementUpcomingBills,
  ].sort((a, b) => a.date.localeCompare(b.date));

  const upcomingBills: UpcomingBillItem[] = allUpcomingBills.slice(0, 3);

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

  const hasAnyAlert =
    Boolean(firstNegativeMonth) ||
    categoryAlerts.length > 0 ||
    unconfirmedPastEvents.length > 0;

  const availablePerDayColor =
    cycleSummary.availablePerDayCents < 0
      ? "text-[var(--danger)]"
      : cycleSummary.availablePerDayCents > 0
        ? "text-[var(--success)]"
        : "text-[var(--fg)]";

  const remainingCycleColor =
    cycleSummary.remainingCents < 0
      ? "text-[var(--danger)]"
      : cycleSummary.remainingCents > 0
        ? "text-[var(--success)]"
        : "text-[var(--fg)]";

  const openingBalanceColor =
    cycleSummary.openingBalanceCents < 0
      ? "text-[var(--danger)]"
      : cycleSummary.openingBalanceCents > 0
        ? "text-[var(--success)]"
        : "text-[var(--fg)]";

  const cycleBlock = (
    <section className="space-y-4">
      <div className="mb-card p-5">
        {/* Em conta hoje acima do Disponível por dia (mesma fonte das Contas) */}
        <div className="mb-3 flex items-center justify-between gap-2 border-b-[0.5px] border-[var(--border)] pb-3">
          <Link
            href="/categorias?aba=contas"
            className="inline-flex items-baseline gap-2 transition-opacity hover:opacity-85"
          >
            <span className="text-[12px] font-normal text-[var(--fg-muted)]">
              Em conta hoje
            </span>
            <span
              className={`text-[15px] font-medium tabular-nums ${
                balanceBase.inAccountsTodayCents < 0
                  ? "text-[var(--danger)]"
                  : balanceBase.inAccountsTodayCents > 0
                    ? "text-[var(--fg)]"
                    : "text-[var(--fg-muted)]"
              }`}
            >
              <MoneyValue cents={balanceBase.inAccountsTodayCents} />
            </span>
          </Link>

          <CanIBuyButton
            initialBalanceCents={balanceBase.initialBalanceCents}
            initialBalanceDate={balanceBase.initialBalanceDate}
            referenceDate={todayIso}
            schedules={scheduleInputs}
            manualEvents={eventInputs}
            transactions={txInputs}
            customHolidays={holidayInputs}
          />
        </div>

        {/* Valor principal (36px) */}
        <div className="min-w-0">
          <p className="text-[12px] font-normal text-[var(--fg-muted)]">
            Disponível por dia
          </p>
          <p
            className={`mt-1 text-[36px] font-medium leading-[1.08] tracking-tight ${availablePerDayColor}`}
          >
            <MoneyValue cents={cycleSummary.availablePerDayCents} />
          </p>
        </div>

        {/* Sobra no ciclo logo embaixo */}
        <div className="mt-3 flex items-baseline gap-2">
          <span className="text-[12px] font-normal text-[var(--fg-muted)]">
            Sobra no ciclo
          </span>
          <span className={`text-[14px] font-medium ${remainingCycleColor}`}>
            <MoneyValue cents={cycleSummary.remainingCents} />
          </span>
        </div>

        {/* Barra do ciclo com datas e "Faltam X dias" */}
        <CycleProgressStrip
          totalDays={cycleSummary.totalDays}
          remainingDays={cycleSummary.remainingDays}
          cycleStartDate={cycleSummary.cycleStartDate}
          nextPayDate={cycleSummary.nextPayDate}
          pendingBillsInCycleCount={pendingInCycleCount}
          pendingBillsInCycleCents={pendingBillsInCycleCents}
        />

        {/* Linha única: Saldo inicial, Entradas e Saídas */}
        <div className="mt-4 grid grid-cols-3 gap-2 border-t-[0.5px] border-[var(--border)] pt-4 sm:gap-4">
          <div className="min-w-0">
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Saldo inicial
            </p>
            <p className={`mt-1 truncate text-[14px] font-medium ${openingBalanceColor}`}>
              <MoneyValue cents={cycleSummary.openingBalanceCents} />
            </p>
          </div>
          <div className="min-w-0 border-l-[0.5px] border-[var(--border)] pl-3 sm:pl-4">
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Entradas
            </p>
            <p className="mt-1 truncate text-[14px] font-medium text-[var(--success)]">
              <MoneyValue cents={cycleSummary.totalInflowsCents} prefix="+" />
            </p>
          </div>
          <div className="min-w-0 border-l-[0.5px] border-[var(--border)] pl-3 sm:pl-4">
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Saídas
            </p>
            <p className="mt-1 truncate text-[14px] font-medium text-[var(--danger)]">
              <MoneyValue cents={cycleSummary.totalOutflowsCents} prefix="-" />
            </p>
          </div>
        </div>
      </div>

      {/* Próximas contas: somente as 3 primeiras + "Ver todas (N)" */}
      <UpcomingBillsCard
        planId={activePlan.id}
        bills={upcomingBills}
        totalPendingCount={allUpcomingBills.length}
        todayIso={todayIso}
      />
    </section>
  );

  // Só renderiza bloco de alertas quando houver alerta real (mês negativo ou limite >= 80%)
  const alertsBlock = hasAnyAlert ? (
    <section className="space-y-3">
      {firstNegativeMonth && (
        <Link
          href="/planejar"
          className="card-interactive flex items-center gap-3 rounded-[20px] border-[0.5px] border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 py-3 text-[12px] text-[var(--danger)]"
        >
          <TrendingDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-[var(--fg)]">
              Saldo negativo previsto em{" "}
              {formatYmShort(firstNegativeMonth.month)}
            </p>
            <p className="mt-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
              Fechamento projetado:{" "}
              <MoneyValue
                cents={firstNegativeMonth.closingBalanceCents}
                className="font-medium text-[var(--danger)]"
              />
              {forecast6m.negativeMonths.length > 1
                ? ` · ${forecast6m.negativeMonths.length} meses no vermelho`
                : ""}
            </p>
          </div>
        </Link>
      )}

      {unconfirmedPastEvents.length > 0 && (
        <Link
          href="/pagamentos?aba=eventos"
          className="card-interactive flex items-center gap-3 rounded-[20px] border-[0.5px] border-amber-400/35 bg-amber-400/10 px-4 py-3 text-[12px] text-amber-300"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-[var(--fg)]">
              {unconfirmedPastEvents.length === 1
                ? `Confirmar recebimento: ${unconfirmedPastEvents[0]!.label}`
                : `${unconfirmedPastEvents.length} eventos previstos aguardam confirmação`}
            </p>
            <p className="mt-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
              Eventos marcados como &ldquo;Previsto&rdquo; em datas passadas não
              entram no saldo realizado até você confirmar o recebimento.
            </p>
          </div>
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
      aria-label="Atalhos rápidos"
      className="flex flex-wrap items-center gap-2.5"
    >
      <Link
        href="/relatorios"
        className="card-interactive inline-flex min-h-10 items-center gap-2 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
      >
        <BarChart3 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
        <span>Relatórios</span>
      </Link>

      <Link
        href="/categorias?aba=contas"
        className="card-interactive inline-flex min-h-10 items-center gap-2 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
      >
        <Landmark className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
        <span>Contas e cartões</span>
      </Link>

      <Link
        href="/planejamentos"
        className="card-interactive inline-flex min-h-10 items-center gap-2 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
      >
        <FolderKanban className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
        <span>Planejamentos</span>
      </Link>
    </section>
  );

  const reminderBills = data.transactions
    .filter(
      (t) =>
        t.type === "expense" &&
        !(t.credit_card_id && registeredCardIds.has(t.credit_card_id)) &&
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
        initialEditing={params.editar === "1"}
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
