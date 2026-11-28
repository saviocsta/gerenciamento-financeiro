"use client";

import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Plus,
  Sparkles,
  Table2,
  Target,
  Trash2,
  TrendingUp,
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
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  dayOfWeekUtc,
  daysInMonth,
  formatPartsToIso,
  type HolidayEntry,
} from "@/lib/finance/business-days";
import { formatIsoDateBr } from "@/lib/finance/dates";
import {
  addYearMonths,
  calculateGoalProgress,
  calculateMonthlyForecast,
  findLastInstallmentMonth,
  type ScenarioAdjustments,
} from "@/lib/finance/forecast";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/finance/money";
import type {
  CategoryRow,
  CreditCardRow,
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
  creditCards: CreditCardRow[];
  transactions: TransactionRow[];
  goals: GoalRow[];
}

type HorizonMode = "6m" | "12m" | "24m" | "last_installment" | "custom";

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
  creditCards,
  transactions,
  goals,
}: PlanningHubProps) {
  const currentMonth = todayIso.slice(0, 7);
  const [tab, setTab] = useState<"forecast" | "calendar" | "table" | "goals">(
    "forecast",
  );
  const [horizon, setHorizon] = useState<HorizonMode>("12m");
  const [customEndMonth, setCustomEndMonth] = useState(
    addYearMonths(currentMonth, 12),
  );

  // Simulador "e se?"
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
    () =>
      schedules.map((s) => ({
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

  const txInputs = useMemo(
    () =>
      transactions.map((t) => ({
        id: t.id,
        type: t.type,
        amountCents: t.amount_cents,
        date: t.date,
        status: t.status,
        installmentTotal: t.installment_total,
      })),
    [transactions],
  );

  const baselineForecast = useMemo(
    () =>
      calculateMonthlyForecast({
        initialBalanceCents: plan.initial_balance_cents,
        initialBalanceDate: plan.initial_balance_date,
        startMonth: currentMonth,
        endMonth: resolvedEndMonth,
        schedules: scheduleInputs,
        manualEvents: eventInputs,
        transactions: txInputs,
        customHolidays: holidayInputs,
      }),
    [
      plan,
      currentMonth,
      resolvedEndMonth,
      scheduleInputs,
      eventInputs,
      txInputs,
      holidayInputs,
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
      initialBalanceCents: plan.initial_balance_cents,
      initialBalanceDate: plan.initial_balance_date,
      startMonth: currentMonth,
      endMonth: resolvedEndMonth,
      schedules: scheduleInputs,
      manualEvents: eventInputs,
      transactions: txInputs,
      customHolidays: holidayInputs,
      scenario: scenarioAdjustments,
    });
  }, [
    hasSimulation,
    plan,
    currentMonth,
    resolvedEndMonth,
    scheduleInputs,
    eventInputs,
    txInputs,
    holidayInputs,
    scenarioAdjustments,
  ]);

  const chartData = useMemo(() => {
    return baselineForecast.months.map((point, idx) => ({
      month: point.month,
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

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
          Previsão, metas e visões
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--fg)]">
          Planejar · {plan.name}
        </h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Rolagem automática de saldo mês a mês, previsão até a última parcela,
          simulador &ldquo;e se?&rdquo;, calendário, tabela editável e metas.
        </p>
      </div>

      {feedback && <Alert variant={feedback.variant}>{feedback.text}</Alert>}

      {/* ABAS PRINCIPAIS */}
      <div
        role="tablist"
        aria-label="Visões de planejamento"
        className="flex flex-wrap gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1"
      >
        {(
          [
            { id: "forecast", label: 'Previsão e "e se?"', icon: TrendingUp },
            { id: "calendar", label: "Calendário", icon: Calendar },
            { id: "table", label: "Tabela editável", icon: Table2 },
            { id: "goals", label: "Metas e Parcelas", icon: Target },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                tab === item.id
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* ABA 1: PREVISÃO + SIMULADOR "E SE?" */}
      {tab === "forecast" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <span className="text-xs font-semibold text-[var(--fg-muted)]">
              Prever até:
            </span>
            {(
              [
                { id: "6m", label: "6 meses" },
                { id: "12m", label: "12 meses" },
                { id: "24m", label: "24 meses" },
                {
                  id: "last_installment",
                  label: lastInstallmentMonth
                    ? `Última parcela (${lastInstallmentMonth})`
                    : "Última parcela",
                },
                { id: "custom", label: "Data escolhida" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setHorizon(opt.id)}
                className={`min-h-9 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  horizon === opt.id
                    ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "border border-[var(--border)] bg-[var(--bg)] text-[var(--fg)]"
                }`}
              >
                {opt.label}
              </button>
            ))}

            {horizon === "custom" && (
              <input
                type="month"
                aria-label="Mês final da previsão"
                value={customEndMonth}
                onChange={(e) => {
                  if (/^\d{4}-\d{2}$/.test(e.target.value)) {
                    setCustomEndMonth(e.target.value);
                  }
                }}
                className="min-h-9 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--fg)]"
              />
            )}
          </div>

          {/* ALERTA DE SALDO NEGATIVO */}
          {baselineForecast.negativeMonths.length > 0 && (
            <Alert
              variant="error"
              title={`Alerta de saldo negativo em ${baselineForecast.negativeMonths.length} mês(es)`}
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                Primeiro mês no vermelho:{" "}
                <strong>{baselineForecast.negativeMonths[0]?.month}</strong> (
                {formatCentsToBrl(
                  baselineForecast.negativeMonths[0]?.closingBalanceCents ?? 0,
                )}
                ). Use o simulador &ldquo;e se?&rdquo; abaixo para testar ajustes.
              </span>
            </Alert>
          )}

          {/* GRÁFICO DE EVOLUÇÃO DO SALDO (RECHARTS) */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--fg)]">
                  Evolução do saldo projetado ({baselineForecast.startMonth} →{" "}
                  {baselineForecast.endMonth})
                </h2>
                <p className="text-xs text-[var(--fg-muted)]">
                  Saldo final previsto:{" "}
                  <strong
                    className={`tabular-nums ${
                      baselineForecast.finalBalanceCents < 0
                        ? "text-[var(--danger)]"
                        : "text-[var(--success)]"
                    }`}
                  >
                    {formatCentsToBrl(baselineForecast.finalBalanceCents)}
                  </strong>
                  {simulatedForecast && (
                    <>
                      {" "}
                      · Com simulação:{" "}
                      <strong className="tabular-nums text-[var(--accent)]">
                        {formatCentsToBrl(simulatedForecast.finalBalanceCents)}
                      </strong>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: "var(--fg-muted)", fontSize: 11 }}
                  />
                  <YAxis
                    tick={{ fill: "var(--fg-muted)", fontSize: 11 }}
                    tickFormatter={(v) => `R$ ${v}`}
                  />
                  <Tooltip
                    formatter={(value) => [
                      `R$ ${Number(value ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
                    ]}
                    contentStyle={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                      borderRadius: "12px",
                    }}
                  />
                  <ReferenceLine y={0} stroke="#dc2626" strokeDasharray="4 4" />
                  <Area
                    type="monotone"
                    dataKey="baseReais"
                    name="Saldo atual previsto"
                    stroke="#0f766e"
                    fill="#0f766e"
                    fillOpacity={0.18}
                    strokeWidth={2}
                  />
                  {simulatedForecast && (
                    <Area
                      type="monotone"
                      dataKey="simReais"
                      name='Simulação "e se?"'
                      stroke="#2563eb"
                      fill="#2563eb"
                      fillOpacity={0.12}
                      strokeWidth={2}
                      strokeDasharray="5 5"
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* SIMULADOR "E SE?" */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--fg)]">
                Simulador &ldquo;e se?&rdquo; (sem alterar seus dados reais)
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">
              Teste o impacto de uma renda extra, corte de gastos ou nova compra
              parcelada na sua previsão.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                name="simIncomeDelta"
                label="Renda extra por mês (R$)"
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
                placeholder="1.500,00"
                value={simOneTimeAmount}
                onChange={(e) => setSimOneTimeAmount(e.target.value)}
              />
              <Input
                name="simOneTimeMonth"
                type="month"
                label="Mês do gasto pontual"
                value={simOneTimeMonth}
                onChange={(e) => setSimOneTimeMonth(e.target.value)}
              />
              <Input
                name="simInstAmount"
                label="Nova parcela mensal (R$)"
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

            {simulatedForecast && (
              <div className="mt-4 grid gap-3 rounded-xl bg-[var(--bg)] p-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Impacto no saldo final
                  </p>
                  <p className="mt-0.5 text-lg font-extrabold tabular-nums text-[var(--accent)]">
                    {simulatedForecast.finalBalanceCents -
                      baselineForecast.finalBalanceCents >=
                    0
                      ? "+"
                      : ""}
                    {formatCentsToBrl(
                      simulatedForecast.finalBalanceCents -
                        baselineForecast.finalBalanceCents,
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Meses negativos (antes → depois)
                  </p>
                  <p className="mt-0.5 text-lg font-extrabold tabular-nums text-[var(--fg)]">
                    {baselineForecast.negativeMonths.length} →{" "}
                    {simulatedForecast.negativeMonths.length}
                  </p>
                </div>
                <div className="flex items-center justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setSimIncomeDelta("");
                      setSimExpenseCutPct("0");
                      setSimOneTimeAmount("");
                      setSimInstAmount("");
                    }}
                  >
                    Limpar simulação
                  </Button>
                </div>
              </div>
            )}
          </section>

          {/* TABELA DE ROLAGEM MÊS A MÊS */}
          <section className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Mês</th>
                  <th className="px-4 py-3 font-semibold">Saldo inicial</th>
                  <th className="px-4 py-3 font-semibold">Entradas</th>
                  <th className="px-4 py-3 font-semibold">Saídas</th>
                  <th className="px-4 py-3 font-semibold">Guardado</th>
                  <th className="px-4 py-3 font-semibold">Saldo final (rola)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] tabular-nums">
                {baselineForecast.months.map((m) => (
                  <tr
                    key={m.month}
                    className={
                      m.isNegative ? "bg-red-500/5" : "hover:bg-[var(--bg)]/50"
                    }
                  >
                    <td className="px-4 py-2.5 font-bold text-[var(--fg)]">
                      {m.month}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--fg-muted)]">
                      {formatCentsToBrl(m.openingBalanceCents)}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--success)]">
                      +{formatCentsToBrl(m.totalInflowsCents)}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--danger)]">
                      -{formatCentsToBrl(m.totalExpensesCents)}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--accent)]">
                      {formatCentsToBrl(m.totalSavingsCents)}
                    </td>
                    <td
                      className={`px-4 py-2.5 font-extrabold ${
                        m.isNegative
                          ? "text-[var(--danger)]"
                          : "text-[var(--fg)]"
                      }`}
                    >
                      {formatCentsToBrl(m.closingBalanceCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* ABA 2: CALENDÁRIO */}
      {tab === "calendar" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <Button
              type="button"
              variant="outline"
              aria-label="Mês anterior"
              onClick={() => setViewMonth(addYearMonths(viewMonth, -1))}
              className="min-h-9 px-3"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <h2 className="text-base font-bold tabular-nums text-[var(--fg)]">
              {viewMonth}
            </h2>
            <Button
              type="button"
              variant="outline"
              aria-label="Próximo mês"
              onClick={() => setViewMonth(addYearMonths(viewMonth, 1))}
              className="min-h-9 px-3"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 text-center text-xs">
            {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
              <div
                key={d}
                className="py-1 font-semibold text-[var(--fg-muted)]"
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
                .filter((t) => t.type !== "income")
                .reduce((a, b) => a + b.amount_cents, 0);
              const dayIn = items
                .filter((t) => t.type === "income")
                .reduce((a, b) => a + b.amount_cents, 0);
              const isSelected = selectedDay === iso;

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelectedDay(iso)}
                  className={`flex min-h-16 flex-col items-start justify-between rounded-xl border p-1.5 text-left transition-colors ${
                    isSelected
                      ? "border-[var(--accent)] bg-[var(--accent)]/10"
                      : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]/50"
                  }`}
                >
                  <span className="text-[11px] font-bold tabular-nums text-[var(--fg)]">
                    {Number(iso.slice(8, 10))}
                  </span>
                  <div className="w-full space-y-0.5 text-[10px] tabular-nums">
                    {dayIn > 0 && (
                      <p className="truncate font-semibold text-[var(--success)]">
                        +{formatCentsToBrl(dayIn)}
                      </p>
                    )}
                    {dayOut > 0 && (
                      <p className="truncate font-semibold text-[var(--danger)]">
                        -{formatCentsToBrl(dayOut)}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <h3 className="text-sm font-bold text-[var(--fg)]">
              Lançamentos em {formatIsoDateBr(selectedDay)}
            </h3>
            {(txByDay.get(selectedDay) ?? []).length === 0 ? (
              <p className="mt-2 text-xs text-[var(--fg-muted)]">
                Nenhum lançamento neste dia.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-[var(--border)] text-xs">
                {(txByDay.get(selectedDay) ?? []).map((tx) => (
                  <li
                    key={tx.id}
                    className="flex items-center justify-between py-2"
                  >
                    <span className="font-semibold text-[var(--fg)]">
                      {tx.description}
                      {tx.installment_total
                        ? ` (${tx.installment_number}/${tx.installment_total})`
                        : ""}
                    </span>
                    <span
                      className={`font-bold tabular-nums ${
                        tx.type === "income"
                          ? "text-[var(--success)]"
                          : "text-[var(--danger)]"
                      }`}
                    >
                      {tx.type === "income" ? "+" : "-"}
                      {formatCentsToBrl(tx.amount_cents)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ABA 3: TABELA EDITÁVEL */}
      {tab === "table" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <h2 className="text-sm font-bold text-[var(--fg)]">
              Edição rápida em planilha ({viewMonth})
            </h2>
            <input
              type="month"
              aria-label="Mês da tabela editável"
              value={viewMonth}
              onChange={(e) => {
                if (/^\d{4}-\d{2}$/.test(e.target.value)) {
                  setViewMonth(e.target.value);
                }
              }}
              className="min-h-9 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--fg)]"
            />
          </div>

          {monthTransactions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--fg-muted)]">
              Nenhum lançamento em {viewMonth} para editar na tabela.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]">
                  <tr>
                    <th className="px-3 py-2.5">Data</th>
                    <th className="px-3 py-2.5">Descrição</th>
                    <th className="px-3 py-2.5">Categoria</th>
                    <th className="px-3 py-2.5">Valor (R$)</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Obrig.</th>
                    <th className="px-3 py-2.5">Salvar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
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
                            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)]"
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
                            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            aria-label="Categoria da linha"
                            value={draft.categoryId}
                            onChange={(e) =>
                              updateRowDraft(tx, { categoryId: e.target.value })
                            }
                            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)]"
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
                            className="w-28 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs font-mono text-[var(--fg)]"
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
                            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)]"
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
                            className="min-h-8 px-2.5 py-1 text-xs"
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
        </div>
      )}

      {/* ABA 4: METAS E PARCELAMENTOS (ATÉ 420x) */}
      {tab === "goals" && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* NOVO PARCELAMENTO ATÉ 420x */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--fg)]">
                Novo parcelamento (2 até 420 parcelas)
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">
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
                <div className="space-y-1.5">
                  <label
                    htmlFor="inst-mode"
                    className="block text-sm font-medium text-[var(--fg)]"
                  >
                    Valor informado é
                  </label>
                  <select
                    id="inst-mode"
                    name="amountMode"
                    defaultValue="total"
                    className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  >
                    <option value="total">Total da compra</option>
                    <option value="per_installment">Valor por parcela</option>
                  </select>
                </div>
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
                <Input
                  name="startDate"
                  type="date"
                  defaultValue={todayIso}
                  label="Data da 1ª parcela"
                  required
                />
                <div className="space-y-1.5">
                  <label
                    htmlFor="inst-cat"
                    className="block text-sm font-medium text-[var(--fg)]"
                  >
                    Categoria
                  </label>
                  <select
                    id="inst-cat"
                    name="categoryId"
                    className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  >
                    <option value="">Sem categoria</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {creditCards.length > 0 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="inst-card"
                    className="block text-sm font-medium text-[var(--fg)]"
                  >
                    Cartão de crédito (opcional)
                  </label>
                  <select
                    id="inst-card"
                    name="creditCardId"
                    className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  >
                    <option value="">Sem cartão</option>
                    {creditCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap gap-4 text-xs">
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

              <Button type="submit" fullWidth loading={isSavingInstallment}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Gerar parcelas
              </Button>
            </form>
          </section>

          {/* METAS FINANCEIRAS */}
          <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--fg)]">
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
              <Input name="targetDate" type="date" label="Data alvo (opcional)" />
              <Button type="submit" fullWidth loading={isSavingGoal}>
                Criar meta
              </Button>
            </form>

            {goals.length > 0 && (
              <ul className="space-y-3 border-t border-[var(--border)] pt-4">
                {goals.map((goal) => {
                  const prog = calculateGoalProgress({
                    targetCents: goal.target_cents,
                    currentCents: goal.current_cents,
                    monthlyContributionCents: goal.monthly_contribution_cents,
                    targetDate: goal.target_date,
                    referenceMonth: currentMonth,
                  });

                  return (
                    <li
                      key={goal.id}
                      className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-[var(--fg)]">
                            {goal.name}
                          </h3>
                          <p className="text-xs tabular-nums text-[var(--fg-muted)]">
                            {formatCentsToBrl(goal.current_cents)} de{" "}
                            {formatCentsToBrl(goal.target_cents)} (
                            {prog.progressPct}%)
                          </p>
                          {prog.estimatedCompletionMonth && (
                            <p className="text-[11px] text-[var(--accent)]">
                              Previsão de conclusão:{" "}
                              {prog.estimatedCompletionMonth}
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
                          className="text-[var(--danger)] hover:opacity-80"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent)]"
                          style={{ width: `${prog.progressPct}%` }}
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
                          className="min-h-8 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--fg)]"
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
                          className="min-h-8 px-3 py-1 text-xs"
                        >
                          + Aporte
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
