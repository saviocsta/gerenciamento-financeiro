"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  CreditCard,
  Pencil,
  PiggyBank,
  Plus,
  Redo2,
  Repeat,
  RotateCcw,
  Scale,
  Search,
  Star,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  addYearMonths,
  calculateMonthlyForecast,
  parseYearMonth,
} from "@/lib/finance/forecast";
import { buildEffectivePayEvents } from "@/lib/finance/pay-cycles";
import type { ActionResult } from "@/app/actions/auth";
import {
  bulkUpdateTransactionsAction,
  emptyTrashAction,
  permanentDeleteTransactionAction,
  redoLastTransactionAction,
  restoreTransactionAction,
  saveTransactionAction,
  softDeleteTransactionAction,
  toggleTransactionMandatoryAction,
  toggleTransactionStatusAction,
  undoLastTransactionAction,
} from "@/app/actions/transactions";
import {
  softDeleteSeriesTransactionsAction,
  updateSeriesTransactionsAction,
} from "@/app/actions/planning";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { formatCentsToBrl, sumCents } from "@/lib/finance/money";
import type {
  CategoryRow,
  CreditCardRow,
  HolidayRow,
  PayEventRow,
  PayScheduleRow,
  TransactionRow,
} from "@/lib/supabase/types";

interface TransactionsManagerProps {
  planId: string;
  initialBalanceCents?: number;
  initialBalanceDate?: string;
  todayIso: string;
  categories: CategoryRow[];
  creditCards: CreditCardRow[];
  transactions: TransactionRow[];
  trashedTransactions: TransactionRow[];
  paySchedules?: PayScheduleRow[];
  payEvents?: PayEventRow[];
  holidays?: HolidayRow[];
  canUndo: boolean;
  canRedo: boolean;
}

function centsToInput(cents: number): string {
  const reais = Math.floor(cents / 100);
  const centavos = String(cents % 100).padStart(2, "0");
  return `${reais.toLocaleString("pt-BR")},${centavos}`;
}

const MONTH_NAMES_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

function formatYearMonthLongPt(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return "Todos os meses";
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const name = MONTH_NAMES_PT[monthIdx] ?? m[2];
  return `${name} de ${year}`;
}

