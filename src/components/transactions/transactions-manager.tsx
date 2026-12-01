"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  CreditCard,
  ListChecks,
  Pencil,
  Plus,
  Redo2,
  Repeat,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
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
import { CardsCarousel } from "@/components/cards/cards-carousel";
import { PageHeader } from "@/components/layout/page-header";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import {
  AnimatedCheckIcon,
  AnimatedSwitch,
  AnimatedTabBar,
  CollapsibleSection,
  DirectionalSlide,
  FloatingToast,
  MotionSheet,
} from "@/components/motion/primitives";
import { MoneyValue, usePrivacy } from "@/components/privacy/privacy-provider";
import { EmptyState } from "@/components/ui/empty-state";
import {
  isCreditCardPaymentMethod,
  isNeutralForBudgetTotals,
  PAYMENT_METHOD_OPTIONS,
  type FormPaymentMethod,
} from "@/lib/finance/accounts";
import { CategoryBadge, CategoryIcon } from "@/lib/finance/category-icons";
import {
  computeStatementMonth,
  formatStatementMonthPt,
  isCardSubscriptionTx,
  isIncludedInManualStatementTx,
  isManualCardStatementTx,
  isPixCreditTx,
  stripCardMetaTags,
} from "@/lib/finance/credit-cards";
import {
  addYearMonths,
  calculatePreviousMonthsCarryoverCents,
  parseYearMonth,
} from "@/lib/finance/forecast";
import { isAnyModalOpen } from "@/lib/hooks/use-body-scroll-lock";
import { suggestCategoryLocally } from "@/lib/finance/monthly-summary";
import {
  buildEffectivePayEvents,
  isUnconfirmedPastExpectedEvent,
} from "@/lib/finance/pay-cycles";
import { mapPayScheduleRowToResolved } from "@/lib/supabase/pay-schedule-mapper";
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
import { Button, type ButtonFeedbackState } from "@/components/ui/button";
import { CustomSelect } from "@/components/ui/custom-select";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { MonthPicker } from "@/components/ui/month-picker";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { sumCents } from "@/lib/finance/money";
import { DURATION, EASE_ENTER, EASE_EXIT } from "@/lib/motion";
import {
  countActiveTransactionFilters,
  getPeriodBalanceLabel,
} from "@/lib/transactions/filter-helpers";
import type {
  AccountRow,
  CategoryRow,
  CreditCardRow,
  CreditCardStatementRow,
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
  initialMonth?: string;
  initialCategoryId?: string;
  openNewOnMount?: boolean;
  categories: CategoryRow[];
  accounts?: AccountRow[];
  creditCards: CreditCardRow[];
  creditCardStatements?: CreditCardStatementRow[];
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

export function TransactionsManager({
  planId,
  initialBalanceCents = 0,
  initialBalanceDate,
  todayIso,
  initialMonth,
  initialCategoryId,
  openNewOnMount = false,
  categories,
  accounts = [],
  creditCards,
  creditCardStatements = [],
  transactions,
  trashedTransactions,
  paySchedules = [],
  payEvents = [],
  holidays = [],
  canUndo,
  canRedo,
}: TransactionsManagerProps) {
  const { formatMoney } = usePrivacy();
  const reducedMotion = useAppReducedMotion();
  const [view, setView] = useState<"active" | "trash">("active");
  const [monthFilter, setMonthFilter] = useState<string>(
    initialMonth ?? todayIso.slice(0, 7),
  );
  const [monthDir, setMonthDir] = useState<1 | -1 | 0>(0);

  function changeMonth(nextYm: string, explicitDir?: 1 | -1 | 0) {
    if (explicitDir !== undefined) {
      setMonthDir(explicitDir);
    } else if (nextYm && monthFilter) {
      setMonthDir(nextYm > monthFilter ? 1 : nextYm < monthFilter ? -1 : 0);
    } else {
      setMonthDir(0);
    }
    setMonthFilter(nextYm);
  }
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionRow["type"]>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "paid" | "pending">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>(
    initialCategoryId ?? "all",
  );
  const [mandatoryOnly, setMandatoryOnly] = useState(false);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCategoryId, setBulkCategoryId] = useState("");

  const [showModal, setShowModal] = useState(openNewOnMount);
  const [editingTx, setEditingTx] = useState<TransactionRow | null>(null);
  const [repeatingTx, setRepeatingTx] = useState<TransactionRow | null>(null);
  const [modalDescDraft, setModalDescDraft] = useState("");
  const [modalCategoryId, setModalCategoryId] = useState("");
  const [editSeriesScope, setEditSeriesScope] = useState<
    "single" | "this_and_following" | "all"
  >("single");
  const [deletingSeriesTx, setDeletingSeriesTx] =
    useState<TransactionRow | null>(null);
  const [lastDeletingSeriesTx, setLastDeletingSeriesTx] =
    useState<TransactionRow | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<ButtonFeedbackState>("idle");
  const [swipePreview, setSwipePreview] = useState<{
    key: string;
    dx: number;
  } | null>(null);
  const [justToggledTxId, setJustToggledTxId] = useState<string | null>(null);
  const [txType, setTxType] = useState<TransactionRow["type"]>("expense");
  const [modalPaymentMethod, setModalPaymentMethod] =
    useState<FormPaymentMethod>("pix");
  const [modalCreditCardId, setModalCreditCardId] = useState("");
  const [modalAccountId, setModalAccountId] = useState("");
  const [modalDate, setModalDate] = useState(todayIso);
  const [modalIsCardSub, setModalIsCardSub] = useState(false);
  const [modalBillingDay, setModalBillingDay] = useState("");
  const [modalIncludedInManual, setModalIncludedInManual] = useState(false);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceOccurrencesInput, setRecurrenceOccurrencesInput] = useState("12");
  const [isCltPayrollLoan, setIsCltPayrollLoan] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [showFiltersSheet, setShowFiltersSheet] = useState(false);
  const [showIncomeSheet, setShowIncomeSheet] = useState(false);
  const [includePreviousBalance, setIncludePreviousBalance] = useState(true);

  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    text: string;
    canUndoToast?: boolean;
  } | null>(null);
  const [isMutating, startMutation] = useTransition();
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const touchGestureRef = useRef<{
    x: number;
    y: number;
    txId: string | null;
    groupKey: string;
    longPressed: boolean;
  } | null>(null);

  const showCheckboxes = selectionMode || selectedIds.length > 0;

  function resolveInitialPaymentMethod(tx: TransactionRow): FormPaymentMethod {
    if (tx.type === "expense" && (tx.credit_card_id || tx.payment_method === "credit")) {
      return isPixCreditTx(tx) ? "pix_credit" : "credit";
    }
    if (
      !tx.payment_method ||
      tx.payment_method === "transfer" ||
      tx.payment_method === "credit"
    ) {
      return "pix";
    }
    return tx.payment_method;
  }

  const selectedModalCard = useMemo(
    () => creditCards.find((c) => c.id === modalCreditCardId) ?? null,
    [creditCards, modalCreditCardId],
  );

  const isCardPaymentSelected =
    txType === "expense" && isCreditCardPaymentMethod(modalPaymentMethod);

  const predictedStatementMonth = useMemo(() => {
    if (!isCardPaymentSelected || !selectedModalCard) return null;
    if (editingTx && isManualCardStatementTx(editingTx) && editingTx.statement_month) {
      return editingTx.statement_month;
    }
    let refDate = /^\d{4}-\d{2}-\d{2}$/.test(modalDate) ? modalDate : todayIso;
    const dayNum = Number(modalBillingDay);
    if (modalIsCardSub && Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 31) {
      const [y, m] = refDate.split("-").map(Number);
      const lastDay = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
      refDate = `${y}-${String(m).padStart(2, "0")}-${String(Math.min(dayNum, lastDay)).padStart(2, "0")}`;
    }
    return computeStatementMonth(
      refDate,
      selectedModalCard.closing_day,
      selectedModalCard.due_day,
    );
  }, [
    isCardPaymentSelected,
    selectedModalCard,
    editingTx,
    modalDate,
    todayIso,
    modalIsCardSub,
    modalBillingDay,
  ]);

  const matchingManualStatementTx = useMemo(() => {
    if (
      !predictedStatementMonth ||
      !selectedModalCard ||
      (editingTx && isManualCardStatementTx(editingTx))
    ) {
      return null;
    }
    return (
      transactions.find((t) => {
        if (t.id === editingTx?.id) return false;
        if (t.credit_card_id !== selectedModalCard.id) return false;
        if (t.type !== "expense") return false;
        const looksManual =
          isManualCardStatementTx(t) ||
          /^fatura\b/i.test(t.description.trim());
        if (!looksManual) return false;
        const txStMonth = t.statement_month ?? t.date.slice(0, 7);
        return (
          txStMonth === predictedStatementMonth ||
          t.date.slice(0, 7) === predictedStatementMonth
        );
      }) ?? null
    );
  }, [predictedStatementMonth, selectedModalCard, editingTx, transactions]);

  // Sugestão local de categoria (sem IA paga) baseada nas descrições anteriores
  const localCatSuggestion = useMemo(() => {
    if (!showModal || editingTx || modalCategoryId) return null;
    return suggestCategoryLocally({
      description: modalDescDraft,
      type: txType,
      history: transactions.map((t) => ({
        description: t.description,
        categoryId: t.category_id,
        type: t.type,
      })),
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        kind: c.kind,
      })),
    });
  }, [showModal, editingTx, modalCategoryId, modalDescDraft, txType, transactions, categories]);

  function openNewTransactionModal() {
    setEditingTx(null);
    setRepeatingTx(null);
    setTxType("expense");
    setModalDescDraft("");
    setModalCategoryId("");
    setModalPaymentMethod("pix");
    setModalCreditCardId("");
    setModalAccountId("");
    setModalDate(todayIso);
    setModalIsCardSub(false);
    setModalBillingDay("");
    setModalIncludedInManual(false);
    setEditSeriesScope("single");
    setIsCltPayrollLoan(false);
    setIsRecurring(false);
    setShowModal(true);
  }

  function openEditTransactionModal(tx: TransactionRow) {
    const pm = resolveInitialPaymentMethod(tx);
    const usesCard = tx.type === "expense" && isCreditCardPaymentMethod(pm);
    setEditingTx(tx);
    setRepeatingTx(null);
    setTxType(tx.type);
    setModalDescDraft(tx.description);
    setModalCategoryId(tx.category_id ?? "");
    setModalPaymentMethod(pm);
    setModalCreditCardId(usesCard ? (tx.credit_card_id ?? "") : "");
    setModalAccountId(usesCard ? "" : (tx.account_id ?? ""));
    setModalDate(tx.date);
    setModalIsCardSub(usesCard && isCardSubscriptionTx(tx));
    setModalBillingDay(
      usesCard && isCardSubscriptionTx(tx) ? String(Number(tx.date.slice(8, 10))) : "",
    );
    setModalIncludedInManual(usesCard && isIncludedInManualStatementTx(tx));
    setEditSeriesScope("single");
    setIsCltPayrollLoan(Boolean(tx.is_clt_payroll_loan));
    setIsRecurring(false);
    setShowModal(true);
  }

  function openRepeatTransactionModal(tx: TransactionRow) {
    const pm = resolveInitialPaymentMethod(tx);
    const usesCard = tx.type === "expense" && isCreditCardPaymentMethod(pm);
    setEditingTx(null);
    setRepeatingTx(tx);
    setTxType(tx.type);
    setModalDescDraft(tx.description);
    setModalCategoryId(tx.category_id ?? "");
    setModalPaymentMethod(pm);
    setModalCreditCardId(usesCard ? (tx.credit_card_id ?? "") : "");
    setModalAccountId(usesCard ? "" : (tx.account_id ?? ""));
    setModalDate(todayIso);
    setModalIsCardSub(usesCard && isCardSubscriptionTx(tx));
    setModalBillingDay(
      usesCard && isCardSubscriptionTx(tx) ? String(Number(tx.date.slice(8, 10))) : "",
    );
    setModalIncludedInManual(false);
    setEditSeriesScope("single");
    setIsCltPayrollLoan(Boolean(tx.is_clt_payroll_loan));
    setIsRecurring(false);
    setShowModal(true);
  }

  function handleTxTypeChange(nextType: TransactionRow["type"]) {
    setTxType(nextType);
    if (nextType !== "expense") {
      if (isCreditCardPaymentMethod(modalPaymentMethod)) {
        setModalPaymentMethod("pix");
      }
      setModalCreditCardId("");
      setModalIsCardSub(false);
      setModalBillingDay("");
      setModalIncludedInManual(false);
      setIsCltPayrollLoan(false);
    }
  }

  function handlePaymentMethodChange(nextMethod: FormPaymentMethod) {
    setModalPaymentMethod(nextMethod);
    if (isCreditCardPaymentMethod(nextMethod)) {
      setModalAccountId("");
      if (!modalCreditCardId && creditCards.length === 1) {
        setModalCreditCardId(creditCards[0]!.id);
      }
    } else {
      // Ao mudar para forma fora do cartão de crédito, limpa imediatamente o cartão
      setModalCreditCardId("");
      setModalIsCardSub(false);
      setModalBillingDay("");
      setModalIncludedInManual(false);
    }
  }

  const [, saveAction, isSaving] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    setSaveFeedback("idle");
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
      setSaveFeedback("success");
      window.setTimeout(() => {
        setSaveFeedback("idle");
        setShowModal(false);
        setEditingTx(null);
        setRepeatingTx(null);
        setEditSeriesScope("single");
        setIsRecurring(false);
      }, 280);
    } else {
      setSaveFeedback("error");
      window.setTimeout(() => setSaveFeedback("idle"), 380);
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
      paySchedules.map(mapPayScheduleRowToResolved),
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
      if (isUnconfirmedPastExpectedEvent(ev, todayIso)) return false;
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
        .filter((t) => t.type === "income" && !isNeutralForBudgetTotals(t))
        .map((t) => t.amount_cents),
    );
    const autoIncome = sumCents(automaticIncomeEvents.map((ev) => ev.amountCents));
    const income = manualIncome + autoIncome;
    const expense = sumCents(
      filteredTransactions
        .filter(
          (t) =>
            t.type === "expense" &&
            !t.is_clt_payroll_loan &&
            !isNeutralForBudgetTotals(t),
        )
        .map((t) => t.amount_cents),
    );
    const payrollLoanTotal = sumCents(
      filteredTransactions
        .filter((t) => t.type === "expense" && t.is_clt_payroll_loan)
        .map((t) => t.amount_cents),
    );
    const savings = sumCents(
      filteredTransactions
        .filter((t) => t.type === "savings" && !isNeutralForBudgetTotals(t))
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

  // Saldo acumulado vindo do mês anterior (usado quando o usuário ativa a opção "+ Somar mês anterior")
  const previousMonthCarryCents = useMemo(() => {
    if (!includePreviousBalance || !monthFilter || !/^\d{4}-\d{2}$/.test(monthFilter)) {
      return 0;
    }
    return calculatePreviousMonthsCarryoverCents({
      targetMonth: monthFilter,
      todayIso,
      initialBalanceCents,
      initialBalanceDate: initialBalanceDate ?? `${todayIso.slice(0, 7)}-01`,
      schedules: paySchedules.map(mapPayScheduleRowToResolved),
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
        isNeutralTransferOrCardPayment: isNeutralForBudgetTotals(t),
        installmentTotal: t.installment_total,
      })),
      customHolidays: holidays.map((h) => ({
        date: h.date,
        name: h.name,
        scope: h.scope,
        isRecurringAnnual: h.is_recurring_annual,
      })),
    });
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

  const activeFiltersCount = countActiveTransactionFilters({
    typeFilter,
    statusFilter,
    categoryFilter,
    mandatoryOnly,
  });

  const applyPreviousBalance =
    includePreviousBalance &&
    Boolean(monthFilter) &&
    activeFiltersCount === 0 &&
    !searchQuery.trim();

  const effectiveNetCents = applyPreviousBalance
    ? totals.net + previousMonthCarryCents
    : totals.net;

  const balanceLabel = getPeriodBalanceLabel({
    statusFilter,
    includePreviousBalance: applyPreviousBalance,
    monthFilter,
  });

  function clearAllFilters() {
    setTypeFilter("all");
    setStatusFilter("all");
    setCategoryFilter("all");
    setMandatoryOnly(false);
  }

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
      changeMonth(
        addYearMonths(
          monthFilter && /^\d{4}-\d{2}$/.test(monthFilter)
            ? monthFilter
            : todayIso.slice(0, 7),
          -1,
        ),
        -1,
      );
    const onNextMonth = () =>
      changeMonth(
        addYearMonths(
          monthFilter && /^\d{4}-\d{2}$/.test(monthFilter)
            ? monthFilter
            : todayIso.slice(0, 7),
          1,
        ),
        1,
      );
    const onFocusSearch = () => searchInputRef.current?.focus();
    const onNewItem = () => {
      openNewTransactionModal();
    };
    const onEscape = () => {
      setShowModal(false);
      setShowFiltersSheet(false);
      setShowIncomeSheet(false);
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
      openEditTransactionModal(tx);
    };
    const onDuplicate = () => {
      const tx = activeFocusedTx();
      if (!tx) return;
      openRepeatTransactionModal(tx);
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
        setLastDeletingSeriesTx(tx);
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
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Gastos e Entradas"
        actions={
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isMutating || !canUndo}
              onClick={() => runAction(() => undoLastTransactionAction(planId))}
              className="min-h-10 px-2.5 text-xs sm:px-3"
              title="Desfazer última alteração"
              aria-label="Desfazer última alteração"
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Desfazer</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isMutating || !canRedo}
              onClick={() => runAction(() => redoLastTransactionAction(planId))}
              className="min-h-10 px-2.5 text-xs sm:px-3"
              title="Refazer alteração"
              aria-label="Refazer alteração"
            >
              <Redo2 className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Refazer</span>
            </Button>
            <button
              type="button"
              onClick={() =>
                setView((prev) => (prev === "trash" ? "active" : "trash"))
              }
              aria-label={
                view === "trash"
                  ? "Voltar aos lançamentos"
                  : `Abrir lixeira (${trashedTransactions.length})`
              }
              aria-pressed={view === "trash"}
              title={
                view === "trash"
                  ? "Voltar aos lançamentos"
                  : `Lixeira (${trashedTransactions.length})`
              }
              className={`relative inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                view === "trash"
                  ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:border-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {trashedTransactions.length > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex min-h-4 min-w-4 items-center justify-center rounded-full bg-[var(--danger)] px-1 text-[10px] font-bold leading-none text-white tabular-nums">
                  {trashedTransactions.length > 99
                    ? "99+"
                    : trashedTransactions.length}
                </span>
              )}
            </button>
          </div>
        }
      />

      <FloatingToast
        message={feedback?.text ?? null}
        variant={feedback?.variant ?? "success"}
        onDismiss={() => setFeedback(null)}
        action={
          feedback?.canUndoToast ? (
            <button
              type="button"
              disabled={isMutating}
              onClick={() => runAction(() => undoLastTransactionAction(planId))}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--fg)] shadow-xs hover:bg-[var(--surface-muted)]"
            >
              <Undo2 className="h-3 w-3" aria-hidden="true" />
              Desfazer
            </button>
          ) : undefined
        }
      />

      {view === "active" ? (
        <>
          {/* BARRA LIMPA: MÊS + BUSCA + BOTÃO FILTROS (N) */}
          <section className="space-y-2.5">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              {/* Seletor de mês em linha única — tocar no mês abre Mês atual, Todos os meses e Somar mês anterior */}
              <div className="flex w-full items-center justify-between gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xs lg:w-auto">
                <button
                  type="button"
                  aria-label="Mês anterior"
                  onClick={() =>
                    changeMonth(
                      addYearMonths(
                        monthFilter && /^\d{4}-\d{2}$/.test(monthFilter)
                          ? monthFilter
                          : todayIso.slice(0, 7),
                        -1,
                      ),
                      -1,
                    )
                  }
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>

                <MonthPicker
                  ariaLabel="Escolher mês e opções do período"
                  value={monthFilter}
                  onChange={(ym) => changeMonth(ym)}
                  referenceTodayYm={todayIso.slice(0, 7)}
                  placeholder="Todos os meses"
                  todayLabel="Mês atual"
                  clearLabel="Todos os meses"
                  allowClear={true}
                  hideTriggerClear={true}
                  size="sm"
                  className="min-w-0 flex-1 lg:min-w-[200px]"
                  footerExtra={
                    monthFilter ? (
                      <div className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-xs font-medium text-[var(--fg)]">
                        <span>Somar mês anterior</span>
                        <AnimatedSwitch
                          checked={includePreviousBalance}
                          onToggle={() =>
                            setIncludePreviousBalance((prev) => !prev)
                          }
                          ariaLabel="Somar mês anterior"
                        />
                      </div>
                    ) : undefined
                  }
                />

                <button
                  type="button"
                  aria-label="Próximo mês"
                  onClick={() =>
                    changeMonth(
                      addYearMonths(
                        monthFilter && /^\d{4}-\d{2}$/.test(monthFilter)
                          ? monthFilter
                          : todayIso.slice(0, 7),
                        1,
                      ),
                      1,
                    )
                  }
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Busca + botão Filtros (N) na mesma linha */}
              <div className="flex flex-1 items-center gap-2 lg:max-w-md">
                <div className="relative flex-1">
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
                    placeholder="Buscar descrição ou nota..."
                    className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-10 pr-3 text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowFiltersSheet(true)}
                  aria-haspopup="dialog"
                  aria-expanded={showFiltersSheet}
                  className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                    activeFiltersCount > 0
                      ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:border-[var(--fg-muted)]"
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span>
                    Filtros
                    {activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ""}
                  </span>
                </button>
              </div>
            </div>

            {/* Chips removíveis só quando houver filtros ativos */}
            {activeFiltersCount > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {typeFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setTypeFilter("all")}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--fg)] hover:border-[var(--accent)]"
                  >
                    <span>
                      Tipo:{" "}
                      {typeFilter === "expense"
                        ? "Saídas"
                        : typeFilter === "income"
                          ? "Entradas"
                          : "Guardado"}
                    </span>
                    <X className="h-3 w-3 text-[var(--fg-muted)]" aria-hidden="true" />
                  </button>
                )}
                {statusFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--fg)] hover:border-[var(--accent)]"
                  >
                    <span>
                      Status: {statusFilter === "paid" ? "Pagos" : "Pendentes"}
                    </span>
                    <X className="h-3 w-3 text-[var(--fg-muted)]" aria-hidden="true" />
                  </button>
                )}
                {categoryFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setCategoryFilter("all")}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--fg)] hover:border-[var(--accent)]"
                  >
                    <span>
                      {categoryMap.get(categoryFilter)?.name ?? "Categoria"}
                    </span>
                    <X className="h-3 w-3 text-[var(--fg-muted)]" aria-hidden="true" />
                  </button>
                )}
                {mandatoryOnly && (
                  <button
                    type="button"
                    onClick={() => setMandatoryOnly(false)}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-1 text-[11px] font-semibold text-amber-600 dark:text-amber-300"
                  >
                    <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>Obrigatórios</span>
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="px-1.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:underline"
                >
                  Limpar
                </button>
              </div>
            )}
          </section>

          {/* CARROSSEL DE CARTÕES EM GASTOS (oculto no filtro Entradas) */}
          {typeFilter !== "income" && (
            <CardsCarousel
              planId={planId}
              todayIso={todayIso}
              statementMonth={
                monthFilter && /^\d{4}-\d{2}$/.test(monthFilter)
                  ? monthFilter
                  : todayIso.slice(0, 7)
              }
              creditCards={creditCards}
              accounts={accounts}
              statements={creditCardStatements}
              transactions={transactions}
            />
          )}

          {/* CONTEÚDO DO PERÍODO COM DESLIZAMENTO DIRECIONAL AO TROCAR DE MÊS */}
          <DirectionalSlide
            slideKey={monthFilter || "all"}
            direction={monthDir}
            distance={18}
            className="space-y-4 sm:space-y-5"
          >
          {/* CARD UNIFICADO DE RESUMO (SALDO GRANDE + ENTRADAS / SAÍDAS / GUARDADO) */}
          <section
            aria-label="Resumo do período"
            className={`rounded-2xl border bg-[var(--surface)] p-4 shadow-xs sm:p-5 ${
              effectiveNetCents < 0
                ? "border-rose-500/35"
                : "border-[var(--border)]"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[var(--fg-muted)]">
                  {balanceLabel}
                </p>
                <p
                  className={`mt-1 text-2xl font-extrabold tracking-tight tabular-nums sm:text-3xl ${
                    effectiveNetCents < 0
                      ? "text-[var(--danger)]"
                      : "text-[var(--fg)]"
                  }`}
                >
                  <MoneyValue cents={effectiveNetCents} />
                </p>
              </div>

              {applyPreviousBalance && (
                <button
                  type="button"
                  onClick={() => setIncludePreviousBalance(false)}
                  title="Toque para ver apenas o saldo isolado deste mês"
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)]"
                >
                  <span>+ saldo anterior</span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>

            {applyPreviousBalance ? (
              <p className="mt-1 text-[11px] tabular-nums text-[var(--fg-muted)]">
                Mês anterior: <MoneyValue cents={previousMonthCarryCents} /> · Este mês:{" "}
                <MoneyValue cents={totals.net} />
              </p>
            ) : effectiveNetCents < 0 ? (
              <p className="mt-1 text-[11px] font-medium text-[var(--danger)]">
                Atenção: despesas acima das entradas
              </p>
            ) : null}

            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--border)] pt-3.5 sm:gap-4">
              <button
                type="button"
                onClick={() => setShowIncomeSheet(true)}
                className="group -m-1.5 rounded-xl p-1.5 text-left transition-colors hover:bg-[var(--bg)]"
              >
                <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--fg-muted)] group-hover:text-[var(--fg)]">
                  Entradas
                  <ChevronRight
                    className="h-3.5 w-3.5 text-[var(--fg-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]"
                    aria-hidden="true"
                  />
                </span>
                <span className="mt-0.5 block text-sm font-bold tabular-nums text-[var(--success)] sm:text-base">
                  <MoneyValue cents={totals.income} prefix="+" />
                </span>
              </button>

              <div className="border-l border-[var(--border)] pl-2.5 sm:pl-4">
                <span className="block text-[11px] font-medium text-[var(--fg-muted)]">
                  Saídas
                </span>
                <span className="mt-0.5 block text-sm font-bold tabular-nums text-[var(--danger)] sm:text-base">
                  <MoneyValue cents={totals.expense} prefix="-" />
                </span>
                {totals.payrollLoanTotal > 0 && (
                  <span className="mt-0.5 block text-[10px] tabular-nums text-[var(--fg-muted)]">
                    <MoneyValue cents={totals.payrollLoanTotal} prefix="+" /> folha
                  </span>
                )}
              </div>

              <div className="border-l border-[var(--border)] pl-2.5 sm:pl-4">
                <span className="block text-[11px] font-medium text-[var(--fg-muted)]">
                  Guardado
                </span>
                <span className="mt-0.5 block text-sm font-bold tabular-nums text-[var(--accent)] sm:text-base">
                  <MoneyValue cents={totals.savings} />
                </span>
              </div>
            </div>
          </section>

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
                <CustomSelect
                  ariaLabel="Categoria para edição em massa"
                  size="sm"
                  value={bulkCategoryId}
                  onChange={setBulkCategoryId}
                  className="w-44"
                  options={[
                    { value: "", label: "Categoria..." },
                    ...categories.map((c) => ({
                      value: c.id,
                      label: c.name,
                      dotColor: c.color,
                    })),
                  ]}
                />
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

          {/* LISTA DE LANÇAMENTOS (ACORDEÃO EXPANSÍVEL + LONG-PRESS + GESTOS) */}
          {filteredTransactions.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title="Nenhum lançamento encontrado"
              description="Adicione um lançamento ou ajuste os filtros para ver suas movimentações neste período."
              action={
                <Button
                  type="button"
                  onClick={openNewTransactionModal}
                  className="text-xs"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Novo lançamento
                </Button>
              }
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-xs text-[var(--fg-muted)]">
                {showCheckboxes ? (
                  <div className="flex items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-2 font-medium text-[var(--fg)]">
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
                    <button
                      type="button"
                      onClick={() => {
                        setSelectionMode(false);
                        setSelectedIds([]);
                      }}
                      className="font-semibold text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    >
                      Concluir
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5">
                    <span className="font-medium">
                      {filteredTransactions.length}{" "}
                      {filteredTransactions.length === 1 ? "item" : "itens"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectionMode(true)}
                      className="hidden items-center gap-1 rounded-lg px-2 py-0.5 font-semibold text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)] sm:inline-flex"
                    >
                      <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      Selecionar
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <span className="hidden md:inline text-[11px]">
                    Segure no celular para selecionar · Deslize para pagar ou excluir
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
                <AnimatePresence initial={false}>
                {displayGroups.map((group) => {
                  const isOpen = Boolean(expandedKeys[group.key]);
                  const primary = group.primary;
                  const category = primary.category_id
                    ? categoryMap.get(primary.category_id)
                    : null;
                  const card = primary.credit_card_id
                    ? cardMap.get(primary.credit_card_id)
                    : null;
                  const activeSwipeDx =
                    swipePreview?.key === group.key ? swipePreview.dx : 0;
                  const isRowFlash = justToggledTxId === primary.id;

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

                  function triggerStatusToggle(targetId: string) {
                    setJustToggledTxId(targetId);
                    window.setTimeout(() => setJustToggledTxId(null), 360);
                    startMutation(async () => {
                      const res = await toggleTransactionStatusAction(
                        planId,
                        targetId,
                      );
                      if (res.message) {
                        setFeedback({
                          variant: res.ok ? "success" : "error",
                          text: res.message,
                          canUndoToast: res.ok,
                        });
                      }
                    });
                  }

                  function handleRowTouchStart(e: React.TouchEvent) {
                    if (
                      isAnyModalOpen() ||
                      showModal ||
                      showFiltersSheet ||
                      showIncomeSheet ||
                      Boolean(deletingSeriesTx)
                    ) {
                      return;
                    }
                    const touch = e.touches[0];
                    if (!touch) return;
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                    }
                    touchGestureRef.current = {
                      x: touch.clientX,
                      y: touch.clientY,
                      txId: group.isGroup ? null : primary.id,
                      groupKey: group.key,
                      longPressed: false,
                    };
                    longPressTimerRef.current = window.setTimeout(() => {
                      if (touchGestureRef.current?.groupKey === group.key) {
                        touchGestureRef.current.longPressed = true;
                        setSwipePreview(null);
                        setSelectionMode(true);
                        toggleGroupSelect();
                      }
                    }, 420);
                  }

                  function handleRowTouchMove(e: React.TouchEvent) {
                    if (
                      isAnyModalOpen() ||
                      showModal ||
                      showFiltersSheet ||
                      showIncomeSheet ||
                      Boolean(deletingSeriesTx)
                    ) {
                      touchGestureRef.current = null;
                      setSwipePreview(null);
                      return;
                    }
                    const touch = e.touches[0];
                    const state = touchGestureRef.current;
                    if (!touch || !state) return;
                    const dx = touch.clientX - state.x;
                    const dy = touch.clientY - state.y;
                    if (Math.abs(dx) > 14 || Math.abs(dy) > 14) {
                      if (longPressTimerRef.current) {
                        window.clearTimeout(longPressTimerRef.current);
                        longPressTimerRef.current = null;
                      }
                    }
                    // Mostra ações coloridas ao deslizar horizontalmente um lançamento individual
                    if (
                      !group.isGroup &&
                      !state.longPressed &&
                      Math.abs(dx) > 12 &&
                      Math.abs(dx) > Math.abs(dy) * 1.25
                    ) {
                      const clamped = Math.max(-110, Math.min(110, dx));
                      setSwipePreview({ key: group.key, dx: clamped });
                    }
                  }

                  function handleRowTouchEnd(e: React.TouchEvent) {
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                    const state = touchGestureRef.current;
                    touchGestureRef.current = null;
                    setSwipePreview(null);
                    if (
                      isAnyModalOpen() ||
                      showModal ||
                      showFiltersSheet ||
                      showIncomeSheet ||
                      Boolean(deletingSeriesTx)
                    ) {
                      return;
                    }
                    const touch = e.changedTouches[0];
                    if (!state || !touch || state.longPressed || group.isGroup) {
                      return;
                    }
                    const dx = touch.clientX - state.x;
                    const dy = Math.abs(touch.clientY - state.y);
                    if (Math.abs(dx) >= 72 && dy < 44 && !isMutating) {
                      if (dx > 0) {
                        triggerStatusToggle(primary.id);
                      } else {
                        if (primary.recurrence_id) {
                          setLastDeletingSeriesTx(primary);
                          setDeletingSeriesTx(primary);
                        } else {
                          startMutation(async () => {
                            const res = await softDeleteTransactionAction(
                              planId,
                              primary.id,
                            );
                            if (res.message) {
                              setFeedback({
                                variant: res.ok ? "success" : "error",
                                text: res.message,
                                canUndoToast: res.ok,
                              });
                            }
                          });
                        }
                      }
                    }
                  }

                  return (
                    <motion.li
                      key={group.key}
                      layout={reducedMotion || activeSwipeDx !== 0 ? false : "position"}
                      initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={
                        reducedMotion
                          ? { opacity: 0, transition: { duration: 0.01 } }
                          : {
                              opacity: 0,
                              x: -24,
                              transition: { duration: DURATION.exit, ease: EASE_EXIT },
                            }
                      }
                      transition={{ duration: DURATION.base, ease: EASE_ENTER }}
                      className="relative overflow-hidden bg-[var(--surface)]"
                    >
                      {/* AÇÕES COLORIDAS REVELADAS AO DESLIZAR */}
                      {!group.isGroup && activeSwipeDx !== 0 && (
                        <div
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-0 flex items-center px-5 text-xs font-bold text-white ${
                            activeSwipeDx > 0
                              ? "justify-start bg-emerald-600"
                              : "justify-end bg-rose-600"
                          }`}
                        >
                          {activeSwipeDx > 0 ? (
                            <span className="inline-flex items-center gap-1.5">
                              <CheckCircle2 className="h-4 w-4" />
                              {primary.status === "paid"
                                ? "Marcar pendente"
                                : "Marcar pago"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5">
                              Excluir
                              <Trash2 className="h-4 w-4" />
                            </span>
                          )}
                        </div>
                      )}

                      {/* CABEÇALHO COMPACTO DO GASTO/ENTRADA (CLIQUE ABRE PARA BAIXO) */}
                      <div
                        onTouchStart={handleRowTouchStart}
                        onTouchMove={handleRowTouchMove}
                        onTouchEnd={handleRowTouchEnd}
                        onTouchCancel={() => setSwipePreview(null)}
                        style={{
                          transform:
                            activeSwipeDx !== 0
                              ? `translate3d(${activeSwipeDx}px, 0, 0)`
                              : undefined,
                          transition:
                            activeSwipeDx !== 0
                              ? "none"
                              : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                        }}
                        className={`relative z-10 flex items-center gap-2.5 bg-[var(--surface)] px-3.5 py-3 transition-colors hover:bg-[var(--bg)]/60 sm:px-4 ${
                          groupAllSelected
                            ? "bg-[var(--accent)]/8"
                            : isRowFlash
                              ? "bg-emerald-500/12"
                              : ""
                        }`}
                      >
                        {showCheckboxes && (
                          <input
                            type="checkbox"
                            checked={groupAllSelected}
                            onChange={toggleGroupSelect}
                            aria-label={`Selecionar ${primary.description}`}
                            className="anim-fade h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                          />
                        )}

                        {!group.isGroup && (
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() => triggerStatusToggle(primary.id)}
                            aria-label={
                              primary.status === "paid"
                                ? `Marcar ${primary.description} como pendente`
                                : `Marcar ${primary.description} como pago`
                            }
                            className={`shrink-0 transition-colors ${
                              primary.status === "paid"
                                ? "text-[var(--success)]"
                                : "text-[var(--fg-muted)] hover:text-[var(--accent)]"
                            }`}
                          >
                            <AnimatedCheckIcon
                              checked={primary.status === "paid"}
                              size={20}
                            />
                          </button>
                        )}

                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => {
                            if (showCheckboxes) {
                              toggleGroupSelect();
                            } else {
                              toggleExpandGroup(group.key);
                            }
                          }}
                          className="flex min-w-0 flex-1 items-center justify-between gap-2.5 text-left"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="truncate text-sm font-bold text-[var(--fg)]">
                                {primary.description}
                              </span>
                              {primary.is_mandatory && (
                                <Star
                                  className="h-3 w-3 shrink-0 fill-amber-500 text-amber-500"
                                  aria-label="Obrigatório"
                                />
                              )}
                              {primary.is_clt_payroll_loan && (
                                <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-300">
                                  Folha CLT
                                </span>
                              )}
                              {group.isGroup ? (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--accent)]">
                                  <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                                  {group.paidCount}/{group.items.length}
                                </span>
                              ) : primary.installment_number && primary.installment_total ? (
                                <span className="rounded-full bg-[var(--accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--accent)]">
                                  {primary.installment_number}/{primary.installment_total}
                                </span>
                              ) : null}
                            </div>

                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums text-[var(--fg-muted)]">
                              <span>
                                {group.isGroup
                                  ? `${formatIsoDateBr(primary.date).slice(0, 5)}–${formatIsoDateBr(group.last.date).slice(0, 5)}`
                                  : formatIsoDateBr(primary.date).slice(0, 5)}
                              </span>
                              {category && (
                                <CategoryBadge
                                  name={category.name}
                                  icon={category.icon}
                                  color={category.color}
                                  compact
                                />
                              )}
                              {card && (
                                <span className="truncate max-w-[90px] text-[10px] font-medium text-[var(--accent)]">
                                  {card.name}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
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
                                {formatMoney(
                                  group.isGroup
                                    ? group.totalCents
                                    : primary.amount_cents,
                                  {
                                    prefix:
                                      primary.type === "income" ? "+" : "-",
                                  },
                                )}
                              </span>
                              {group.isGroup && (
                                <span className="block text-[10px] text-[var(--fg-muted)]">
                                  {group.items.length}x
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

                      {/* CONTEÚDO EXPANDIDO PARA BAIXO COM ALTURA ANIMADA */}
                      <CollapsibleSection open={isOpen}>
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
                                    {group.isGroup && showCheckboxes && (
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
                                      className={`mt-0.5 shrink-0 transition-colors ${
                                        tx.status === "paid"
                                          ? "text-[var(--success)]"
                                          : "text-[var(--fg-muted)] hover:text-[var(--accent)]"
                                      }`}
                                    >
                                      <AnimatedCheckIcon
                                        checked={tx.status === "paid"}
                                        size={17}
                                      />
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
                                              ? ` (Fatura de ${formatStatementMonthPt(tx.statement_month)})`
                                              : ""}
                                          </span>
                                        )}
                                        {isPixCreditTx(tx) && (
                                          <span className="rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-600 dark:text-violet-300">
                                            Pix no crédito
                                          </span>
                                        )}
                                        {isCardSubscriptionTx(tx) && (
                                          <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-300">
                                            Assinatura
                                          </span>
                                        )}
                                        {isIncludedInManualStatementTx(tx) && (
                                          <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                            Já na fatura
                                          </span>
                                        )}
                                        {isManualCardStatementTx(tx) && (
                                          <span className="rounded-full bg-[var(--accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                                            Fatura informada
                                          </span>
                                        )}
                                      </div>

                                      {tx.is_clt_payroll_loan &&
                                        (tx.payroll_loan_q1_cents > 0 ||
                                          tx.payroll_loan_q2_cents > 0) && (
                                          <p className="mt-1 text-[11px] tabular-nums text-sky-600 dark:text-sky-300">
                                            Desconto em folha — 1ª quinzena:{" "}
                                            {formatMoney(
                                              tx.payroll_loan_q1_cents,
                                            )}{" "}
                                            · 2ª quinzena:{" "}
                                            {formatMoney(
                                              tx.payroll_loan_q2_cents,
                                            )}
                                          </p>
                                        )}

                                      {stripCardMetaTags(tx.notes) && (
                                        <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                                          Obs.: {stripCardMetaTags(tx.notes)}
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
                                        {formatMoney(tx.amount_cents, {
                                          prefix:
                                            tx.type === "income" ? "+" : "-",
                                        })}
                                      </span>

                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        aria-label={`Repetir ${tx.description}`}
                                        title="Repetir lançamento"
                                        onClick={() => openRepeatTransactionModal(tx)}
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"
                                      >
                                        <CopyPlus
                                          className="h-4 w-4"
                                          aria-hidden="true"
                                        />
                                      </button>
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
                                        onClick={() => openEditTransactionModal(tx)}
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
                                            setLastDeletingSeriesTx(tx);
                                            setDeletingSeriesTx(tx);
                                          } else {
                                            startMutation(async () => {
                                              const res =
                                                await softDeleteTransactionAction(
                                                  planId,
                                                  tx.id,
                                                );
                                              if (res.message) {
                                                setFeedback({
                                                  variant: res.ok
                                                    ? "success"
                                                    : "error",
                                                  text: res.message,
                                                  canUndoToast: res.ok,
                                                });
                                              }
                                            });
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
                      </CollapsibleSection>
                    </motion.li>
                  );
                })}
                </AnimatePresence>
              </ul>
            </div>
          )}
          </DirectionalSlide>
        </>
      ) : (
        /* VISÃO LIXEIRA (ABERTA PELO ÍCONE DO TOPO) */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setView("active")}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--fg)] hover:border-[var(--accent)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Voltar
              </button>
              <span className="text-sm font-bold text-[var(--fg)]">
                Lixeira ({trashedTransactions.length})
              </span>
            </div>

            {trashedTransactions.length > 0 && (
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
                        {formatMoney(tx.amount_cents)}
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
        </div>
      )}

      {/* PAINEL DE FILTROS (DE BAIXO PARA CIMA) */}
      <MotionSheet
        open={showFiltersSheet}
        onClose={() => setShowFiltersSheet(false)}
        ariaLabelledBy="filters-sheet-title"
        maxWidthClass="max-w-md"
      >
        <div className="shrink-0 border-b border-[var(--border)] px-5 pb-3.5 pt-3 sm:px-6 sm:pt-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal
                className="h-4 w-4 text-[var(--accent)]"
                aria-hidden="true"
              />
              <h2
                id="filters-sheet-title"
                className="text-base font-bold text-[var(--fg)]"
              >
                Filtros
                {activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ""}
              </h2>
            </div>
            <button
              type="button"
              aria-label="Fechar filtros"
              onClick={() => setShowFiltersSheet(false)}
              className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

            <div className="panel-scroll-body space-y-5 px-5 py-4 sm:px-6">
              {/* Tipo */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--fg-muted)]">
                  Tipo
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: "all", label: "Todos" },
                      { value: "expense", label: "Saídas" },
                      { value: "income", label: "Entradas" },
                      { value: "savings", label: "Guardado" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setTypeFilter(opt.value)}
                      aria-pressed={typeFilter === opt.value}
                      className={`min-h-10 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        typeFilter === opt.value
                          ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--fg-muted)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Status */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--fg-muted)]">
                  Status
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { value: "all", label: "Todos" },
                      { value: "paid", label: "Pagos" },
                      { value: "pending", label: "Pendentes" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStatusFilter(opt.value)}
                      aria-pressed={statusFilter === opt.value}
                      className={`min-h-10 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        statusFilter === opt.value
                          ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--fg-muted)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Categoria (mesmo estilo em botões/chips que Tipo e Status) */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--fg-muted)]">
                  Categoria
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter("all")}
                    aria-pressed={categoryFilter === "all"}
                    className={`min-h-9 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                      categoryFilter === "all"
                        ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--fg-muted)]"
                    }`}
                  >
                    Todas
                  </button>
                  {categories.map((cat) => {
                    const selected = categoryFilter === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryFilter(cat.id)}
                        aria-pressed={selected}
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
                            : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--fg-muted)]"
                        }`}
                      >
                        <span
                          className="inline-flex h-4 w-4 items-center justify-center rounded-md"
                          style={{
                            backgroundColor: `${cat.color}22`,
                            color: cat.color,
                          }}
                          aria-hidden="true"
                        >
                          <CategoryIcon
                            icon={cat.icon}
                            name={cat.name}
                            className="h-3 w-3"
                          />
                        </span>
                        <span>{cat.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Apenas obrigatórios */}
              <div
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                  mandatoryOnly
                    ? "border-amber-500/50 bg-amber-500/10"
                    : "border-[var(--border)] bg-[var(--bg)]"
                }`}
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-[var(--fg)]">
                  <Star
                    className={`h-4 w-4 ${
                      mandatoryOnly
                        ? "fill-amber-500 text-amber-500"
                        : "text-[var(--fg-muted)]"
                    }`}
                    aria-hidden="true"
                  />
                  Apenas gastos obrigatórios
                </span>
                <AnimatedSwitch
                  checked={mandatoryOnly}
                  onToggle={() => setMandatoryOnly((prev) => !prev)}
                  ariaLabel="Apenas gastos obrigatórios"
                  activeColorClass="bg-amber-500"
                />
              </div>
            </div>

            <div className="shrink-0 flex items-center gap-2.5 border-t border-[var(--border)] px-5 py-3.5 sm:px-6">
              <Button
                type="button"
                variant="outline"
                disabled={activeFiltersCount === 0}
                onClick={clearAllFilters}
                className="flex-1 text-xs"
              >
                Limpar filtros
              </Button>
              <Button
                type="button"
                onClick={() => setShowFiltersSheet(false)}
                className="flex-1 text-xs"
              >
                Ver resultados ({filteredTransactions.length})
              </Button>
            </div>
      </MotionSheet>

      {/* PAINEL DE DETALHES DAS ENTRADAS (ABRE AO TOCAR EM "ENTRADAS ›") */}
      <MotionSheet
        open={showIncomeSheet}
        onClose={() => setShowIncomeSheet(false)}
        ariaLabelledBy="income-sheet-title"
        maxWidthClass="max-w-lg"
      >
        <div className="shrink-0 border-b border-[var(--border)] px-5 pb-3.5 pt-3 sm:px-6 sm:pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-[var(--success)]">
                <Banknote className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="income-sheet-title"
                  className="text-base font-bold text-[var(--fg)]"
                >
                  Detalhes das Entradas
                </h2>
                <p className="text-xs font-semibold tabular-nums text-[var(--success)]">
                  Total no período: {formatMoney(totals.income, { prefix: "+" })}
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Fechar detalhes das entradas"
              onClick={() => setShowIncomeSheet(false)}
              className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

            <div className="panel-scroll-body space-y-4 px-5 py-4 sm:px-6">
              {automaticIncomeEvents.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                      Salário e Renda ({automaticIncomeEvents.length})
                    </p>
                    <Link
                      href="/pagamentos"
                      onClick={() => setShowIncomeSheet(false)}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      Editar em Salário →
                    </Link>
                  </div>
                  <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5">
                    {automaticIncomeEvents.map((ev) => (
                      <li
                        key={ev.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="block truncate font-semibold text-[var(--fg)]">
                            {ev.label}
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--fg-muted)]">
                            <span className="rounded-full bg-[var(--accent)]/12 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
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
                            <span className="tabular-nums">
                              {formatIsoDateBr(ev.adjustedDate)}
                            </span>
                          </span>
                        </div>
                        <span className="shrink-0 font-bold tabular-nums text-[var(--success)]">
                          {formatMoney(ev.amountCents, { prefix: "+" })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-4 text-center text-xs text-[var(--fg-muted)]">
                  Nenhuma entrada automática de salário ou 13º neste filtro.{" "}
                  <Link
                    href="/pagamentos"
                    onClick={() => setShowIncomeSheet(false)}
                    className="font-semibold text-[var(--accent)] underline"
                  >
                    Configurar em Salário
                  </Link>
                </div>
              )}

              {totals.income - totals.autoIncome > 0 && (
                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-[var(--fg)]">
                    Outras entradas lançadas manualmente
                  </span>
                  <span className="font-bold tabular-nums text-[var(--success)]">
                    {formatMoney(totals.income - totals.autoIncome, { prefix: "+" })}
                  </span>
                </div>
              )}
            </div>

            <div className="shrink-0 border-t border-[var(--border)] px-5 py-3.5 sm:px-6">
              <Button
                type="button"
                variant="outline"
                fullWidth
                onClick={() => setShowIncomeSheet(false)}
                className="text-xs"
              >
                Fechar
              </Button>
            </div>
      </MotionSheet>

      {/* MODAL NOVO / EDITAR / REPETIR LANÇAMENTO */}
      <MotionSheet
        open={showModal}
        onClose={() => {
          setShowModal(false);
          setRepeatingTx(null);
        }}
        ariaLabelledBy="tx-modal-title"
        maxWidthClass="max-w-lg"
      >
        <div className="shrink-0 flex items-center justify-between border-b border-[var(--border)] px-5 pb-3.5 pt-3 sm:px-6 sm:pt-5">
          <div>
            <h2 id="tx-modal-title" className="text-lg font-bold text-[var(--fg)]">
              {editingTx
                ? "Editar lançamento"
                : repeatingTx
                  ? "Repetir lançamento"
                  : "Novo lançamento"}
            </h2>
            {repeatingTx && (
              <p className="text-xs text-[var(--fg-muted)]">
                Confira data e valor antes de salvar.
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => {
              setShowModal(false);
              setRepeatingTx(null);
            }}
            className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

            <form
              action={saveAction}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <div className="panel-scroll-body space-y-4 px-5 py-4 sm:px-6">
                <input type="hidden" name="planId" value={planId} />
                {editingTx && (
                  <input
                    type="hidden"
                    name="transactionId"
                    value={editingTx.id}
                  />
                )}

                <div>
                  <AnimatedTabBar
                    layoutId="tx-type-pill"
                    ariaLabel="Tipo de lançamento"
                    activeId={txType}
                    onSelect={handleTxTypeChange}
                    className="bg-[var(--bg)]"
                    items={[
                      { id: "expense", label: "Saída" },
                      { id: "income", label: "Entrada" },
                      { id: "savings", label: "Guardado" },
                    ]}
                  />
                  <input type="hidden" name="type" value={txType} />
                </div>

                <CollapsibleSection open={txType === "income"}>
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
                </CollapsibleSection>

                <div className="space-y-2">
                  <Input
                    name="description"
                    label="Descrição"
                    value={modalDescDraft}
                    onChange={(e) => setModalDescDraft(e.target.value)}
                    placeholder="Ex.: Supermercado, Aluguel, Freela"
                    required
                  />
                  {localCatSuggestion && (
                    <button
                      type="button"
                      onClick={() =>
                        setModalCategoryId(localCatSuggestion.categoryId)
                      }
                      className="anim-fade inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3 py-1 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/15"
                    >
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      <span>
                        Sugestão:{" "}
                        <strong>{localCatSuggestion.categoryName}</strong> (toque
                        para usar)
                      </span>
                    </button>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    key={`tx-amt-${editingTx?.id ?? repeatingTx?.id ?? "new"}`}
                    name="amount"
                    label="Valor (R$)"
                    defaultValue={
                      editingTx
                        ? centsToInput(editingTx.amount_cents)
                        : repeatingTx
                          ? centsToInput(repeatingTx.amount_cents)
                          : ""
                    }
                    placeholder="150,00"
                    required
                  />
                  <DatePicker
                    key={`tx-date-${editingTx?.id ?? repeatingTx?.id ?? "new"}`}
                    name="date"
                    value={modalDate}
                    onChange={setModalDate}
                    label="Data"
                    align="right"
                    required
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <CustomSelect
                    key={`tx-cat-${editingTx?.id ?? repeatingTx?.id ?? "new"}`}
                    id="tx-category"
                    name="categoryId"
                    label="Categoria"
                    value={modalCategoryId}
                    onChange={setModalCategoryId}
                    options={[
                      { value: "", label: "Sem categoria" },
                      ...categories.map((c) => ({
                        value: c.id,
                        label: c.name,
                        dotColor: c.color,
                      })),
                    ]}
                  />

                  <CustomSelect
                    key={`tx-status-${editingTx?.id ?? repeatingTx?.id ?? "new"}`}
                    id="tx-status"
                    name="status"
                    label="Status"
                    defaultValue={editingTx?.status ?? "pending"}
                    align="right"
                    options={[
                      { value: "pending", label: "Pendente", dotColor: "#f59e0b" },
                      { value: "paid", label: "Pago", dotColor: "#10b981" },
                    ]}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <CustomSelect
                    id="tx-payment-method"
                    name="paymentMethod"
                    label="Forma de pagamento"
                    value={modalPaymentMethod}
                    onChange={(val) =>
                      handlePaymentMethodChange(val as FormPaymentMethod)
                    }
                    options={PAYMENT_METHOD_OPTIONS.filter((o) => {
                      if (o.value === "transfer") return false;
                      if (
                        txType !== "expense" &&
                        isCreditCardPaymentMethod(o.value)
                      ) {
                        return false;
                      }
                      if (
                        creditCards.length === 0 &&
                        isCreditCardPaymentMethod(o.value)
                      ) {
                        return false;
                      }
                      return true;
                    }).map((o) => ({
                      value: o.value,
                      label: o.label,
                    }))}
                  />

                  {isCardPaymentSelected ? (
                    <CustomSelect
                      id="tx-card"
                      name="creditCardId"
                      label="Cartão de crédito"
                      value={modalCreditCardId}
                      onChange={setModalCreditCardId}
                      align="right"
                      options={[
                        { value: "", label: "Selecione o cartão..." },
                        ...creditCards.map((card) => ({
                          value: card.id,
                          label: `${card.name} (fecha ${card.closing_day} · vence ${card.due_day})`,
                          dotColor: card.color,
                        })),
                      ]}
                    />
                  ) : (
                    <>
                      <input type="hidden" name="creditCardId" value="" />
                      <CustomSelect
                        id="tx-account"
                        name="accountId"
                        label="Conta de origem"
                        value={modalAccountId}
                        onChange={setModalAccountId}
                        align="right"
                        options={[
                          { value: "", label: "Sem conta específica" },
                          ...accounts
                            .filter((a) => a.is_active)
                            .map((acc) => ({
                              value: acc.id,
                              label: acc.name,
                              dotColor: acc.color,
                            })),
                        ]}
                      />
                    </>
                  )}
                </div>

                {isCardPaymentSelected && (
                  <input type="hidden" name="accountId" value="" />
                )}

                <CollapsibleSection open={isCardPaymentSelected && Boolean(selectedModalCard)}>
                  {selectedModalCard && (
                  <div className="space-y-2.5 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/8 p-3.5 text-xs">
                    {predictedStatementMonth && (
                      <p className="text-[11px] font-medium text-[var(--fg)]">
                        Entra na{" "}
                        <strong className="text-[var(--accent)]">
                          Fatura de {formatStatementMonthPt(predictedStatementMonth)}
                        </strong>{" "}
                        de <strong>{selectedModalCard.name}</strong> (fecha dia{" "}
                        {selectedModalCard.closing_day}, vence dia{" "}
                        {selectedModalCard.due_day}).
                      </p>
                    )}

                    {!(editingTx && isManualCardStatementTx(editingTx)) && (
                      <div className="space-y-2 border-t border-[var(--border)] pt-2.5">
                        <label className="flex cursor-pointer items-start gap-2.5">
                          <input
                            type="checkbox"
                            name="isCardSubscription"
                            checked={modalIsCardSub}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setModalIsCardSub(checked);
                              if (checked && !modalBillingDay) {
                                setModalBillingDay(
                                  String(Number(modalDate.slice(8, 10)) || 1),
                                );
                              }
                            }}
                            className="mt-0.5 h-4 w-4 rounded accent-[var(--accent)]"
                          />
                          <span>
                            <strong className="text-[var(--fg)]">
                              É uma assinatura mensal neste cartão
                            </strong>
                            <span className="block text-[11px] text-[var(--fg-muted)]">
                              Só ocupa limite quando o dia da cobrança chegar;
                              as cobranças futuras ficam como previsão por mês.
                            </span>
                          </span>
                        </label>

                        <CollapsibleSection open={modalIsCardSub}>
                          <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
                            <Input
                              name="subscriptionBillingDay"
                              type="number"
                              min={1}
                              max={31}
                              value={modalBillingDay}
                              onChange={(e) => setModalBillingDay(e.target.value)}
                              label="Dia da cobrança (1 a 31)"
                              placeholder="Ex.: 7"
                              required={modalIsCardSub}
                            />
                            {!editingTx && (
                              <Input
                                name="recurrenceOccurrences"
                                type="number"
                                min={2}
                                max={60}
                                value={recurrenceOccurrencesInput}
                                onChange={(e) =>
                                  setRecurrenceOccurrencesInput(e.target.value)
                                }
                                label="Quantos meses prever?"
                              />
                            )}
                          </div>
                        </CollapsibleSection>
                      </div>
                    )}

                    <CollapsibleSection open={Boolean(matchingManualStatementTx || modalIncludedInManual)}>
                      <div className="rounded-xl border border-amber-500/40 bg-amber-500/12 p-3 text-xs">
                        <label className="flex cursor-pointer items-start gap-2.5">
                          <input
                            type="checkbox"
                            name="includedInManualStatement"
                            checked={modalIncludedInManual}
                            onChange={(e) =>
                              setModalIncludedInManual(e.target.checked)
                            }
                            className="mt-0.5 h-4 w-4 rounded accent-amber-600"
                          />
                          <span>
                            <strong className="text-[var(--fg)]">
                              Esta compra já está incluída na fatura informada de{" "}
                              {predictedStatementMonth
                                ? formatStatementMonthPt(predictedStatementMonth)
                                : "este mês"}
                              {matchingManualStatementTx
                                ? ` (${formatMoney(matchingManualStatementTx.amount_cents)})`
                                : ""}
                              ?
                            </strong>
                            <span className="block text-[11px] text-[var(--fg-muted)]">
                              Marque para manter o histórico da compra sem somar
                              duas vezes no saldo nem no limite do cartão.
                            </span>
                          </span>
                        </label>
                      </div>
                    </CollapsibleSection>
                  </div>
                  )}
                </CollapsibleSection>

                <Input
                  key={`tx-notes-${editingTx?.id ?? repeatingTx?.id ?? "new"}`}
                  name="notes"
                  label="Observação (opcional)"
                  defaultValue={
                    editingTx
                      ? stripCardMetaTags(editingTx.notes)
                      : repeatingTx
                        ? stripCardMetaTags(repeatingTx.notes)
                        : ""
                  }
                  placeholder="Detalhes adicionais"
                />

                <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      key={`tx-mand-${editingTx?.id ?? repeatingTx?.id ?? "new"}`}
                      type="checkbox"
                      name="isMandatory"
                      defaultChecked={
                        editingTx?.is_mandatory ??
                        repeatingTx?.is_mandatory ??
                        false
                      }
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

                      <CollapsibleSection open={isCltPayrollLoan}>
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
                      </CollapsibleSection>
                    </div>
                  )}

                  {!editingTx && !modalIsCardSub && (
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

                  <CollapsibleSection open={!editingTx && !modalIsCardSub && isRecurring}>
                    <div className="mt-2 space-y-2 pt-2">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <CustomSelect
                          name="recurrenceFrequency"
                          label="Frequência"
                          defaultValue="monthly"
                          options={[
                            { value: "monthly", label: "Mensal" },
                            { value: "biweekly", label: "Quinzenal" },
                            { value: "weekly", label: "Semanal" },
                            { value: "yearly", label: "Anual" },
                          ]}
                        />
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
                            {formatStatementMonthPt(
                              addYearMonths(
                                todayIso.slice(0, 7),
                                Math.max(
                                  0,
                                  Number(recurrenceOccurrencesInput) - 1,
                                ),
                              ),
                            )}
                          </strong>
                          ) e agrupadas em um único card expansível na lista.
                        </p>
                      )}
                    </div>
                  </CollapsibleSection>
                </div>
              </div>

              <div className="shrink-0 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5 sm:px-6">
                {editingTx?.recurrence_id && (
                  <CustomSelect
                    ariaLabel="Escopo da edição em série"
                    size="sm"
                    value={editSeriesScope}
                    onChange={(val) =>
                      setEditSeriesScope(
                        val as "single" | "this_and_following" | "all",
                      )
                    }
                    className="mr-auto w-44"
                    options={[
                      { value: "single", label: "Alterar só este" },
                      { value: "this_and_following", label: "Este e os próximos" },
                      { value: "all", label: "Todos da série" },
                    ]}
                  />
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowModal(false);
                    setRepeatingTx(null);
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  loading={isSaving}
                  feedbackState={saveFeedback}
                >
                  {saveFeedback === "success"
                    ? "Salvo"
                    : editingTx
                      ? "Salvar alterações"
                      : "Salvar lançamento"}
                </Button>
              </div>
            </form>
      </MotionSheet>

      {/* MODAL ESCOPO EXCLUSÃO EM SÉRIE */}
      <MotionSheet
        open={Boolean(deletingSeriesTx)}
        onClose={() => setDeletingSeriesTx(null)}
        ariaLabelledBy="series-delete-title"
        align="center"
        maxWidthClass="max-w-sm"
        panelClassName="p-6"
      >
        {(deletingSeriesTx ?? lastDeletingSeriesTx) && (
          <>
            <h2
              id="series-delete-title"
              className="text-base font-bold text-[var(--fg)]"
            >
              Excluir lançamento em série
            </h2>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">
              Escolha quais ocorrências de{" "}
              <strong>{(deletingSeriesTx ?? lastDeletingSeriesTx)!.description}</strong>{" "}
              deseja mover para a lixeira:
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
                    const target = deletingSeriesTx ?? lastDeletingSeriesTx;
                    if (!target) return;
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
          </>
        )}
      </MotionSheet>
    </div>
  );
}
