"use client";

import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  Plus,
  Sparkles,
  Table2,
  Target,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { useActionState, useMemo, useState, useTransition } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ActionResult } from "@/app/actions/auth";
import {
  addGoalContributionAction,
  createInstallmentsAction,
  deleteGoalAction,
  quickInlineUpdateTransactionAction,
  saveGoalAction,
} from "@/app/actions/planning";
import { PageHeader } from "@/components/layout/page-header";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import {
  AnimatedProgressBar,
  AnimatedTabBar,
  CollapsibleSection,
  DirectionalSlide,
  FloatingToast,
  MotionSheet,
  StaggerCard,
} from "@/components/motion/primitives";
import { MoneyValue, usePrivacy } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/ui/custom-select";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { MonthPicker } from "@/components/ui/month-picker";
import {
  dayOfWeekUtc,
  daysInMonth,
  formatPartsToIso,
  type HolidayEntry,
} from "@/lib/finance/business-days";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { mapPayScheduleRowToResolved } from "@/lib/supabase/pay-schedule-mapper";
import {
  filterTransactionsRespectingAccountBalanceDates,
  isNeutralForBudgetTotals,
  resolvePlanBalanceBase,
} from "@/lib/finance/accounts";
import { buildBudgetTransactionsWithCardStatements } from "@/lib/finance/credit-cards";
import {
  addYearMonths,
  calculateGoalProgress,
  calculateMonthlyForecast,
  findLastInstallmentMonth,
  type ScenarioAdjustments,
} from "@/lib/finance/forecast";
import { parseBrlToCents } from "@/lib/finance/money";
import type {
  AccountRow,
  CategoryRow,
  CreditCardRow,
  CreditCardStatementRow,
  GoalRow,
  HolidayRow,
  PayEventRow,
  PayScheduleRow,
  PlanRow,
  TransactionRow,
} from "@/lib/supabase/types";

interface PlanningHubProps {
  plan: PlanRow;
  todayIso: string;
  schedules: PayScheduleRow[];
  payEvents: PayEventRow[];
  holidays: HolidayRow[];
  categories: CategoryRow[];
  accounts?: AccountRow[];
  creditCards: CreditCardRow[];
  creditCardStatements?: CreditCardStatementRow[];
  transactions: TransactionRow[];
  goals: GoalRow[];
}

type HorizonMode = "6m" | "12m" | "24m" | "last_installment" | "custom";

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

function formatYmShortPt(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const year2 = ym.slice(2, 4);
  const monthIdx = Number(ym.slice(5, 7)) - 1;
  const label = SHORT_MONTHS_PT[monthIdx] ?? ym.slice(5, 7);
  return `${label}/${year2}`;
}

function formatAxisBrl(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1000) {
    const k = (abs / 1000).toFixed(abs >= 10000 ? 0 : 1).replace(".", ",");
    return `${sign}R$${k}k`;
  }
  return `${sign}R$${Math.round(abs)}`;
}

function safeParseBrl(raw: string): number {
  if (!raw.trim()) return 0;
  try {
    return parseBrlToCents(raw);
  } catch {
    return 0;
  }
}

function centsToInput(cents: number): string {
  const reais = Math.floor(cents / 100);
  const centavos = String(cents % 100).padStart(2, "0");
  return `${reais.toLocaleString("pt-BR")},${centavos}`;
}