export function TransactionsManager({
  planId,
  initialBalanceCents = 0,
  initialBalanceDate,
  todayIso,
  categories,
  creditCards,
  transactions,
  trashedTransactions,
  paySchedules = [],
  payEvents = [],
  holidays = [],
  canUndo,
  canRedo,
}: TransactionsManagerProps) {
  const [view, setView] = useState<"active" | "trash">("active");
  const [monthFilter, setMonthFilter] = useState<string>(todayIso.slice(0, 7));
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionRow["type"]>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "paid" | "pending">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [mandatoryOnly, setMandatoryOnly] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCategoryId, setBulkCategoryId] = useState("");

  const [showModal, setShowModal] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRow | null>(null);
  const [editSeriesScope, setEditSeriesScope] = useState<
    "single" | "this_and_following" | "all"
  >("single");
  const [deletingSeriesTx, setDeletingSeriesTx] =
    useState<TransactionRow | null>(null);
  const [txType, setTxType] = useState<TransactionRow["type"]>("expense");
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceOccurrencesInput, setRecurrenceOccurrencesInput] = useState("12");
  const [isCltPayrollLoan, setIsCltPayrollLoan] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [autoIncomeOpen, setAutoIncomeOpen] = useState(false);
  const [includePreviousBalance, setIncludePreviousBalance] = useState(false);

  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);
  const [isMutating, startMutation] = useTransition();
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [, saveAction, isSaving] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    let res: ActionResult;
    if (editingTx && editingTx.recurrence_id && editSeriesScope !== "single") {
      res = await updateSeriesTransactionsAction({
        planId,
        transactionId: editingTx.id,
        scope: editSeriesScope,
        description: String(fd.get("description") ?? ""),
        amount: String(fd.get("amount") ?? ""),
        status: (String(fd.get("status") ?? "pending") as "paid" | "pending"),
        isMandatory: fd.get("isMandatory") === "on",
        categoryId: String(fd.get("categoryId") ?? "").trim() || null,
        notes: String(fd.get("notes") ?? ""),
      });
    } else {
      res = await saveTransactionAction(prev, fd);
    }
    if (res.ok) {
      setShowModal(false);
      setEditingTx(null);
      setEditSeriesScope("single");
      setIsRecurring(false);
    }
    if (res.message) {
      setFeedback({ variant: res.ok ? "success" : "error", text: res.message });
    }
    return res;
  }, null);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );
  const cardMap = useMemo(
    () => new Map(creditCards.map((c) => [c.id, c])),
    [creditCards],
  );

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("pt-BR");
    return transactions.filter((tx) => {
      if (monthFilter && tx.date.slice(0, 7) !== monthFilter) return false;
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (statusFilter !== "all" && tx.status !== statusFilter) return false;
      if (categoryFilter !== "all" && tx.category_id !== categoryFilter) {
        return false;
      }
      if (mandatoryOnly && !tx.is_mandatory) return false;
      if (q) {
        const hay = `${tx.description} ${tx.notes}`.toLocaleLowerCase("pt-BR");
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    transactions,
    monthFilter,
    typeFilter,
    statusFilter,
    categoryFilter,
    mandatoryOnly,
    searchQuery,
  ]);

  // Entradas automáticas vindas de "Salário e Renda" (salário líquido, 13º, férias, saque-aniversário, renda extra)
  const automaticIncomeEvents = useMemo(() => {
    const monthsSet = new Set<string>();
    if (monthFilter && /^\d{4}-\d{2}$/.test(monthFilter)) {
      monthsSet.add(monthFilter);
    } else {
      monthsSet.add(todayIso.slice(0, 7));
      for (const tx of transactions) {
        if (/^\d{4}-\d{2}/.test(tx.date)) monthsSet.add(tx.date.slice(0, 7));
      }
      for (const ev of payEvents) {
        if (/^\d{4}-\d{2}$/.test(ev.reference_month)) {
          monthsSet.add(ev.reference_month);
        }
      }
    }

    const months = Array.from(monthsSet)
      .sort()
      .map((ym) => parseYearMonth(ym));

    const effective = buildEffectivePayEvents(
      paySchedules.map((s) => ({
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
        notes: e.notes,
      })),
      months,
      holidays.map((h) => ({
        date: h.date,
        name: h.name,
        scope: h.scope,
        isRecurringAnnual: h.is_recurring_annual,
      })),
    );

    const q = searchQuery.trim().toLocaleLowerCase("pt-BR");
    return effective.filter((ev) => {
      if (ev.amountCents <= 0) return false;
      if (monthFilter && ev.adjustedDate.slice(0, 7) !== monthFilter && ev.referenceMonth !== monthFilter) {
        return false;
      }
      if (typeFilter !== "all" && typeFilter !== "income") return false;
      if (categoryFilter !== "all") return false;
      if (mandatoryOnly) return false;
      if (q && !ev.label.toLocaleLowerCase("pt-BR").includes(q)) return false;
      return true;
    });
  }, [
    monthFilter,
    todayIso,
    transactions,
    paySchedules,
    payEvents,
    holidays,
    typeFilter,
    categoryFilter,
    mandatoryOnly,
    searchQuery,
  ]);

  const totals = useMemo(() => {
    const manualIncome = sumCents(
      filteredTransactions
        .filter((t) => t.type === "income")
        .map((t) => t.amount_cents),
    );
    const autoIncome = sumCents(automaticIncomeEvents.map((ev) => ev.amountCents));
    const income = manualIncome + autoIncome;
    const expense = sumCents(
      filteredTransactions
        .filter((t) => t.type === "expense" && !t.is_clt_payroll_loan)
        .map((t) => t.amount_cents),
    );
    const payrollLoanTotal = sumCents(
      filteredTransactions
        .filter((t) => t.type === "expense" && t.is_clt_payroll_loan)
        .map((t) => t.amount_cents),
    );
    const savings = sumCents(
      filteredTransactions
        .filter((t) => t.type === "savings")
        .map((t) => t.amount_cents),
    );
    return {
      income,
      autoIncome,
      expense,
      payrollLoanTotal,
      savings,
      net: income - expense - savings,
    };
  }, [filteredTransactions, automaticIncomeEvents]);

  // Saldo acumulado vindo do mês anterior (usado quando o usuário ativa a opção "+ Saldo do mês anterior")
  const previousMonthCarryCents = useMemo(() => {
    if (!includePreviousBalance || !monthFilter || !/^\d{4}-\d{2}$/.test(monthFilter)) {
      return 0;
    }
    const forecast = calculateMonthlyForecast({
      initialBalanceCents,
      initialBalanceDate: initialBalanceDate ?? `${todayIso.slice(0, 7)}-01`,
      startMonth: monthFilter,
      endMonth: monthFilter,
      schedules: paySchedules.map((s) => ({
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
      manualEvents: payEvents.map((e) => ({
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
      transactions: transactions.map((t) => ({
        id: t.id,
        type: t.type,
        amountCents: t.amount_cents,
        date: t.date,
        status: t.status,
        isCltPayrollLoan: t.is_clt_payroll_loan,
        installmentTotal: t.installment_total,
      })),
      customHolidays: holidays.map((h) => ({
        date: h.date,
        name: h.name,
        scope: h.scope,
        isRecurringAnnual: h.is_recurring_annual,
      })),
    });
    return forecast.months[0]?.openingBalanceCents ?? 0;
  }, [
    includePreviousBalance,
    monthFilter,
    initialBalanceCents,
    initialBalanceDate,
    todayIso,
    paySchedules,
    payEvents,
    transactions,
    holidays,
  ]);

  const effectiveNetCents =
    includePreviousBalance && monthFilter
      ? totals.net + previousMonthCarryCents
      : totals.net;

  // Agrupa lançamentos da mesma série (recorrentes/parcelados/empréstimos) em um card acordeão limpo
  const displayGroups = useMemo(() => {
    const groupsMap = new Map<string, TransactionRow[]>();
    for (const tx of filteredTransactions) {
      const key = tx.recurrence_id ? `series:${tx.recurrence_id}` : `tx:${tx.id}`;
      const list = groupsMap.get(key);
      if (list) list.push(tx);
      else groupsMap.set(key, [tx]);
    }
    return Array.from(groupsMap.entries()).map(([key, items]) => {
      const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
      const primary = sorted[0]!;
      const last = sorted[sorted.length - 1]!;
      const totalCents = sumCents(sorted.map((i) => i.amount_cents));
      const paidCount = sorted.filter((i) => i.status === "paid").length;
      return {
        key,
        items: sorted,
        primary,
        last,
        totalCents,
        paidCount,
        isGroup: sorted.length > 1,
      };
    });
  }, [filteredTransactions]);

  const allExpanded =
    displayGroups.length > 0 &&
    displayGroups.every((g) => Boolean(expandedKeys[g.key]));

  function toggleExpandGroup(key: string) {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function toggleExpandAllGroups() {
    if (allExpanded) {
      setExpandedKeys({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of displayGroups) next[g.key] = true;
      setExpandedKeys(next);
    }
  }

  function runAction(fn: () => Promise<ActionResult>) {
    setFeedback(null);
    startMutation(async () => {
      const result = await fn();
      if (result.message) {
        setFeedback({
          variant: result.ok ? "success" : "error",
          text: result.message,
        });
      }
    });
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function toggleSelectAll() {
    if (selectedIds.length === filteredTransactions.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredTransactions.map((t) => t.id));
    }
  }

  function runBulk(
    operation:
      | "mark_paid"
      | "mark_pending"
      | "mark_mandatory"
      | "unmark_mandatory"
      | "set_category"
      | "soft_delete",
  ) {
    if (selectedIds.length === 0) return;
    runAction(async () => {
      const res = await bulkUpdateTransactionsAction({
        planId,
        ids: selectedIds,
        operation,
        categoryId:
          operation === "set_category" ? bulkCategoryId || null : undefined,
      });
      if (res.ok) setSelectedIds([]);
      return res;
    });
  }

  // Integração com os atalhos de teclado globais da Etapa 7
  useEffect(() => {
    function activeFocusedTx(): TransactionRow | null {
      if (filteredTransactions.length === 0) return null;
      const idx =
        focusedIndex >= 0 && focusedIndex < filteredTransactions.length
          ? focusedIndex
          : 0;
      return filteredTransactions[idx] ?? null;
    }

    const onPrevMonth = () =>
      setMonthFilter((prev) =>
        addYearMonths(prev && /^\d{4}-\d{2}$/.test(prev) ? prev : todayIso.slice(0, 7), -1),
      );
    const onNextMonth = () =>
      setMonthFilter((prev) =>
        addYearMonths(prev && /^\d{4}-\d{2}$/.test(prev) ? prev : todayIso.slice(0, 7), 1),
      );
    const onFocusSearch = () => searchInputRef.current?.focus();
    const onNewItem = () => {
      setEditingTx(null);
      setTxType("expense");
      setIsRecurring(false);
      setShowModal(true);
    };
    const onEscape = () => {
      setShowModal(false);
      setDeletingSeriesTx(null);
    };
    const onNavUp = () =>
      setFocusedIndex((prev) =>
        filteredTransactions.length === 0
          ? -1
          : prev <= 0
            ? filteredTransactions.length - 1
            : prev - 1,
      );
    const onNavDown = () =>
      setFocusedIndex((prev) =>
        filteredTransactions.length === 0
          ? -1
          : prev >= filteredTransactions.length - 1
            ? 0
            : prev + 1,
      );
    const onSelectItem = () => {
      const tx = activeFocusedTx();
      if (tx) toggleSelect(tx.id);
    };
    const onOpenOrEdit = () => {
      const tx = activeFocusedTx();
      if (!tx) return;
      setEditingTx(tx);
      setTxType(tx.type);
      setEditSeriesScope("single");
      setIsRecurring(false);
      setShowModal(true);
    };
    const onDuplicate = () => {
      const tx = activeFocusedTx();
      if (!tx) return;
      setEditingTx({ ...tx, id: "" });
      setTxType(tx.type);
      setEditSeriesScope("single");
      setIsRecurring(false);
      setShowModal(true);
    };
    const onToggleMandatory = () => {
      const tx = activeFocusedTx();
      if (!tx) return;
      runAction(() => toggleTransactionMandatoryAction(planId, tx.id));
    };
    const onDeleteItem = () => {
      const tx = activeFocusedTx();
      if (!tx) return;
      if (tx.recurrence_id) {
        setDeletingSeriesTx(tx);
        return;
      }
      if (
        typeof window !== "undefined" &&
        window.confirm(`Mover "${tx.description}" para a lixeira?`)
      ) {
        runAction(() => softDeleteTransactionAction(planId, tx.id));
      }
    };
    const onUndo = () => {
      if (canUndo) runAction(() => undoLastTransactionAction(planId));
    };
    const onRedo = () => {
      if (canRedo) runAction(() => redoLastTransactionAction(planId));
    };
    const onSave = () => {
      if (!showModal) return;
      const form = document.querySelector<HTMLFormElement>(
        "div[role='dialog'] form",
      );
      form?.requestSubmit();
    };

    window.addEventListener("meubolso:prev-month", onPrevMonth);
    window.addEventListener("meubolso:next-month", onNextMonth);
    window.addEventListener("meubolso:focus-search", onFocusSearch);
    window.addEventListener("meubolso:new-item", onNewItem);
    window.addEventListener("meubolso:escape", onEscape);
    window.addEventListener("meubolso:nav-up", onNavUp);
    window.addEventListener("meubolso:nav-down", onNavDown);
    window.addEventListener("meubolso:select-item", onSelectItem);
    window.addEventListener("meubolso:open-item", onOpenOrEdit);
    window.addEventListener("meubolso:edit-item", onOpenOrEdit);
    window.addEventListener("meubolso:duplicate-item", onDuplicate);
    window.addEventListener("meubolso:toggle-mandatory", onToggleMandatory);
    window.addEventListener("meubolso:delete-item", onDeleteItem);
    window.addEventListener("meubolso:undo", onUndo);
    window.addEventListener("meubolso:redo", onRedo);
    window.addEventListener("meubolso:save", onSave);

    return () => {
      window.removeEventListener("meubolso:prev-month", onPrevMonth);
      window.removeEventListener("meubolso:next-month", onNextMonth);
      window.removeEventListener("meubolso:focus-search", onFocusSearch);
      window.removeEventListener("meubolso:new-item", onNewItem);
      window.removeEventListener("meubolso:escape", onEscape);
      window.removeEventListener("meubolso:nav-up", onNavUp);
      window.removeEventListener("meubolso:nav-down", onNavDown);
      window.removeEventListener("meubolso:select-item", onSelectItem);
      window.removeEventListener("meubolso:open-item", onOpenOrEdit);
      window.removeEventListener("meubolso:edit-item", onOpenOrEdit);
      window.removeEventListener("meubolso:duplicate-item", onDuplicate);
      window.removeEventListener("meubolso:toggle-mandatory", onToggleMandatory);
      window.removeEventListener("meubolso:delete-item", onDeleteItem);
      window.removeEventListener("meubolso:undo", onUndo);
      window.removeEventListener("meubolso:redo", onRedo);
      window.removeEventListener("meubolso:save", onSave);
    };
  });

  return (
    <div className="space-y-6">
      {/* CABEÇALHO */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            Contas do mês, despesas e entradas
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--fg)]">
            Gastos e Entradas
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isMutating || !canUndo}
            onClick={() => runAction(() => undoLastTransactionAction(planId))}
            className="min-h-10 px-3 text-xs"
            title="Desfazer última alteração"
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            Desfazer
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isMutating || !canRedo}
            onClick={() => runAction(() => redoLastTransactionAction(planId))}
            className="min-h-10 px-3 text-xs"
            title="Refazer alteração"
          >
            <Redo2 className="h-4 w-4" aria-hidden="true" />
            Refazer
          </Button>
          <Button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setTxType("expense");
              setIsRecurring(false);
              setShowModal(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Novo lançamento
          </Button>
        </div>
      </div>

      {feedback && <Alert variant={feedback.variant}>{feedback.text}</Alert>}

      {/* ABAS ATIVOS / LIXEIRA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === "active"}
            onClick={() => setView("active")}
            className={`min-h-9 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${
              view === "active"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
            }`}
          >
            Ativos ({transactions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "trash"}
            onClick={() => setView("trash")}
            className={`min-h-9 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${
              view === "trash"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
            }`}
          >
            Lixeira ({trashedTransactions.length})
          </button>
        </div>

        {view === "trash" && trashedTransactions.length > 0 && (
          <Button
            type="button"
            variant="danger"
            disabled={isMutating}
            onClick={() => runAction(() => emptyTrashAction(planId))}
            className="min-h-9 px-3 py-1.5 text-xs"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Esvaziar lixeira
          </Button>
        )}
      </div>

      {view === "active" ? (
        <>
          {/* BARRA DE PERÍODO E FILTROS (LIMPA E SEM CORTES) */}
          <section className="space-y-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs">
            {/* Linha 1: Navegador de Mês + Busca */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-xl border border-[var(--border)] bg-[var(--bg)] p-1">
                  <button
                    type="button"
                    aria-label="Mês anterior"
                    onClick={() =>
                      setMonthFilter((prev) =>
                        addYearMonths(
                          prev && /^\d{4}-\d{2}$/.test(prev)
                            ? prev
                            : todayIso.slice(0, 7),
                          -1,
                        ),
                      )
                    }
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <span className="inline-flex min-w-[165px] items-center justify-center gap-1.5 px-3 text-sm font-bold text-[var(--fg)]">
                    <Calendar
                      className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                      aria-hidden="true"
                    />
                    <span className="whitespace-nowrap">
                      {formatYearMonthLongPt(monthFilter)}
                    </span>
                  </span>

                  <button
                    type="button"
                    aria-label="Próximo mês"
                    onClick={() =>
                      setMonthFilter((prev) =>
                        addYearMonths(
                          prev && /^\d{4}-\d{2}$/.test(prev)
                            ? prev
                            : todayIso.slice(0, 7),
                          1,
                        ),
                      )
                    }
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMonthFilter(todayIso.slice(0, 7))}
                    className={`min-h-10 rounded-xl px-3 text-xs font-semibold transition-colors ${
                      monthFilter === todayIso.slice(0, 7)
                        ? "border-2 border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--fg)]"
                        : "border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    }`}
                  >
                    Mês atual
                  </button>
                  <button
                    type="button"
                    onClick={() => setMonthFilter("")}
                    className={`min-h-10 rounded-xl px-3 text-xs font-semibold transition-colors ${
                      monthFilter === ""
                        ? "border-2 border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--fg)]"
                        : "border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    }`}
                  >
                    Todos os meses
                  </button>
                  {monthFilter && (
                    <button
                      type="button"
                      aria-pressed={includePreviousBalance}
                      onClick={() => setIncludePreviousBalance((prev) => !prev)}
                      title="Somar o saldo acumulado que sobrou (ou faltou) do mês anterior no saldo deste mês"
                      className={`min-h-10 rounded-xl px-3 text-xs font-semibold transition-colors ${
                        includePreviousBalance
                          ? "border-2 border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--fg)]"
                          : "border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      {includePreviousBalance
                        ? "✓ Com saldo anterior"
                        : "+ Somar mês anterior"}
                    </button>
                  )}
                </div>
              </div>

              <div className="relative flex-1 lg:max-w-sm">
                <Search
                  className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--fg-muted)]"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label="Buscar lançamentos"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por descrição ou observação..."
                  className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] pl-10 pr-3 text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
                />
              </div>
            </div>

            {/* Linha 2: Filtros simétricos */}
            <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-3.5 sm:grid-cols-4">
              <select
                aria-label="Filtrar por tipo"
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(
                    e.target.value as "all" | TransactionRow["type"],
                  )
                }
                className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="all">Tipo: Todos</option>
                <option value="expense">Tipo: Saídas</option>
                <option value="income">Tipo: Entradas</option>
                <option value="savings">Tipo: Guardado</option>
              </select>

              <select
                aria-label="Filtrar por status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as "all" | "paid" | "pending",
                  )
                }
                className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="all">Status: Todos</option>
                <option value="paid">Status: Pagos</option>
                <option value="pending">Status: Pendentes</option>
              </select>

              <select
                aria-label="Filtrar por categoria"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="all">Categoria: Todas</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                aria-pressed={mandatoryOnly}
                onClick={() => setMandatoryOnly((prev) => !prev)}
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                  mandatoryOnly
                    ? "border-2 border-amber-500 bg-amber-500/15 text-amber-500 dark:text-amber-300"
                    : "border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:border-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${mandatoryOnly ? "fill-current" : ""}`}
                  aria-hidden="true"
                />
                Apenas obrigatórios
              </button>
            </div>
          </section>

          {/* RESUMO DO PERÍODO FILTRADO */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-emerald-500/25 bg-[var(--surface)] p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--fg-muted)]">
                  Entradas
                </p>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-[var(--success)]">
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-lg font-extrabold tabular-nums text-[var(--success)]">
                +{formatCentsToBrl(totals.income)}
              </p>
              {totals.autoIncome > 0 && (
                <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                  Salário e 13º: +{formatCentsToBrl(totals.autoIncome)}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-rose-500/25 bg-[var(--surface)] p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--fg-muted)]">
                  Saídas
                </p>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/15 text-[var(--danger)]">
                  <ArrowDownRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-lg font-extrabold tabular-nums text-[var(--danger)]">
                -{formatCentsToBrl(totals.expense)}
              </p>
              {totals.payrollLoanTotal > 0 && (
                <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                  + {formatCentsToBrl(totals.payrollLoanTotal)} já em folha CLT
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--fg-muted)]">
                  Guardado
                </p>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)]/15 text-[var(--accent)]">
                  <PiggyBank className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-lg font-extrabold tabular-nums text-[var(--accent)]">
                {formatCentsToBrl(totals.savings)}
              </p>
              <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                Reserva e metas do período
              </p>
            </div>

            <div
              className={`rounded-2xl border p-4 shadow-xs ${
                effectiveNetCents < 0
                  ? "border-rose-500/40 bg-rose-500/5"
                  : "border-[var(--accent)]/40 bg-[var(--accent)]/8"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--fg-muted)]">
                  {includePreviousBalance && monthFilter
                    ? "Saldo acumulado"
                    : "Saldo do período"}
                </p>
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${
                    effectiveNetCents < 0
                      ? "bg-rose-500/15 text-[var(--danger)]"
                      : "bg-[var(--accent)]/15 text-[var(--accent)]"
                  }`}
                >
                  <Scale className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p
                className={`mt-2 text-lg font-extrabold tabular-nums ${
                  effectiveNetCents < 0
                    ? "text-[var(--danger)]"
                    : "text-[var(--fg)]"
                }`}
              >
                {formatCentsToBrl(effectiveNetCents)}
              </p>
              {includePreviousBalance && monthFilter ? (
                <p className="mt-1 text-[11px] tabular-nums text-[var(--fg-muted)]">
                  Mês anterior: {formatCentsToBrl(previousMonthCarryCents)} ·
                  Este mês: {formatCentsToBrl(totals.net)}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                  {totals.net < 0
                    ? "Atenção: despesas acima das entradas"
                    : "Sobra prevista no filtro"}
                </p>
              )}
            </div>
          </div>

          {/* BARRA DE EDIÇÃO EM MASSA */}
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-3.5 shadow-sm">
              <span className="text-xs font-bold text-[var(--accent)]">
                {selectedIds.length} selecionado
                {selectedIds.length === 1 ? "" : "s"}
              </span>
              <Button
                type="button"
                variant="secondary"
                disabled={isMutating}
                onClick={() => runBulk("mark_paid")}
                className="min-h-8 px-2.5 py-1 text-xs"
              >
                Marcar pago
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={isMutating}
                onClick={() => runBulk("mark_pending")}
                className="min-h-8 px-2.5 py-1 text-xs"
              >
                Marcar pendente
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={isMutating}
                onClick={() => runBulk("mark_mandatory")}
                className="min-h-8 px-2.5 py-1 text-xs"
              >
                Obrigatório
              </Button>

              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Categoria para edição em massa"
                  value={bulkCategoryId}
                  onChange={(e) => setBulkCategoryId(e.target.value)}
                  className="min-h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--fg)]"
                >
                  <option value="">Categoria...</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isMutating || !bulkCategoryId}
                  onClick={() => runBulk("set_category")}
                  className="min-h-8 px-2.5 py-1 text-xs"
                >
                  Aplicar
                </Button>
              </div>

              <Button
                type="button"
                variant="danger"
                disabled={isMutating}
                onClick={() => runBulk("soft_delete")}
                className="ml-auto min-h-8 px-2.5 py-1 text-xs"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Mover para lixeira
              </Button>
            </div>
          )}

          {/* ENTRADAS AUTOMÁTICAS VINDAS DE SALÁRIO E RENDA (ACORDEÃO LIMPO) */}
          {automaticIncomeEvents.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-[var(--accent)]/35 bg-[var(--surface)]">
              <button
                type="button"
                aria-expanded={autoIncomeOpen}
                onClick={() => setAutoIncomeOpen((prev) => !prev)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg)]/60"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Banknote
                    className="h-4 w-4 shrink-0 text-[var(--success)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--fg)]">
                      Entradas automáticas de Salário e Renda ({automaticIncomeEvents.length})
                    </h2>
                    <p className="text-[11px] text-[var(--fg-muted)]">
                      Clique para abrir datas e valores (já somados nas Entradas)
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-extrabold tabular-nums text-[var(--success)]">
                    +{formatCentsToBrl(totals.autoIncome)}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-[var(--fg-muted)] transition-transform duration-150 ${
                      autoIncomeOpen ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </div>
              </button>

              {autoIncomeOpen && (
                <div className="border-t border-[var(--border)] bg-[var(--bg)]/50 px-4 py-3">
                  <div className="mb-2 flex justify-end">
                    <Link
                      href="/pagamentos"
                      className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      Editar em Salário e Renda →
                    </Link>
                  </div>
                  <ul className="divide-y divide-[var(--border)]">
                    {automaticIncomeEvents.map((ev) => (
                      <li
                        key={ev.id}
                        className="flex items-center justify-between gap-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[var(--fg)]">
                            {ev.label}
                          </span>
                          <span className="ml-2 rounded-full bg-[var(--accent)]/12 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                            {ev.eventType === "thirteenth"
                              ? "13º salário"
                              : ev.eventType === "vacation"
                                ? "Férias"
                                : ev.eventType === "fgts_birthday"
                                  ? "Saque-aniversário"
                                  : ev.eventType === "extra"
                                    ? "Renda extra"
                                    : "Salário"}
                          </span>
                          <span className="ml-2 tabular-nums text-[var(--fg-muted)]">
                            {formatIsoDateBr(ev.adjustedDate)}
                          </span>
                        </div>
                        <span className="shrink-0 font-bold tabular-nums text-[var(--success)]">
                          +{formatCentsToBrl(ev.amountCents)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* LISTA DE LANÇAMENTOS (ACORDEÃO EXPANSÍVEL) */}
          {filteredTransactions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-10 text-center">
              <p className="text-sm font-semibold text-[var(--fg)]">
                Nenhum lançamento encontrado para os filtros atuais
              </p>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">
                Adicione um novo lançamento único ou recorrente para acompanhar
                suas finanças em tempo real.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-xs text-[var(--fg-muted)]">
                <label className="flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={
                      filteredTransactions.length > 0 &&
                      selectedIds.length === filteredTransactions.length
                    }
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  Selecionar todos ({filteredTransactions.length})
                </label>

                <div className="flex items-center gap-3">
                  <span className="hidden sm:inline">
                    Clique em qualquer item para abrir os detalhes e datas
                  </span>
                  <button
                    type="button"
                    onClick={toggleExpandAllGroups}
                    className="font-semibold text-[var(--accent)] hover:underline"
                  >
                    {allExpanded ? "Recolher todos" : "Abrir todos"}
                  </button>
                </div>
              </div>

              <ul className="divide-y divide-[var(--border)]">
                {displayGroups.map((group) => {
                  const isOpen = Boolean(expandedKeys[group.key]);
                  const primary = group.primary;
                  const category = primary.category_id
                    ? categoryMap.get(primary.category_id)
                    : null;
                  const card = primary.credit_card_id
                    ? cardMap.get(primary.credit_card_id)
                    : null;

                  const groupAllSelected = group.items.every((it) =>
                    selectedIds.includes(it.id),
                  );

                  function toggleGroupSelect() {
                    const ids = group.items.map((it) => it.id);
                    if (groupAllSelected) {
                      setSelectedIds((prev) =>
                        prev.filter((id) => !ids.includes(id)),
                      );
                    } else {
                      setSelectedIds((prev) =>
                        Array.from(new Set([...prev, ...ids])),
                      );
                    }
                  }

                  return (
                    <li key={group.key} className="bg-[var(--surface)]">
                      {/* CABEÇALHO COMPACTO DO GASTO/ENTRADA (CLIQUE ABRE PARA BAIXO) */}
                      <div className="flex items-center gap-2.5 px-4 py-3.5 transition-colors hover:bg-[var(--bg)]/60">
                        <input
                          type="checkbox"
                          checked={groupAllSelected}
                          onChange={toggleGroupSelect}
                          aria-label={`Selecionar ${primary.description}`}
                          className="h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                        />

                        {!group.isGroup && (
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() =>
                              runAction(() =>
                                toggleTransactionStatusAction(planId, primary.id),
                              )
                            }
                            aria-label={
                              primary.status === "paid"
                                ? `Marcar ${primary.description} como pendente`
                                : `Marcar ${primary.description} como pago`
                            }
                            className="shrink-0 text-[var(--accent)]"
                          >
                            {primary.status === "paid" ? (
                              <CheckCircle2 className="h-5 w-5 text-[var(--success)]" />
                            ) : (
                              <Circle className="h-5 w-5 text-[var(--fg-muted)]" />
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => toggleExpandGroup(group.key)}
                          className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-sm font-bold text-[var(--fg)]">
                                {primary.description}
                              </span>
                              {primary.is_mandatory && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-300">
                                  <Star className="h-2.5 w-2.5" aria-hidden="true" />
                                  Obrigatório
                                </span>
                              )}
                              {primary.is_clt_payroll_loan && (
                                <span className="inline-flex items-center rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-300">
                                  Empréstimo CLT (folha)
                                </span>
                              )}
                              {group.isGroup ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                                  <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                                  {group.items.length} parcelas/meses · {group.paidCount}/{group.items.length} pagas
                                </span>
                              ) : primary.installment_number && primary.installment_total ? (
                                <span className="inline-flex items-center rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--accent)]">
                                  {primary.installment_number}/{primary.installment_total}
                                </span>
                              ) : null}
                            </div>

                            <p className="mt-0.5 text-xs tabular-nums text-[var(--fg-muted)]">
                              {group.isGroup
                                ? `${formatIsoDateBr(primary.date)} até ${formatIsoDateBr(group.last.date)} · ${formatCentsToBrl(primary.amount_cents)}/mês${card ? ` · ${card.name}` : ""}`
                                : `${formatIsoDateBr(primary.date)}${category ? ` · ${category.name}` : ""}${card ? ` · ${card.name}` : ""} · ${primary.status === "paid" ? "Pago" : "Pendente"}`}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-2.5">
                            <div className="text-right">
                              <span
                                className={`block text-sm font-extrabold tabular-nums sm:text-base ${
                                  primary.type === "income"
                                    ? "text-[var(--success)]"
                                    : primary.type === "savings"
                                      ? "text-[var(--accent)]"
                                      : "text-[var(--danger)]"
                                }`}
                              >
                                {primary.type === "income" ? "+" : "-"}
                                {formatCentsToBrl(
                                  group.isGroup
                                    ? group.totalCents
                                    : primary.amount_cents,
                                )}
                              </span>
                              {group.isGroup && (
                                <span className="block text-[10px] text-[var(--fg-muted)]">
                                  Total no filtro
                                </span>
                              )}
                            </div>

                            <ChevronDown
                              className={`h-4 w-4 text-[var(--fg-muted)] transition-transform duration-150 ${
                                isOpen ? "rotate-180" : ""
                              }`}
                              aria-hidden="true"
                            />
                          </div>
                        </button>
                      </div>

                      {/* CONTEÚDO EXPANDIDO PARA BAIXO (DATAS, DETALHES E AÇÕES) */}
                      {isOpen && (
                        <div className="border-t border-[var(--border)] bg-[var(--bg)]/55 px-4 py-3">
                          <ul className="divide-y divide-[var(--border)]">
                            {group.items.map((tx) => {
                              const txCat = tx.category_id
                                ? categoryMap.get(tx.category_id)
                                : null;
                              const txCard = tx.credit_card_id
                                ? cardMap.get(tx.credit_card_id)
                                : null;
                              const checked = selectedIds.includes(tx.id);

                              return (
                                <li
                                  key={tx.id}
                                  className="flex flex-col gap-2.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="flex min-w-0 items-start gap-2.5">
                                    {group.isGroup && (
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleSelect(tx.id)}
                                        aria-label={`Selecionar ${tx.description} ${formatIsoDateBr(tx.date)}`}
                                        className="mt-1 h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                                      />
                                    )}

                                    <button
                                      type="button"
                                      disabled={isMutating}
                                      onClick={() =>
                                        runAction(() =>
                                          toggleTransactionStatusAction(
                                            planId,
                                            tx.id,
                                          ),
                                        )
                                      }
                                      aria-label={
                                        tx.status === "paid"
                                          ? `Marcar ${tx.description} como pendente`
                                          : `Marcar ${tx.description} como pago`
                                      }
                                      className="mt-0.5 shrink-0 text-[var(--accent)]"
                                    >
                                      {tx.status === "paid" ? (
                                        <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                                      ) : (
                                        <Circle className="h-4 w-4 text-[var(--fg-muted)]" />
                                      )}
                                    </button>

                                    <div className="min-w-0 text-xs">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-bold tabular-nums text-[var(--fg)]">
                                          {formatIsoDateBr(tx.date)}
                                        </span>
                                        {tx.installment_number &&
                                          tx.installment_total && (
                                            <span className="rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--accent)]">
                                              Parcela {tx.installment_number}/
                                              {tx.installment_total}
                                            </span>
                                          )}
                                        <span
                                          className={`font-semibold ${
                                            tx.status === "paid"
                                              ? "text-[var(--success)]"
                                              : "text-amber-600 dark:text-amber-300"
                                          }`}
                                        >
                                          {tx.status === "paid"
                                            ? "Pago"
                                            : "Pendente"}
                                        </span>
                                        {txCat && (
                                          <span className="inline-flex items-center gap-1 text-[var(--fg-muted)]">
                                            <span
                                              className="h-2 w-2 rounded-full"
                                              style={{
                                                backgroundColor: txCat.color,
                                              }}
                                            />
                                            {txCat.name}
                                          </span>
                                        )}
                                        {txCard && (
                                          <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                                            <CreditCard
                                              className="h-3 w-3"
                                              aria-hidden="true"
                                            />
                                            {txCard.name}
                                            {tx.statement_month
                                              ? ` (${tx.statement_month})`
                                              : ""}
                                          </span>
                                        )}
                                      </div>

                                      {tx.is_clt_payroll_loan &&
                                        (tx.payroll_loan_q1_cents > 0 ||
                                          tx.payroll_loan_q2_cents > 0) && (
                                          <p className="mt-1 text-[11px] tabular-nums text-sky-600 dark:text-sky-300">
                                            Desconto em folha — 1ª quinzena:{" "}
                                            {formatCentsToBrl(
                                              tx.payroll_loan_q1_cents,
                                            )}{" "}
                                            · 2ª quinzena:{" "}
                                            {formatCentsToBrl(
                                              tx.payroll_loan_q2_cents,
                                            )}
                                          </p>
                                        )}

                                      {tx.notes && (
                                        <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                                          Obs.: {tx.notes}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                                    <span
                                      className={`text-sm font-bold tabular-nums ${
                                        tx.type === "income"
                                          ? "text-[var(--success)]"
                                          : tx.type === "savings"
                                            ? "text-[var(--accent)]"
                                            : "text-[var(--danger)]"
                                      }`}
                                    >
                                      {tx.type === "income" ? "+" : "-"}
                                      {formatCentsToBrl(tx.amount_cents)}
                                    </span>

                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={isMutating}
                                        aria-label="Alternar obrigatório"
                                        onClick={() =>
                                          runAction(() =>
                                            toggleTransactionMandatoryAction(
                                              planId,
                                              tx.id,
                                            ),
                                          )
                                        }
                                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--surface-muted)] ${
                                          tx.is_mandatory
                                            ? "text-amber-500"
                                            : "text-[var(--fg-muted)]"
                                        }`}
                                      >
                                        <Star
                                          className="h-4 w-4"
                                          aria-hidden="true"
                                        />
                                      </button>
                                      <button
                                        type="button"
                                        aria-label={`Editar ${tx.description}`}
                                        onClick={() => {
                                          setEditingTx(tx);
                                          setTxType(tx.type);
                                          setIsCltPayrollLoan(
                                            Boolean(tx.is_clt_payroll_loan),
                                          );
                                          setIsRecurring(false);
                                          setShowModal(true);
                                        }}
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                                      >
                                        <Pencil
                                          className="h-4 w-4"
                                          aria-hidden="true"
                                        />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isMutating}
                                        aria-label={`Mover ${tx.description} para lixeira`}
                                        onClick={() => {
                                          if (tx.recurrence_id) {
                                            setDeletingSeriesTx(tx);
                                          } else {
                                            runAction(() =>
                                              softDeleteTransactionAction(
                                                planId,
                                                tx.id,
                                              ),
                                            );
                                          }
                                        }}
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--danger)] hover:bg-[var(--surface-muted)]"
                                      >
                                        <Trash2
                                          className="h-4 w-4"
                                          aria-hidden="true"
                                        />
                                      </button>
                                    </div>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      ) : (
        /* ABA LIXEIRA */
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          {trashedTransactions.length === 0 ? (
            <p className="p-8 text-center text-sm text-[var(--fg-muted)]">
              A lixeira está vazia.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {trashedTransactions.map((tx) => (
                <li
                  key={tx.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-bold text-[var(--fg)]">
                      {tx.description}
                    </p>
                    <p className="text-xs tabular-nums text-[var(--fg-muted)]">
                      {formatIsoDateBr(tx.date)} ·{" "}
                      {formatCentsToBrl(tx.amount_cents)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isMutating}
                      onClick={() =>
                        runAction(() =>
                          restoreTransactionAction(planId, tx.id),
                        )
                      }
                      className="min-h-8 px-3 py-1 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Restaurar
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      disabled={isMutating}
                      onClick={() =>
                        runAction(() =>
                          permanentDeleteTransactionAction(planId, tx.id),
                        )
                      }
                      className="min-h-8 px-3 py-1 text-xs"
                    >
                      Excluir definitivo
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* MODAL NOVO / EDITAR LANÇAMENTO */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="tx-modal-title" className="text-lg font-bold text-[var(--fg)]">
                {editingTx ? "Editar lançamento" : "Novo lançamento"}
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form action={saveAction} className="space-y-4">
              <input type="hidden" name="planId" value={planId} />
              {editingTx && (
                <input
                  type="hidden"
                  name="transactionId"
                  value={editingTx.id}
                />
              )}

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "expense", label: "Saída" },
                    { id: "income", label: "Entrada" },
                    { id: "savings", label: "Guardado" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTxType(item.id)}
                    className={`min-h-10 rounded-xl border text-xs font-semibold transition-colors ${
                      txType === item.id
                        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg)]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                <input type="hidden" name="type" value={txType} />
              </div>

              {txType === "income" && (
                <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 p-3 text-xs text-[var(--fg)]">
                  <strong>Dica:</strong> seu salário mensal, 13º e férias
                  cadastrados em{" "}
                  <Link
                    href="/pagamentos"
                    className="font-semibold text-[var(--accent)] underline"
                  >
                    Salário e Renda
                  </Link>{" "}
                  já entram automaticamente. Use <strong>Entrada</strong> aqui
                  apenas para dinheiro avulso extra.
                </div>
              )}

              <Input
                name="description"
                label="Descrição"
                defaultValue={editingTx?.description ?? ""}
                placeholder="Ex.: Supermercado, Aluguel, Freela"
                required
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  name="amount"
                  label="Valor (R$)"
                  defaultValue={
                    editingTx ? centsToInput(editingTx.amount_cents) : ""
                  }
                  placeholder="150,00"
                  required
                />
                <Input
                  name="date"
                  type="date"
                  defaultValue={editingTx?.date ?? todayIso}
                  label="Data"
                  required
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="tx-category"
                    className="block text-sm font-medium text-[var(--fg)]"
                  >
                    Categoria
                  </label>
                  <select
                    id="tx-category"
                    name="categoryId"
                    defaultValue={editingTx?.category_id ?? ""}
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

                <div className="space-y-1.5">
                  <label
                    htmlFor="tx-status"
                    className="block text-sm font-medium text-[var(--fg)]"
                  >
                    Status
                  </label>
                  <select
                    id="tx-status"
                    name="status"
                    defaultValue={editingTx?.status ?? "pending"}
                    className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  >
                    <option value="pending">Pendente</option>
                    <option value="paid">Pago</option>
                  </select>
                </div>
              </div>

              {txType === "expense" && creditCards.length > 0 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="tx-card"
                    className="block text-sm font-medium text-[var(--fg)]"
                  >
                    Cartão de crédito (opcional)
                  </label>
                  <select
                    id="tx-card"
                    name="creditCardId"
                    defaultValue={editingTx?.credit_card_id ?? ""}
                    className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                  >
                    <option value="">Conta / Dinheiro / Pix</option>
                    {creditCards.map((card) => (
                      <option key={card.id} value={card.id}>
                        {card.name} (fecha dia {card.closing_day})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <Input
                name="notes"
                label="Observação (opcional)"
                defaultValue={editingTx?.notes ?? ""}
                placeholder="Detalhes adicionais"
              />

              <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    name="isMandatory"
                    defaultChecked={editingTx?.is_mandatory ?? false}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  <span>Marcar como gasto/compromisso obrigatório</span>
                </label>

                {txType === "expense" && (
                  <div className="space-y-2.5 border-t border-[var(--border)] pt-2.5">
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        name="isCltPayrollLoan"
                        checked={isCltPayrollLoan}
                        onChange={(e) => setIsCltPayrollLoan(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded accent-[var(--accent)]"
                      />
                      <span>
                        <strong className="text-[var(--fg)]">
                          Empréstimo CLT já descontado no salário
                        </strong>
                        <span className="block text-[11px] text-[var(--fg-muted)]">
                          Fica registrado para controle sem descontar duas vezes
                          do seu salário líquido.
                        </span>
                      </span>
                    </label>

                    {isCltPayrollLoan && (
                      <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                        <p className="text-[11px] font-medium text-[var(--fg-muted)]">
                          Se você recebe por quinzena, informe quanto é
                          descontado em cada quinzena (opcional):
                        </p>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <Input
                            name="payrollLoanQ1"
                            label="1ª quinzena (R$)"
                            defaultValue={
                              editingTx && editingTx.payroll_loan_q1_cents > 0
                                ? centsToInput(editingTx.payroll_loan_q1_cents)
                                : ""
                            }
                            placeholder="0,00"
                          />
                          <Input
                            name="payrollLoanQ2"
                            label="2ª quinzena (R$)"
                            defaultValue={
                              editingTx && editingTx.payroll_loan_q2_cents > 0
                                ? centsToInput(editingTx.payroll_loan_q2_cents)
                                : ""
                            }
                            placeholder="193,00"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!editingTx && (
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      name="isRecurring"
                      checked={isRecurring}
                      onChange={(e) => setIsRecurring(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--accent)]"
                    />
                    <span>Repetir como lançamento recorrente</span>
                  </label>
                )}

                {!editingTx && isRecurring && (
                  <div className="mt-2 space-y-2 pt-2">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <select
                        name="recurrenceFrequency"
                        defaultValue="monthly"
                        aria-label="Frequência da recorrência"
                        className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                      >
                        <option value="monthly">Mensal</option>
                        <option value="biweekly">Quinzenal</option>
                        <option value="weekly">Semanal</option>
                        <option value="yearly">Anual</option>
                      </select>
                      <Input
                        name="recurrenceOccurrences"
                        type="number"
                        min={2}
                        max={120}
                        value={recurrenceOccurrencesInput}
                        onChange={(e) =>
                          setRecurrenceOccurrencesInput(e.target.value)
                        }
                        label="Prazo (quantas parcelas/meses?)"
                      />
                    </div>
                    {Number(recurrenceOccurrencesInput) >= 2 && (
                      <p className="text-[11px] text-[var(--fg-muted)]">
                        Serão criadas{" "}
                        <strong>{Number(recurrenceOccurrencesInput)}</strong>{" "}
                        parcelas/meses (término previsto em{" "}
                        <strong>
                          {addYearMonths(
                            todayIso.slice(0, 7),
                            Math.max(0, Number(recurrenceOccurrencesInput) - 1),
                          )
                            .split("-")
                            .reverse()
                            .join("/")}
                        </strong>
                        ) e agrupadas em um único card expansível na lista.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                {editingTx?.recurrence_id && (
                  <select
                    aria-label="Escopo da edição em série"
                    value={editSeriesScope}
                    onChange={(e) =>
                      setEditSeriesScope(
                        e.target.value as
                          | "single"
                          | "this_and_following"
                          | "all",
                      )
                    }
                    className="mr-auto min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-semibold text-[var(--fg)]"
                  >
                    <option value="single">Alterar só este</option>
                    <option value="this_and_following">
                      Este e os próximos
                    </option>
                    <option value="all">Todos da série</option>
                  </select>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowModal(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" loading={isSaving}>
                  {editingTx ? "Salvar alterações" : "Salvar lançamento"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL ESCOPO EXCLUSÃO EM SÉRIE */}
      {deletingSeriesTx && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="series-delete-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <h2
              id="series-delete-title"
              className="text-base font-bold text-[var(--fg)]"
            >
              Excluir lançamento em série
            </h2>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">
              Escolha quais ocorrências de{" "}
              <strong>{deletingSeriesTx.description}</strong> deseja mover para
              a lixeira:
            </p>
            <div className="mt-4 space-y-2">
              {(
                [
                  { id: "single", label: "Só este lançamento" },
                  { id: "this_and_following", label: "Este e os próximos" },
                  { id: "all", label: "Todos da série" },
                ] as const
              ).map((opt) => (
                <Button
                  key={opt.id}
                  type="button"
                  variant={opt.id === "all" ? "danger" : "outline"}
                  fullWidth
                  disabled={isMutating}
                  onClick={() => {
                    const target = deletingSeriesTx;
                    setDeletingSeriesTx(null);
                    runAction(() =>
                      softDeleteSeriesTransactionsAction(
                        planId,
                        target.id,
                        opt.id,
                      ),
                    );
                  }}
                >
                  {opt.label}
                </Button>
              ))}
              <Button
                type="button"
                variant="ghost"
                fullWidth
                onClick={() => setDeletingSeriesTx(null)}
              >
                Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