export function PlanningHub({
  plan,
  todayIso,
  schedules,
  payEvents,
  holidays,
  categories,
  accounts = [],
  creditCards,
  creditCardStatements = [],
  transactions,
  goals,
}: PlanningHubProps) {
  const { formatMoney, hideValues } = usePrivacy();
  const reducedMotion = useAppReducedMotion();
  const currentMonth = todayIso.slice(0, 7);
  const [tab, setTab] = useState<"forecast" | "calendar" | "table" | "goals">(
    "forecast",
  );
  const [tabDir, setTabDir] = useState<1 | -1 | 0>(0);
  const PLAN_TABS = ["forecast", "calendar", "table", "goals"] as const;
  function selectTab(next: "forecast" | "calendar" | "table" | "goals") {
    const prevIdx = PLAN_TABS.indexOf(tab);
    const nextIdx = PLAN_TABS.indexOf(next);
    setTabDir(nextIdx > prevIdx ? 1 : nextIdx < prevIdx ? -1 : 0);
    setTab(next);
  }
  const [viewMonthDir, setViewMonthDir] = useState<1 | -1 | 0>(0);
  const [horizon, setHorizon] = useState<HorizonMode>("12m");
  const [customEndMonth, setCustomEndMonth] = useState(
    addYearMonths(currentMonth, 12),
  );

  // Simulador "e se?" (recolhido atrás do botão "Simular")
  const [showSimulator, setShowSimulator] = useState(false);
  const [expandedForecastMonths, setExpandedForecastMonths] = useState<
    Record<string, boolean>
  >({});
  const [simIncomeDelta, setSimIncomeDelta] = useState("");
  const [simExpenseCutPct, setSimExpenseCutPct] = useState("0");
  const [simOneTimeAmount, setSimOneTimeAmount] = useState("");
  const [simOneTimeMonth, setSimOneTimeMonth] = useState(
    addYearMonths(currentMonth, 1),
  );
  const [simInstAmount, setSimInstAmount] = useState("");
  const [simInstCount, setSimInstCount] = useState("12");

  // Calendário e Tabela Editável
  const [viewMonth, setViewMonth] = useState(currentMonth);
  const [selectedDay, setSelectedDay] = useState<string>(todayIso);
  const [editedRows, setEditedRows] = useState<
    Record<
      string,
      {
        description: string;
        date: string;
        amount: string;
        categoryId: string;
        status: "paid" | "pending";
        isMandatory: boolean;
      }
    >
  >({});

  // Feedback e Ações
  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);
  const [isMutating, startMutation] = useTransition();
  const [contribInputs, setContribInputs] = useState<Record<string, string>>(
    {},
  );

  const [, installmentAction, isSavingInstallment] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await createInstallmentsAction(prev, fd);
    if (res.message) {
      setFeedback({ variant: res.ok ? "success" : "error", text: res.message });
    }
    return res;
  }, null);

  const [, goalAction, isSavingGoal] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await saveGoalAction(prev, fd);
    if (res.message) {
      setFeedback({ variant: res.ok ? "success" : "error", text: res.message });
    }
    return res;
  }, null);

  const lastInstallmentMonth = useMemo(
    () =>
      findLastInstallmentMonth(
        transactions.map((t) => ({
          date: t.date,
          installmentTotal: t.installment_total,
        })),
      ),
    [transactions],
  );

  const resolvedEndMonth = useMemo(() => {
    if (horizon === "6m") return addYearMonths(currentMonth, 5);
    if (horizon === "12m") return addYearMonths(currentMonth, 11);
    if (horizon === "24m") return addYearMonths(currentMonth, 23);
    if (horizon === "last_installment") {
      return lastInstallmentMonth && lastInstallmentMonth >= currentMonth
        ? lastInstallmentMonth
        : addYearMonths(currentMonth, 11);
    }
    return /^\d{4}-\d{2}$/.test(customEndMonth) && customEndMonth >= currentMonth
      ? customEndMonth
      : addYearMonths(currentMonth, 11);
  }, [horizon, currentMonth, lastInstallmentMonth, customEndMonth]);

  const scheduleInputs = useMemo(
    () => schedules.map(mapPayScheduleRowToResolved),
    [schedules],
  );

  const eventInputs = useMemo(
    () =>
      payEvents.map((e) => ({
        id: e.id,
        payScheduleId: e.pay_schedule_id,
        referenceMonth: e.reference_month,
        eventType: e.event_type,
        label: e.label,
        scheduledDate: e.scheduled_date,
        adjustedDate: e.adjusted_date,
        amountCents: e.amount_cents,
        status: e.status,
      })),
    [payEvents],
  );

  const holidayInputs: HolidayEntry[] = useMemo(
    () =>
      holidays.map((h) => ({
        date: h.date,
        name: h.name,
        scope: h.scope,
        isRecurringAnnual: h.is_recurring_annual,
      })),
    [holidays],
  );

  const accountInputs = useMemo(
    () =>
      accounts.map((a) => ({
        id: a.id,
        name: a.name,
        color: a.color,
        initialBalanceCents: a.initial_balance_cents,
        balanceDate: a.balance_date,
        isActive: a.is_active,
        sortOrder: a.sort_order,
      })),
    [accounts],
  );

  const balanceBase = useMemo(
    () =>
      resolvePlanBalanceBase({
        planInitialBalanceCents: plan.initial_balance_cents,
        planInitialBalanceDate: plan.initial_balance_date,
        accounts: accountInputs,
        transactions: transactions.map((t) => ({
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
      }),
    [plan, accountInputs, transactions],
  );

  const txInputs = useMemo(() => {
    const effectiveTxs = filterTransactionsRespectingAccountBalanceDates(
      transactions,
      accountInputs,
    );
    const { budgetTransactions } = buildBudgetTransactionsWithCardStatements({
      cards: creditCards.map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        limitCents: c.limit_cents,
        personalLimitCents: c.personal_limit_cents,
        closingDay: c.closing_day,
        dueDay: c.due_day,
        last4: c.last4,
        isActive: c.is_active,
      })),
      transactions: effectiveTxs.map((t) => ({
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
      statements: creditCardStatements.map((s) => ({
        id: s.id,
        creditCardId: s.credit_card_id,
        statementMonth: s.statement_month,
        status: s.status,
        paidAmountCents: s.paid_amount_cents,
        paidAt: s.paid_at,
        paidAccountId: s.paid_account_id,
      })),
      referenceDateIso: todayIso,
    });
    return budgetTransactions;
  }, [transactions, accountInputs, creditCards, creditCardStatements, todayIso]);

  const baselineForecast = useMemo(
    () =>
      calculateMonthlyForecast({
        initialBalanceCents: balanceBase.initialBalanceCents,
        initialBalanceDate: balanceBase.initialBalanceDate,
        startMonth: currentMonth,
        endMonth: resolvedEndMonth,
        schedules: scheduleInputs,
        manualEvents: eventInputs,
        transactions: txInputs,
        customHolidays: holidayInputs,
        todayIso,
      }),
    [
      balanceBase,
      currentMonth,
      resolvedEndMonth,
      scheduleInputs,
      eventInputs,
      txInputs,
      holidayInputs,
      todayIso,
    ],
  );

  const scenarioAdjustments: ScenarioAdjustments = useMemo(
    () => ({
      monthlyIncomeDeltaCents: safeParseBrl(simIncomeDelta),
      expenseReductionPct: Number(simExpenseCutPct) || 0,
      oneTimeExpenseCents: safeParseBrl(simOneTimeAmount),
      oneTimeExpenseMonth: simOneTimeMonth,
      newInstallmentAmountCents: safeParseBrl(simInstAmount),
      newInstallmentCount: Math.max(1, Math.min(420, Number(simInstCount) || 1)),
      newInstallmentStartMonth: addYearMonths(currentMonth, 1),
    }),
    [
      simIncomeDelta,
      simExpenseCutPct,
      simOneTimeAmount,
      simOneTimeMonth,
      simInstAmount,
      simInstCount,
      currentMonth,
    ],
  );

  const hasSimulation =
    (scenarioAdjustments.monthlyIncomeDeltaCents ?? 0) !== 0 ||
    (scenarioAdjustments.expenseReductionPct ?? 0) > 0 ||
    (scenarioAdjustments.oneTimeExpenseCents ?? 0) > 0 ||
    (scenarioAdjustments.newInstallmentAmountCents ?? 0) > 0;

  const simulatedForecast = useMemo(() => {
    if (!hasSimulation) return null;
    return calculateMonthlyForecast({
      initialBalanceCents: balanceBase.initialBalanceCents,
      initialBalanceDate: balanceBase.initialBalanceDate,
      startMonth: currentMonth,
      endMonth: resolvedEndMonth,
      schedules: scheduleInputs,
      manualEvents: eventInputs,
      transactions: txInputs,
      customHolidays: holidayInputs,
      scenario: scenarioAdjustments,
      todayIso,
    });
  }, [
    hasSimulation,
    balanceBase,
    currentMonth,
    resolvedEndMonth,
    scheduleInputs,
    eventInputs,
    txInputs,
    holidayInputs,
    scenarioAdjustments,
    todayIso,
  ]);

  const chartData = useMemo(() => {
    return baselineForecast.months.map((point, idx) => ({
      month: point.month,
      monthLabel: formatYmShortPt(point.month),
      baseReais: Number((point.closingBalanceCents / 100).toFixed(2)),
      simReais: simulatedForecast
        ? Number(
            ((simulatedForecast.months[idx]?.closingBalanceCents ?? 0) / 100).toFixed(
              2,
            ),
          )
        : undefined,
    }));
  }, [baselineForecast, simulatedForecast]);

  // Dados do mês selecionado (Calendário e Tabela Editável)
  const monthTransactions = useMemo(
    () =>
      transactions
        .filter((t) => t.date.slice(0, 7) === viewMonth)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [transactions, viewMonth],
  );

  const calendarCells = useMemo(() => {
    const year = Number(viewMonth.slice(0, 4));
    const month = Number(viewMonth.slice(5, 7));
    const total = daysInMonth(year, month);
    const firstDow = dayOfWeekUtc(formatPartsToIso(year, month, 1));
    const cells: (string | null)[] = Array.from({ length: firstDow }, () => null);
    for (let d = 1; d <= total; d += 1) {
      cells.push(formatPartsToIso(year, month, d));
    }
    return cells;
  }, [viewMonth]);

  const txByDay = useMemo(() => {
    const map = new Map<string, TransactionRow[]>();
    for (const tx of monthTransactions) {
      const list = map.get(tx.date) ?? [];
      list.push(tx);
      map.set(tx.date, list);
    }
    return map;
  }, [monthTransactions]);

  function getRowDraft(tx: TransactionRow) {
    return (
      editedRows[tx.id] ?? {
        description: tx.description,
        date: tx.date,
        amount: centsToInput(tx.amount_cents),
        categoryId: tx.category_id ?? "",
        status: tx.status,
        isMandatory: tx.is_mandatory,
      }
    );
  }

  function updateRowDraft(
    tx: TransactionRow,
    patch: Partial<ReturnType<typeof getRowDraft>>,
  ) {
    setEditedRows((prev) => ({
      ...prev,
      [tx.id]: { ...getRowDraft(tx), ...patch },
    }));
  }

  function handleSaveInlineRow(tx: TransactionRow) {
    const draft = getRowDraft(tx);
    setFeedback(null);
    startMutation(async () => {
      const res = await quickInlineUpdateTransactionAction({
        planId: plan.id,
        transactionId: tx.id,
        description: draft.description,
        date: draft.date,
        amount: draft.amount,
        categoryId: draft.categoryId || null,
        status: draft.status,
        isMandatory: draft.isMandatory,
      });
      if (res.message) {
        setFeedback({ variant: res.ok ? "success" : "error", text: res.message });
      }
    });
  }

  const firstNeg = baselineForecast.negativeMonths[0] ?? null;
  const lastNeg =
    baselineForecast.negativeMonths[
      baselineForecast.negativeMonths.length - 1
    ] ?? null;

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title={`Previsão · ${plan.name}`}
        actions={
          tab === "forecast" ? (
            <div className="flex items-center gap-2">
              <CustomSelect
                ariaLabel="Período da previsão"
                size="sm"
                value={horizon}
                onChange={(val) => setHorizon(val as HorizonMode)}
                className="w-36"
                options={[
                  { value: "6m", label: "6 meses" },
                  { value: "12m", label: "12 meses" },
                  { value: "24m", label: "24 meses" },
                  {
                    value: "last_installment",
                    label: lastInstallmentMonth
                      ? `Últ. parcela (${formatYmShortPt(lastInstallmentMonth)})`
                      : "Últ. parcela",
                  },
                  { value: "custom", label: "Personalizado" },
                ]}
              />
              <Button
                type="button"
                variant={hasSimulation ? "primary" : "outline"}
                onClick={() => setShowSimulator(true)}
                className={`min-h-9 shrink-0 rounded-full px-3.5 text-[12px] font-medium ${
                  hasSimulation
                    ? "bg-[var(--fab-bg)] text-[var(--fab-fg)]"
                    : "border-[0.5px] border-[var(--border)]"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {hasSimulation ? "Simulação" : "Simular"}
              </Button>
            </div>
          ) : undefined
        }
      />

      <FloatingToast
        message={feedback?.text ?? null}
        variant={feedback?.variant ?? "success"}
        onDismiss={() => setFeedback(null)}
      />

      {/* ABAS PRINCIPAIS COM INDICADOR DESLIZANTE */}
      <AnimatedTabBar
        layoutId="planning-hub-tabs"
        ariaLabel="Visões de planejamento"
        scrollable
        activeId={tab}
        onSelect={selectTab}
        items={[
          {
            id: "forecast",
            label: "Previsão",
            icon: <TrendingUp className="h-4 w-4 shrink-0" aria-hidden="true" />,
          },
          {
            id: "calendar",
            label: "Calendário",
            icon: <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />,
          },
          {
            id: "table",
            label: "Tabela",
            icon: <Table2 className="h-4 w-4 shrink-0" aria-hidden="true" />,
          },
          {
            id: "goals",
            label: "Metas e Parcelas",
            icon: <Target className="h-4 w-4 shrink-0" aria-hidden="true" />,
          },
        ]}
      />

      <DirectionalSlide slideKey={tab} direction={tabDir}>
      {/* ABA 1: PREVISÃO */}
      {tab === "forecast" && (
        <div className="space-y-4">
          {horizon === "custom" && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[var(--fg-muted)]">
                Até:
              </span>
              <MonthPicker
                ariaLabel="Mês final da previsão"
                size="sm"
                allowClear={false}
                referenceTodayYm={currentMonth}
                value={customEndMonth}
                onChange={(val) => {
                  if (/^\d{4}-\d{2}$/.test(val)) {
                    setCustomEndMonth(val);
                  }
                }}
                className="w-44"
              />
            </div>
          )}

          {/* ALERTA LIMPO DE SALDO NEGATIVO */}
          {firstNeg && lastNeg && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] border-[0.5px] border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 py-3 text-[12px] text-[var(--fg)]"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]"
                  aria-hidden="true"
                />
                <p className="leading-relaxed">
                  {baselineForecast.negativeMonths.length === 1 ? (
                    <>
                      <strong className="font-medium">
                        Negativo em {formatYmShortPt(firstNeg.month)}:
                      </strong>{" "}
                      <span className="font-medium tabular-nums text-[var(--danger)]">
                        {formatMoney(firstNeg.closingBalanceCents)}
                      </span>
                    </>
                  ) : (
                    <>
                      <strong className="font-medium">
                        Negativo de {formatYmShortPt(firstNeg.month)} a{" "}
                        {formatYmShortPt(lastNeg.month)}.
                      </strong>{" "}
                      Primeiro:{" "}
                      <span className="font-medium tabular-nums text-[var(--danger)]">
                        {formatMoney(firstNeg.closingBalanceCents)}
                      </span>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSimulator(true)}
                className="rounded-full border-[0.5px] border-[var(--danger)]/40 bg-[var(--surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--fg)] hover:border-[var(--accent)]"
              >
                Simular ajuste
              </button>
            </div>
          )}

          {/* BANNER COMPACTO SE HOUVER SIMULAÇÃO ATIVA */}
          {simulatedForecast && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] border-[0.5px] border-[var(--accent)]/40 bg-[var(--active-surface)] px-4 py-2.5 text-[12px]">
              <p className="tabular-nums text-[var(--fg)]">
                <strong className="font-medium">Simulação ativa:</strong> impacto{" "}
                <strong className="font-medium text-[var(--accent)]">
                  {formatMoney(
                    simulatedForecast.finalBalanceCents -
                      baselineForecast.finalBalanceCents,
                    { signed: true },
                  )}
                </strong>{" "}
                · meses negativos:{" "}
                <strong className="font-medium">
                  {baselineForecast.negativeMonths.length} →{" "}
                  {simulatedForecast.negativeMonths.length}
                </strong>
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowSimulator(true)}
                  className="font-medium text-[var(--accent)] hover:underline"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSimIncomeDelta("");
                    setSimExpenseCutPct("0");
                    setSimOneTimeAmount("");
                    setSimInstAmount("");
                  }}
                  className="font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
                >
                  Limpar
                </button>
              </div>
            </div>
          )}

          {/* GRÁFICO DE EVOLUÇÃO DO SALDO (RÓTULOS COMPACTOS SEM CORTE) */}
          <section className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-medium text-[var(--fg)] sm:text-[16px]">
                Saldo projetado ({formatYmShortPt(baselineForecast.startMonth)} a{" "}
                {formatYmShortPt(baselineForecast.endMonth)})
              </h2>
              <p className="text-[12px] text-[var(--fg-muted)]">
                Final:{" "}
                <strong
                  className={`font-medium tabular-nums ${
                    baselineForecast.finalBalanceCents < 0
                      ? "text-[var(--danger)]"
                      : "text-[var(--success)]"
                  }`}
                >
                  <MoneyValue cents={baselineForecast.finalBalanceCents} />
                </strong>
              </p>
            </div>

            <div className="h-56 w-full sm:h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData}
                  margin={{ top: 8, right: 26, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fill: "var(--fg-muted)", fontSize: 11 }}
                    tickMargin={8}
                    minTickGap={26}
                    padding={{ left: 6, right: 18 }}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    width={58}
                    tick={{ fill: "var(--fg-muted)", fontSize: 10 }}
                    tickFormatter={(v) =>
                      hideValues ? "•••" : formatAxisBrl(Number(v))
                    }
                  />
                  <Tooltip
                    formatter={(value) => [
                      hideValues
                        ? "R$ ••••"
                        : `R$ ${Number(value ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
                    ]}
                    contentStyle={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                      borderWidth: "0.5px",
                      borderRadius: "16px",
                      fontSize: "12px",
                    }}
                  />
                  <ReferenceLine y={0} stroke="var(--danger)" strokeDasharray="4 4" />
                  <Area
                    type="monotone"
                    dataKey="baseReais"
                    name="Saldo previsto"
                    stroke="var(--accent)"
                    fill="var(--accent)"
                    fillOpacity={0.18}
                    strokeWidth={2}
                    isAnimationActive={!reducedMotion}
                    animationDuration={550}
                    animationEasing="ease-out"
                  />
                  {simulatedForecast && (
                    <Area
                      type="monotone"
                      dataKey="simReais"
                      name="Simulação"
                      stroke="#2563eb"
                      fill="#2563eb"
                      fillOpacity={0.12}
                      strokeWidth={2}
                      strokeDasharray="5 5"
                      isAnimationActive={!reducedMotion}
                      animationDuration={550}
                      animationEasing="ease-out"
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* LISTA COMPACTA MÊS A MÊS (TOCAR ABRE OS DETALHES) */}
          <section className="overflow-hidden rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)]">
            <div className="flex items-center justify-between border-b-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-[12px] font-medium text-[var(--fg-muted)]">
              <span>Mês</span>
              <span>Saldo final (toque para detalhes)</span>
            </div>
            <ul className="divide-y divide-[var(--border)]/60 tabular-nums">
              {baselineForecast.months.map((m, idx) => {
                const isOpen = Boolean(expandedForecastMonths[m.month]);
                const simMonth = simulatedForecast?.months[idx];
                return (
                  <li
                    key={m.month}
                    className={m.isNegative ? "bg-[var(--danger)]/5" : ""}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setExpandedForecastMonths((prev) => ({
                          ...prev,
                          [m.month]: !prev[m.month],
                        }))
                      }
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg)]/60"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] font-medium text-[var(--fg)]">
                          {formatYmShortPt(m.month)}
                        </span>
                        {m.isNegative && (
                          <span className="rounded-full bg-[var(--danger)]/15 px-2 py-0.5 text-[11px] font-medium text-[var(--danger)]">
                            Negativo
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="text-right">
                          <span
                            className={`block text-[14px] font-medium ${
                              m.isNegative
                                ? "text-[var(--danger)]"
                                : "text-[var(--fg)]"
                            }`}
                          >
                            {formatMoney(m.closingBalanceCents)}
                          </span>
                          {simMonth && (
                            <span className="block text-[12px] font-medium text-[var(--accent)]">
                              Sim: {formatMoney(simMonth.closingBalanceCents)}
                            </span>
                          )}
                        </div>
                        <ChevronDown
                          className={`h-4 w-4 text-[var(--fg-muted)] transition-transform ${
                            isOpen ? "rotate-180" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </button>

                    <CollapsibleSection open={isOpen}>
                      <div className="grid grid-cols-2 gap-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)]/50 px-4 py-3 text-[12px] sm:grid-cols-4">
                        <div>
                          <span className="block text-[12px] text-[var(--fg-muted)]">
                            Saldo inicial
                          </span>
                          <span className="font-medium text-[var(--fg)]">
                            {formatMoney(m.openingBalanceCents)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[12px] text-[var(--fg-muted)]">
                            Entradas
                          </span>
                          <span className="font-medium text-[var(--success)]">
                            {formatMoney(m.totalInflowsCents, { prefix: "+" })}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[12px] text-[var(--fg-muted)]">
                            Saídas
                          </span>
                          <span className="font-medium text-[var(--danger)]">
                            {formatMoney(m.totalExpensesCents, { prefix: "-" })}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[12px] text-[var(--fg-muted)]">
                            Guardado
                          </span>
                          <span className="font-medium text-[var(--accent)]">
                            {formatMoney(m.totalSavingsCents)}
                          </span>
                        </div>
                      </div>
                    </CollapsibleSection>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* PAINEL DO SIMULADOR "E SE?" (ABRE AO TOCAR EM "SIMULAR") */}
          <MotionSheet
            open={showSimulator}
            onClose={() => setShowSimulator(false)}
            ariaLabelledBy="sim-modal-title"
            maxWidthClass="max-w-lg"
            panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
          >
            <div className="shrink-0 border-b-[0.5px] border-[var(--border)] px-5 pb-3.5 pt-4 sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles
                    className="h-4 w-4 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <h2
                    id="sim-modal-title"
                    className="text-[16px] font-medium text-[var(--fg)]"
                  >
                    Simulador &ldquo;e se?&rdquo;
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Fechar simulador"
                  onClick={() => setShowSimulator(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] transition-colors hover:text-[var(--fg)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1 text-[12px] text-[var(--fg-muted)]">
                Teste ajustes sem alterar seus dados reais.
              </p>
            </div>

                <div className="panel-scroll-body px-5 py-4 sm:px-6">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      name="simIncomeDelta"
                      label="Renda extra por mês (R$)"
                      inputMode="decimal"
                      placeholder="500,00"
                      value={simIncomeDelta}
                      onChange={(e) => setSimIncomeDelta(e.target.value)}
                    />
                    <Input
                      name="simExpenseCutPct"
                      type="number"
                      min={0}
                      max={90}
                      label="Reduzir saídas em (%)"
                      value={simExpenseCutPct}
                      onChange={(e) => setSimExpenseCutPct(e.target.value)}
                    />
                    <Input
                      name="simOneTimeAmount"
                      label="Gasto pontual (R$)"
                      inputMode="decimal"
                      placeholder="1.500,00"
                      value={simOneTimeAmount}
                      onChange={(e) => setSimOneTimeAmount(e.target.value)}
                    />
                    <MonthPicker
                      name="simOneTimeMonth"
                      label="Mês do gasto pontual"
                      allowClear={false}
                      referenceTodayYm={currentMonth}
                      value={simOneTimeMonth}
                      onChange={setSimOneTimeMonth}
                    />
                    <Input
                      name="simInstAmount"
                      label="Nova parcela mensal (R$)"
                      inputMode="decimal"
                      placeholder="250,00"
                      value={simInstAmount}
                      onChange={(e) => setSimInstAmount(e.target.value)}
                    />
                    <Input
                      name="simInstCount"
                      type="number"
                      min={1}
                      max={420}
                      label="Qtd. de parcelas (até 420)"
                      value={simInstCount}
                      onChange={(e) => setSimInstCount(e.target.value)}
                    />
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-2 border-t-[0.5px] border-[var(--border)] px-5 py-3.5 sm:px-6">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!hasSimulation}
                    onClick={() => {
                      setSimIncomeDelta("");
                      setSimExpenseCutPct("0");
                      setSimOneTimeAmount("");
                      setSimInstAmount("");
                    }}
                    className="w-[32%] rounded-full border-[0.5px] border-[var(--border)] text-[13px] font-medium"
                  >
                    Limpar
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setShowSimulator(false)}
                    className="flex-1 rounded-full bg-[var(--fab-bg)] text-[13px] font-medium text-[var(--fab-fg)]"
                  >
                    Aplicar no gráfico
                  </Button>
                </div>
          </MotionSheet>
        </div>
      )}

      {/* ABA 2: CALENDÁRIO */}
      {tab === "calendar" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-4">
            <Button
              type="button"
              variant="outline"
              aria-label="Mês anterior"
              onClick={() => {
                setViewMonthDir(-1);
                setViewMonth(addYearMonths(viewMonth, -1));
              }}
              className="h-9 w-9 rounded-full border-[0.5px] border-[var(--border)] p-0"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <h2 className="text-[16px] font-medium tabular-nums text-[var(--fg)]">
              {formatYmShortPt(viewMonth)}
            </h2>
            <Button
              type="button"
              variant="outline"
              aria-label="Próximo mês"
              onClick={() => {
                setViewMonthDir(1);
                setViewMonth(addYearMonths(viewMonth, 1));
              }}
              className="h-9 w-9 rounded-full border-[0.5px] border-[var(--border)] p-0"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <DirectionalSlide
            slideKey={`cal-${viewMonth}`}
            direction={viewMonthDir}
            distance={18}
            className="space-y-4"
          >
          <div className="grid grid-cols-7 gap-1.5 rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-3 text-center text-[12px]">
            {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
              <div
                key={d}
                className="py-1 font-medium text-[var(--fg-muted)]"
              >
                {d}
              </div>
            ))}
            {calendarCells.map((iso, idx) => {
              if (!iso) {
                return <div key={`empty-${idx}`} className="min-h-14" />;
              }
              const items = txByDay.get(iso) ?? [];
              const dayOut = items
                .filter(
                  (t) =>
                    t.type !== "income" &&
                    !t.is_clt_payroll_loan &&
                    !isNeutralForBudgetTotals(t),
                )
                .reduce((a, b) => a + b.amount_cents, 0);
              const dayIn = items
                .filter((t) => t.type === "income" && !isNeutralForBudgetTotals(t))
                .reduce((a, b) => a + b.amount_cents, 0);
              const isSelected = selectedDay === iso;

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelectedDay(iso)}
                  className={`flex min-h-16 flex-col items-start justify-between rounded-[14px] border-[0.5px] p-1.5 text-left transition-colors ${
                    isSelected
                      ? "border-[var(--accent)] bg-[var(--active-surface)]"
                      : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]/50"
                  }`}
                >
                  <span className="text-[12px] font-medium tabular-nums text-[var(--fg)]">
                    {Number(iso.slice(8, 10))}
                  </span>
                  <div className="w-full space-y-0.5 text-[10px] tabular-nums">
                    {dayIn > 0 && (
                      <p className="truncate font-medium text-[var(--success)]">
                        {formatMoney(dayIn, { prefix: "+" })}
                      </p>
                    )}
                    {dayOut > 0 && (
                      <p className="truncate font-medium text-[var(--danger)]">
                        {formatMoney(dayOut, { prefix: "-" })}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <section className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-4">
            <h3 className="text-[15px] font-medium text-[var(--fg)]">
              Lançamentos em {formatIsoDateBr(selectedDay)}
            </h3>
            {(txByDay.get(selectedDay) ?? []).length === 0 ? (
              <p className="mt-2 text-[12px] text-[var(--fg-muted)]">
                Nenhum lançamento neste dia.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-[var(--border)]/60 text-[14px]">
                {(txByDay.get(selectedDay) ?? []).map((tx) => (
                  <li
                    key={tx.id}
                    className="flex items-center justify-between py-2.5"
                  >
                    <span className="font-medium text-[var(--fg)]">
                      {tx.description}
                      {tx.installment_total
                        ? ` (${tx.installment_number}/${tx.installment_total})`
                        : ""}
                    </span>
                    <span
                      className={`font-medium tabular-nums ${
                        tx.type === "income"
                          ? "text-[var(--success)]"
                          : "text-[var(--danger)]"
                      }`}
                    >
                      {formatMoney(tx.amount_cents, {
                        prefix: tx.type === "income" ? "+" : "-",
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          </DirectionalSlide>
        </div>
      )}

      {/* ABA 3: TABELA EDITÁVEL */}
      {tab === "table" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-4">
            <h2 className="text-[15px] font-medium text-[var(--fg)]">
              Edição rápida em planilha ({formatYmShortPt(viewMonth)})
            </h2>
            <MonthPicker
              ariaLabel="Mês da tabela editável"
              size="sm"
              allowClear={false}
              align="right"
              referenceTodayYm={currentMonth}
              value={viewMonth}
              onChange={(val) => {
                if (/^\d{4}-\d{2}$/.test(val)) {
                  setViewMonthDir(val > viewMonth ? 1 : val < viewMonth ? -1 : 0);
                  setViewMonth(val);
                }
              }}
              className="w-48"
            />
          </div>

          <DirectionalSlide
            slideKey={`tbl-${viewMonth}`}
            direction={viewMonthDir}
            distance={18}
          >

          {monthTransactions.length === 0 ? (
            <p className="rounded-[24px] border-[0.5px] border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center text-[14px] text-[var(--fg-muted)]">
              Nenhum lançamento em {formatYmShortPt(viewMonth)} para editar na
              tabela.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full min-w-[780px] text-left text-[12px]">
                <thead className="border-b-[0.5px] border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Data</th>
                    <th className="px-3 py-2.5 font-medium">Descrição</th>
                    <th className="px-3 py-2.5 font-medium">Categoria</th>
                    <th className="px-3 py-2.5 font-medium">Valor (R$)</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Obrig.</th>
                    <th className="px-3 py-2.5 font-medium">Salvar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]/60">
                  {monthTransactions.map((tx) => {
                    const draft = getRowDraft(tx);
                    return (
                      <tr key={tx.id}>
                        <td className="px-2 py-2">
                          <input
                            type="date"
                            aria-label="Data da linha"
                            value={draft.date}
                            onChange={(e) =>
                              updateRowDraft(tx, { date: e.target.value })
                            }
                            className="rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px] text-[var(--fg)]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            aria-label="Descrição da linha"
                            value={draft.description}
                            onChange={(e) =>
                              updateRowDraft(tx, {
                                description: e.target.value,
                              })
                            }
                            className="w-full rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px] text-[var(--fg)]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            aria-label="Categoria da linha"
                            value={draft.categoryId}
                            onChange={(e) =>
                              updateRowDraft(tx, { categoryId: e.target.value })
                            }
                            className="rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px] text-[var(--fg)]"
                          >
                            <option value="">Sem categoria</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            aria-label="Valor da linha"
                            value={draft.amount}
                            onChange={(e) =>
                              updateRowDraft(tx, { amount: e.target.value })
                            }
                            className="w-28 rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--fg)]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            aria-label="Status da linha"
                            value={draft.status}
                            onChange={(e) =>
                              updateRowDraft(tx, {
                                status: e.target.value as "paid" | "pending",
                              })
                            }
                            className="rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px] text-[var(--fg)]"
                          >
                            <option value="pending">Pendente</option>
                            <option value="paid">Pago</option>
                          </select>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            aria-label="Obrigatório"
                            checked={draft.isMandatory}
                            onChange={(e) =>
                              updateRowDraft(tx, {
                                isMandatory: e.target.checked,
                              })
                            }
                            className="h-4 w-4 accent-[var(--accent)]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={isMutating}
                            onClick={() => handleSaveInlineRow(tx)}
                            className="min-h-8 rounded-full px-3 py-1 text-[12px] font-medium"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Salvar
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          </DirectionalSlide>
        </div>
      )}

      {/* ABA 4: METAS E PARCELAMENTOS (ATÉ 420x) */}
      {tab === "goals" && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* NOVO PARCELAMENTO ATÉ 420x */}
          <section className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="text-[16px] font-medium text-[var(--fg)]">
                Novo parcelamento (2 até 420 parcelas)
              </h2>
            </div>
            <p className="mt-1 text-[12px] text-[var(--fg-muted)]">
              Suporta compras no cartão, carnês e financiamentos longos (até 35
              anos) com divisão exata em centavos.
            </p>

            <form action={installmentAction} className="mt-4 space-y-3">
              <input type="hidden" name="planId" value={plan.id} />
              <input type="hidden" name="type" value="expense" />

              <Input
                name="description"
                label="Descrição"
                placeholder="Ex.: Notebook, Financiamento imóvel"
                required
              />

              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  name="amount"
                  label="Valor (R$)"
                  placeholder="2.400,00"
                  required
                />
                <CustomSelect
                  id="inst-mode"
                  name="amountMode"
                  label="Valor informado é"
                  defaultValue="total"
                  options={[
                    { value: "total", label: "Total da compra" },
                    { value: "per_installment", label: "Valor por parcela" },
                  ]}
                />
                <Input
                  name="installmentsCount"
                  type="number"
                  min={2}
                  max={420}
                  defaultValue={12}
                  label="Parcelas (2–420)"
                  required
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <DatePicker
                  name="startDate"
                  defaultValue={todayIso}
                  label="Data da 1ª parcela"
                  required
                />
                <CustomSelect
                  id="inst-cat"
                  name="categoryId"
                  label="Categoria"
                  defaultValue=""
                  align="right"
                  options={[
                    { value: "", label: "Sem categoria" },
                    ...categories.map((c) => ({
                      value: c.id,
                      label: c.name,
                      dotColor: c.color,
                    })),
                  ]}
                />
              </div>

              {creditCards.length > 0 && (
                <CustomSelect
                  id="inst-card"
                  name="creditCardId"
                  label="Cartão de crédito (opcional)"
                  defaultValue=""
                  options={[
                    { value: "", label: "Sem cartão" },
                    ...creditCards.map((c) => ({
                      value: c.id,
                      label: c.name,
                      dotColor: c.color,
                    })),
                  ]}
                />
              )}

              <div className="flex flex-wrap gap-4 text-[12px]">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    name="firstInstallmentPaid"
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  1ª parcela já paga
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    name="isMandatory"
                    defaultChecked
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  Marcar como obrigatório
                </label>
              </div>

              <Button
                type="submit"
                fullWidth
                loading={isSavingInstallment}
                className="rounded-full bg-[var(--fab-bg)] font-medium text-[var(--fab-fg)]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Gerar parcelas
              </Button>
            </form>
          </section>

          {/* METAS FINANCEIRAS */}
          <section className="space-y-4 rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="text-[16px] font-medium text-[var(--fg)]">
                Metas financeiras ({goals.length})
              </h2>
            </div>

            <form action={goalAction} className="space-y-3">
              <input type="hidden" name="planId" value={plan.id} />
              <Input
                name="name"
                label="Nome da meta"
                placeholder="Ex.: Reserva de emergência, Viagem"
                required
              />
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  name="targetAmount"
                  label="Meta (R$)"
                  placeholder="10.000,00"
                  required
                />
                <Input
                  name="currentAmount"
                  label="Já guardado (R$)"
                  placeholder="1.500,00"
                />
                <Input
                  name="monthlyContribution"
                  label="Aporte/mês (R$)"
                  placeholder="500,00"
                />
              </div>
              <DatePicker
                name="targetDate"
                label="Data alvo (opcional)"
                placeholder="Selecionar data alvo..."
              />
              <Button
                type="submit"
                fullWidth
                loading={isSavingGoal}
                className="rounded-full bg-[var(--fab-bg)] font-medium text-[var(--fab-fg)]"
              >
                Criar meta
              </Button>
            </form>

            {goals.length > 0 && (
              <ul className="space-y-3 border-t-[0.5px] border-[var(--border)] pt-4">
                {goals.map((goal, goalIdx) => {
                  const prog = calculateGoalProgress({
                    targetCents: goal.target_cents,
                    currentCents: goal.current_cents,
                    monthlyContributionCents: goal.monthly_contribution_cents,
                    targetDate: goal.target_date,
                    referenceMonth: currentMonth,
                  });

                  return (
                    <li key={goal.id}>
                      <StaggerCard
                        index={goalIdx}
                        onceKey={`plan-goal:${goal.id}`}
                        className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-[15px] font-medium text-[var(--fg)]">
                              {goal.name}
                            </h3>
                            <p className="text-[12px] tabular-nums text-[var(--fg-muted)]">
                              {formatMoney(goal.current_cents)} de{" "}
                              {formatMoney(goal.target_cents)} (
                              {prog.progressPct}%)
                            </p>
                            {prog.estimatedCompletionMonth && (
                              <p className="text-[12px] text-[var(--accent)]">
                                Previsão de conclusão:{" "}
                                {formatYmShortPt(prog.estimatedCompletionMonth)}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={isMutating}
                            aria-label={`Excluir meta ${goal.name}`}
                            onClick={() =>
                              startMutation(async () => {
                                const res = await deleteGoalAction(
                                  plan.id,
                                  goal.id,
                                );
                                if (res.message) {
                                  setFeedback({
                                    variant: res.ok ? "success" : "error",
                                    text: res.message,
                                  });
                                }
                              })
                            }
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="mt-2">
                          <AnimatedProgressBar
                            percent={prog.progressPct}
                            ariaLabel={`Progresso da meta ${goal.name}`}
                          />
                        </div>

                        <div className="mt-3 flex items-center gap-2">
                          <input
                            type="text"
                            aria-label={`Valor do aporte para ${goal.name}`}
                            placeholder="Aporte (ex.: 200,00)"
                            value={contribInputs[goal.id] ?? ""}
                            onChange={(e) =>
                              setContribInputs((prev) => ({
                                ...prev,
                                [goal.id]: e.target.value,
                              }))
                            }
                            className="h-[46px] flex-1 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] text-[var(--fg)]"
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={isMutating || !contribInputs[goal.id]}
                            onClick={() =>
                              startMutation(async () => {
                                const res = await addGoalContributionAction(
                                  plan.id,
                                  goal.id,
                                  contribInputs[goal.id] ?? "",
                                );
                                if (res.ok) {
                                  setContribInputs((p) => ({
                                    ...p,
                                    [goal.id]: "",
                                  }));
                                }
                                if (res.message) {
                                  setFeedback({
                                    variant: res.ok ? "success" : "error",
                                    text: res.message,
                                  });
                                }
                              })
                            }
                            className="h-[46px] rounded-full px-4 text-[12px] font-medium"
                          >
                            + Aporte
                          </Button>
                        </div>
                      </StaggerCard>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
      </DirectionalSlide>
    </div>
  );
}
