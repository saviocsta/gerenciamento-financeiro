"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  CalendarDays,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Circle,
  CopyPlus,
  CreditCard,
  ListChecks,
  MoreHorizontal,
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
  Wand2,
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
import { FinancialCalendar } from "@/components/transactions/financial-calendar";
import { QuickEntrySheet } from "@/components/transactions/quick-entry-sheet";
import type { ParsedQuickEntry } from "@/lib/finance/quick-entry-parser";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import {
  AnimatedCheckIcon,
  AnimatedSwitch,
  CollapsibleSection,
  DirectionalSlide,
  FloatingToast,
  MotionPopover,
  MotionSheet,
} from "@/components/motion/primitives";
import { MoneyValue, usePrivacy } from "@/components/privacy/privacy-provider";
import { EmptyState } from "@/components/ui/empty-state";
import {
  filterTransactionsRespectingAccountBalanceDates,
  isCreditCardPaymentMethod,
  isNeutralForBudgetTotals,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_OPTIONS,
  type FormPaymentMethod,
} from "@/lib/finance/accounts";
import { CategoryIcon } from "@/lib/finance/category-icons";
import {
  buildBudgetTransactionsWithCardStatements,
  computeCardStatementSummary,
  computeStatementMonth,
  formatStatementEntryLabel,
  formatStatementMonthPt,
  isCardPurchaseTx,
  isCardSubscriptionTx,
  isIncludedInManualStatementTx,
  isManualCardStatementTx,
  isPixCreditTx,
  pickBestCardForToday,
  resolveTransactionStatementMonth,
  stripCardMetaTags,
} from "@/lib/finance/credit-cards";
import {
  getCardInitials,
  resolveBankSurfaceColor,
} from "@/lib/finance/bank-visuals";
import {
  addYearMonths,
  calculateMonthOpeningBalanceCents,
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
import { DURATION, EASE_ENTER, EASE_EXIT, SPRING_PILL } from "@/lib/motion";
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
  inAccountsTodayCents?: number;
  todayIso: string;
  initialMonth?: string;
  initialCategoryId?: string;
  openNewOnMount?: boolean;
  openTrashOnMount?: boolean;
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
  inAccountsTodayCents,
  todayIso,
  initialMonth,
  initialCategoryId,
  openNewOnMount = false,
  openTrashOnMount = false,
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
  const [view, setView] = useState<"active" | "trash">(
    openTrashOnMount ? "trash" : "active",
  );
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
  const [modalAmountDraft, setModalAmountDraft] = useState("");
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
  const [modalIsMandatory, setModalIsMandatory] = useState(false);
  const [modalNotes, setModalNotes] = useState("");
  const [showNotesField, setShowNotesField] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [displayMode, setDisplayMode] = useState<"list" | "calendar">("list");
  const [showQuickEntry, setShowQuickEntry] = useState(false);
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

  const modalCardSelectorMeta = useMemo(() => {
    if (creditCards.length === 0) {
      return { bestCardId: null as string | null, usagePctByCardId: new Map<string, number>() };
    }
    const txInputs = transactions.map((t) => ({
      id: t.id,
      creditCardId: t.credit_card_id,
      statementMonth: t.statement_month,
      type: t.type,
      amountCents: t.amount_cents,
      date: t.date,
      status: t.status,
      statementPaymentId: t.statement_payment_id,
      notes: t.notes,
    }));
    const stmtInputs = creditCardStatements.map((s) => ({
      id: s.id,
      creditCardId: s.credit_card_id,
      statementMonth: s.statement_month,
      status: s.status,
      paidAmountCents: s.paid_amount_cents,
      paidAt: s.paid_at,
      paidAccountId: s.paid_account_id,
    }));
    const cardInputs = creditCards.map((c) => ({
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

    const best = pickBestCardForToday({
      cards: cardInputs.filter((c) => c.isActive !== false),
      transactions: txInputs,
      statements: stmtInputs,
      referenceDateIso: todayIso,
    });

    const refYm = todayIso.slice(0, 7);
    const usagePctByCardId = new Map<string, number>();
    for (const c of cardInputs) {
      const summary = computeCardStatementSummary(c, refYm, txInputs, {
        referenceDateIso: todayIso,
        statements: stmtInputs,
      });
      usagePctByCardId.set(c.id, summary.limitUsagePct);
    }

    return {
      bestCardId: best?.card.id ?? null,
      usagePctByCardId,
    };
  }, [creditCards, transactions, creditCardStatements, todayIso]);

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

  function openNewTransactionModal(presetDate?: string) {
    setEditingTx(null);
    setRepeatingTx(null);
    setTxType("expense");
    setModalDescDraft("");
    setModalAmountDraft("");
    setModalCategoryId("");
    setModalPaymentMethod("pix");
    setModalCreditCardId("");
    setModalAccountId("");
    setModalDate(
      presetDate && /^\d{4}-\d{2}-\d{2}$/.test(presetDate)
        ? presetDate
        : todayIso,
    );
    setModalIsCardSub(false);
    setModalBillingDay("");
    setModalIncludedInManual(false);
    setEditSeriesScope("single");
    setIsCltPayrollLoan(false);
    setIsRecurring(false);
    setModalIsMandatory(false);
    setModalNotes("");
    setShowNotesField(false);
    setShowModal(true);
  }

  function applyQuickEntryToModal(entry: ParsedQuickEntry) {
    setEditingTx(null);
    setRepeatingTx(null);
    setTxType(entry.type);
    setModalDescDraft(entry.description);
    setModalAmountDraft(
      entry.amountCents ? centsToInput(entry.amountCents) : "",
    );
    setModalCategoryId(entry.categoryId ?? "");
    setModalPaymentMethod(entry.paymentMethod);
    setModalCreditCardId(entry.creditCardId ?? "");
    setModalAccountId(entry.accountId ?? "");
    setModalDate(entry.date);
    setModalIsCardSub(entry.isSubscription);
    setModalBillingDay(
      entry.isSubscription && entry.subscriptionBillingDay
        ? String(entry.subscriptionBillingDay)
        : "",
    );
    setModalIncludedInManual(false);
    setEditSeriesScope("single");
    setIsCltPayrollLoan(false);
    setIsRecurring(
      !entry.isSubscription &&
        Boolean(entry.installmentsCount && entry.installmentsCount >= 2),
    );
    if (entry.installmentsCount && entry.installmentsCount >= 2) {
      setRecurrenceOccurrencesInput(String(entry.installmentsCount));
    }
    setModalIsMandatory(false);
    setModalNotes(entry.notes);
    setShowNotesField(Boolean(entry.notes));
    setShowModal(true);
  }

  function openEditTransactionModal(tx: TransactionRow) {
    const pm = resolveInitialPaymentMethod(tx);
    const usesCard = tx.type === "expense" && isCreditCardPaymentMethod(pm);
    const isSub = tx.type === "expense" && isCardSubscriptionTx(tx);
    const cleanNotes = stripCardMetaTags(tx.notes);
    setEditingTx(tx);
    setRepeatingTx(null);
    setTxType(tx.type);
    setModalDescDraft(tx.description);
    setModalAmountDraft(centsToInput(tx.amount_cents));
    setModalCategoryId(tx.category_id ?? "");
    setModalPaymentMethod(pm);
    setModalCreditCardId(usesCard ? (tx.credit_card_id ?? "") : "");
    setModalAccountId(usesCard ? "" : (tx.account_id ?? ""));
    setModalDate(tx.date);
    setModalIsCardSub(isSub);
    setModalBillingDay(isSub ? String(Number(tx.date.slice(8, 10))) : "");
    setModalIncludedInManual(usesCard && isIncludedInManualStatementTx(tx));
    setEditSeriesScope("single");
    setIsCltPayrollLoan(Boolean(tx.is_clt_payroll_loan));
    setIsRecurring(false);
    setModalIsMandatory(Boolean(tx.is_mandatory));
    setModalNotes(cleanNotes);
    setShowNotesField(Boolean(cleanNotes));
    setShowModal(true);
  }

  function openRepeatTransactionModal(tx: TransactionRow) {
    const pm = resolveInitialPaymentMethod(tx);
    const usesCard = tx.type === "expense" && isCreditCardPaymentMethod(pm);
    const isSub = tx.type === "expense" && isCardSubscriptionTx(tx);
    const cleanNotes = stripCardMetaTags(tx.notes);
    setEditingTx(null);
    setRepeatingTx(tx);
    setTxType(tx.type);
    setModalDescDraft(tx.description);
    setModalAmountDraft(centsToInput(tx.amount_cents));
    setModalCategoryId(tx.category_id ?? "");
    setModalPaymentMethod(pm);
    setModalCreditCardId(usesCard ? (tx.credit_card_id ?? "") : "");
    setModalAccountId(usesCard ? "" : (tx.account_id ?? ""));
    setModalDate(todayIso);
    setModalIsCardSub(isSub);
    setModalBillingDay(isSub ? String(Number(tx.date.slice(8, 10))) : "");
    setModalIncludedInManual(false);
    setEditSeriesScope("single");
    setIsCltPayrollLoan(Boolean(tx.is_clt_payroll_loan));
    setIsRecurring(false);
    setModalIsMandatory(Boolean(tx.is_mandatory));
    setModalNotes(cleanNotes);
    setShowNotesField(Boolean(cleanNotes));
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
      // Ao mudar para forma fora do cartão de crédito, limpa o cartão mantendo opção de assinatura
      setModalCreditCardId("");
      setModalIncludedInManual(false);
    }
  }

  const [saveState, saveAction, isSaving] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    setSaveFeedback("idle");
    let res: ActionResult;
    if (editingTx && editingTx.recurrence_id && editSeriesScope !== "single") {
      const rawBillingDay = Number(fd.get("subscriptionBillingDay"));
      const parsedBillingDay =
        modalIsCardSub &&
        Number.isInteger(rawBillingDay) &&
        rawBillingDay >= 1 &&
        rawBillingDay <= 31
          ? rawBillingDay
          : null;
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
        billingDay: parsedBillingDay,
        isSubscription: modalIsCardSub,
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
  const subscriptionsCategory = useMemo(
    () => categories.find((c) => /assinatura/i.test(c.name)) ?? null,
    [categories],
  );
  const cardMap = useMemo(
    () => new Map(creditCards.map((c) => [c.id, c])),
    [creditCards],
  );
  const paidStatementKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const st of creditCardStatements) {
      if (st.status === "paid") {
        keys.add(`${st.credit_card_id}:${st.statement_month}`);
      }
    }
    return keys;
  }, [creditCardStatements]);

  function isTxCardPurchase(tx: TransactionRow): boolean {
    return isCardPurchaseTx({
      creditCardId: tx.credit_card_id,
      type: tx.type,
      statementPaymentId: tx.statement_payment_id,
      notes: tx.notes,
    });
  }

  function resolveTxStatementMonth(tx: TransactionRow): string | null {
    if (!tx.credit_card_id) return tx.statement_month;
    const card = cardMap.get(tx.credit_card_id);
    if (!card) return tx.statement_month;
    return resolveTransactionStatementMonth(
      {
        statementMonth: tx.statement_month,
        date: tx.date,
        notes: tx.notes,
      },
      { closingDay: card.closing_day, dueDay: card.due_day },
    );
  }

  function isCardTxPaid(tx: TransactionRow): boolean {
    if (tx.status === "paid") return true;
    if (!tx.credit_card_id) return false;
    const ym = resolveTxStatementMonth(tx);
    if (!ym) return false;
    return paidStatementKeys.has(`${tx.credit_card_id}:${ym}`);
  }

  function resolveTxStatementEntryText(
    tx: TransactionRow,
    card: CreditCardRow | null | undefined,
  ): string | null {
    if (!card) return null;
    const ym = resolveTxStatementMonth(tx);
    if (!ym) return null;
    return formatStatementEntryLabel(ym, card.closing_day, card.due_day);
  }

  function getPaymentMethodLabel(
    tx: TransactionRow,
    card: CreditCardRow | null | undefined,
  ): string {
    if (card) {
      return isPixCreditTx(tx)
        ? `Pix no crédito · ${card.name}`
        : `Cartão ${card.name}`;
    }
    return tx.payment_method ? (PAYMENT_METHOD_LABELS[tx.payment_method] ?? "Pix") : "Pix";
  }

  function getSubscriptionRenewalDay(tx: TransactionRow): number {
    return Number(tx.date.slice(8, 10)) || 1;
  }

  const currentModalPaymentLabel = useMemo(() => {
    if (isCardPaymentSelected) {
      if (selectedModalCard) {
        return modalPaymentMethod === "pix_credit"
          ? `Pix no crédito · ${selectedModalCard.name}`
          : `Cartão ${selectedModalCard.name}`;
      }
      return modalPaymentMethod === "pix_credit"
        ? "Pix no crédito"
        : "Cartão de crédito";
    }
    return PAYMENT_METHOD_LABELS[modalPaymentMethod] ?? "Pix";
  }, [isCardPaymentSelected, selectedModalCard, modalPaymentMethod]);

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

  const activeFiltersCount = countActiveTransactionFilters({
    typeFilter,
    statusFilter,
    categoryFilter,
    mandatoryOnly,
  });

  // Faturas consolidadas e lançamentos orçamentários compartilhados entre totais, saldo acumulado e calendário
  const budgetCardsData = useMemo(() => {
    const accountInputs = accounts.map((a) => ({
      id: a.id,
      name: a.name,
      color: a.color,
      initialBalanceCents: a.initial_balance_cents,
      balanceDate: a.balance_date,
      isActive: a.is_active,
      sortOrder: a.sort_order,
    }));
    const effectiveTxs = filterTransactionsRespectingAccountBalanceDates(
      transactions,
      accountInputs,
    );
    return buildBudgetTransactionsWithCardStatements({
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
  }, [accounts, creditCards, transactions, creditCardStatements, todayIso]);

  const useConsolidatedMonthBudgetTotals =
    Boolean(monthFilter) && activeFiltersCount === 0 && !searchQuery.trim();

  const totals = useMemo(() => {
    const manualIncome = sumCents(
      filteredTransactions
        .filter((t) => t.type === "income" && !isNeutralForBudgetTotals(t))
        .map((t) => t.amount_cents),
    );
    const autoIncome = sumCents(automaticIncomeEvents.map((ev) => ev.amountCents));
    const income = manualIncome + autoIncome;
    const expense = useConsolidatedMonthBudgetTotals
      ? sumCents(
          budgetCardsData.budgetTransactions
            .filter(
              (t) =>
                t.date.slice(0, 7) === monthFilter &&
                t.type === "expense" &&
                !t.isCltPayrollLoan &&
                !t.isNeutralTransferOrCardPayment,
            )
            .map((t) => t.amountCents),
        )
      : sumCents(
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
  }, [
    filteredTransactions,
    automaticIncomeEvents,
    useConsolidatedMonthBudgetTotals,
    budgetCardsData.budgetTransactions,
    monthFilter,
  ]);

  // Saldo de abertura do mês (inclui o saldo inicial das contas + saldo acumulado dos meses anteriores)
  const previousMonthCarryCents = useMemo(() => {
    const targetYm =
      monthFilter && /^\d{4}-\d{2}$/.test(monthFilter)
        ? monthFilter
        : todayIso.slice(0, 7);
    if (!includePreviousBalance && displayMode !== "calendar") {
      return 0;
    }
    return calculateMonthOpeningBalanceCents({
      targetMonth: targetYm,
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
      transactions: budgetCardsData.budgetTransactions,
      customHolidays: holidays.map((h) => ({
        date: h.date,
        name: h.name,
        scope: h.scope,
        isRecurringAnnual: h.is_recurring_annual,
      })),
    });
  }, [
    includePreviousBalance,
    displayMode,
    monthFilter,
    initialBalanceCents,
    initialBalanceDate,
    todayIso,
    paySchedules,
    payEvents,
    budgetCardsData.budgetTransactions,
    holidays,
  ]);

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

  // Agrupa lançamentos da mesma série (parcelamentos/empréstimos) em um card acordeão limpo.
  // Assinaturas mensais nunca são colapsadas em "0/2" / "2x" — cada cobrança aparece claramente com sua data fixa.
  const displayGroups = useMemo(() => {
    const groupsMap = new Map<string, TransactionRow[]>();
    for (const tx of filteredTransactions) {
      const key = isCardSubscriptionTx(tx)
        ? `tx:${tx.id}`
        : tx.recurrence_id
          ? `series:${tx.recurrence_id}`
          : `tx:${tx.id}`;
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
    const onToggleTrash = () => {
      setView((prev) => (prev === "trash" ? "active" : "trash"));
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
    window.addEventListener("meubolso:toggle-trash", onToggleTrash);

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
      window.removeEventListener("meubolso:toggle-trash", onToggleTrash);
    };
  });

  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false);

  return (
    <div className="space-y-4">
      {/* Topo compacto somente no desktop (no mobile já está no cabeçalho global com "⋯") */}
      <div className="hidden items-center justify-between gap-3 lg:flex">
        <h1 className="text-[16px] font-medium text-[var(--fg)]">
          Gastos e Entradas
        </h1>

        <div className="relative">
          <button
            type="button"
            onClick={() => setDesktopMoreOpen((prev) => !prev)}
            aria-label="Mais ações"
            aria-haspopup="menu"
            aria-expanded={desktopMoreOpen}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full border-[0.5px] transition-colors ${
              desktopMoreOpen
                ? "border-[var(--accent)]/45 bg-[var(--active-surface)] text-[var(--accent)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:border-[var(--border-strong)]"
            }`}
          >
            <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>

          {desktopMoreOpen && (
            <div
              className="fixed inset-0 z-20"
              aria-hidden="true"
              onClick={() => setDesktopMoreOpen(false)}
            />
          )}

          <MotionPopover
            open={desktopMoreOpen}
            role="menu"
            ariaLabel="Ações de Gastos"
            origin="top"
            className="glass-panel absolute right-0 top-11 z-30 w-48 rounded-[20px] p-1.5 shadow-xl"
          >
            <button
              type="button"
              role="menuitem"
              disabled={isMutating || !canUndo}
              onClick={() => {
                setDesktopMoreOpen(false);
                runAction(() => undoLastTransactionAction(planId));
              }}
              className="flex min-h-10 w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-[14px] font-normal text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)] disabled:opacity-45"
            >
              <Undo2 className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
              <span>Desfazer</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={isMutating || !canRedo}
              onClick={() => {
                setDesktopMoreOpen(false);
                runAction(() => redoLastTransactionAction(planId));
              }}
              className="flex min-h-10 w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-[14px] font-normal text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)] disabled:opacity-45"
            >
              <Redo2 className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
              <span>Refazer</span>
            </button>
            <div className="my-1 border-t-[0.5px] border-[var(--border)]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setDesktopMoreOpen(false);
                setView((prev) => (prev === "trash" ? "active" : "trash"));
              }}
              className="flex min-h-10 w-full items-center justify-between gap-2.5 rounded-full px-3 py-2 text-left text-[14px] font-normal text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
            >
              <span className="inline-flex items-center gap-2.5">
                <Trash2 className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
                <span>{view === "trash" ? "Voltar à lista" : "Lixeira"}</span>
              </span>
              {trashedTransactions.length > 0 && (
                <span className="rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[12px] font-medium text-[var(--accent)] tabular-nums">
                  {trashedTransactions.length}
                </span>
              )}
            </button>
          </MotionPopover>
        </div>
      </div>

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
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface)] px-3 py-1 text-[12px] font-medium text-[var(--fg)] hover:bg-[var(--surface-muted)]"
            >
              <Undo2 className="h-3 w-3" aria-hidden="true" />
              Desfazer
            </button>
          ) : undefined
        }
      />

      {view === "active" ? (
        <>
          {/* SELETOR DE MÊS EM PÍLULA ÚNICA + BUSCA E FILTRO LADO A LADO */}
          <section className="space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {/* Pílula única do mês */}
              <div className="flex w-full items-center justify-between gap-1 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-1 lg:w-auto">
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
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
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
                  borderless={true}
                  size="sm"
                  className="min-w-0 flex-1 lg:min-w-[200px]"
                  footerExtra={
                    monthFilter ? (
                      <div className="flex w-full items-center justify-between gap-2 rounded-full px-2 py-1.5 text-left text-[12px] font-medium text-[var(--fg)]">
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
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Busca, Lançamento rápido e Filtro lado a lado */}
              <div className="flex flex-1 items-center gap-2 lg:max-w-lg">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[var(--fg-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="search"
                    aria-label="Buscar lançamentos"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar..."
                    className="min-h-10 w-full rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] pl-10 pr-4 text-[14px] font-normal text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowQuickEntry(true)}
                  title="Lançar por frase ou print de comprovante"
                  className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border-[0.5px] border-[var(--accent)]/40 bg-[var(--active-surface)] px-3.5 text-[13px] font-medium text-[var(--accent)] transition-opacity hover:brightness-110"
                >
                  <Wand2 className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Rápido</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowFiltersSheet(true)}
                  aria-haspopup="dialog"
                  aria-expanded={showFiltersSheet}
                  className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border-[0.5px] px-3.5 text-[13px] font-medium transition-colors ${
                    activeFiltersCount > 0
                      ? "border-[var(--accent)]/40 bg-[var(--active-surface)] text-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:border-[var(--border-strong)]"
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
              <div className="flex flex-wrap items-center gap-2">
                {typeFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setTypeFilter("all")}
                    className="inline-flex items-center gap-1.5 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-[12px] font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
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
                    className="inline-flex items-center gap-1.5 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-[12px] font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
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
                    className="inline-flex items-center gap-1.5 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-[12px] font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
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
                    className="inline-flex items-center gap-1.5 rounded-full border-[0.5px] border-[var(--accent)]/40 bg-[var(--active-surface)] px-3 py-1 text-[12px] font-medium text-[var(--accent)]"
                  >
                    <span>Obrigatórios</span>
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="px-2 py-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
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
            className="space-y-4"
          >
          {/* CARD UNIFICADO: "Saldo acumulado" em 28px + Entradas / Saídas / Guardado em uma linha */}
          <section
            aria-label="Resumo do período"
            className="mb-card p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                  {balanceLabel}
                </p>
                <p
                  className={`mt-1 text-[28px] font-medium leading-[1.15] tracking-tight tabular-nums ${
                    effectiveNetCents < 0
                      ? "text-[var(--danger)]"
                      : effectiveNetCents > 0
                        ? "text-[var(--success)]"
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
                  className="inline-flex items-center gap-1 rounded-full border-[0.5px] border-[var(--accent)]/35 bg-[var(--active-surface)] px-3 py-1 text-[12px] font-medium text-[var(--accent)]"
                >
                  <span>+ mês anterior</span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>

            {applyPreviousBalance ? (
              <p className="mt-1.5 text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
                {initialBalanceDate?.slice(0, 7) === monthFilter
                  ? "Em conta (saldo inicial)"
                  : "Saldo anterior"}
                : <MoneyValue cents={previousMonthCarryCents} /> · Este mês:{" "}
                <MoneyValue cents={totals.net} />
                {inAccountsTodayCents !== undefined &&
                  accounts.some((a) => a.is_active) &&
                  initialBalanceDate?.slice(0, 7) !== monthFilter && (
                    <>
                      {" · "}Em conta hoje:{" "}
                      <MoneyValue cents={inAccountsTodayCents} />
                    </>
                  )}
              </p>
            ) : effectiveNetCents < 0 ? (
              <p className="mt-1.5 text-[12px] font-normal text-[var(--danger)]">
                Despesas acima das entradas neste período
              </p>
            ) : null}

            <div className="mt-4 grid grid-cols-3 gap-2 border-t-[0.5px] border-[var(--border)] pt-4 sm:gap-4">
              <button
                type="button"
                onClick={() => setShowIncomeSheet(true)}
                className="min-w-0 rounded-xl text-left transition-opacity hover:opacity-85"
              >
                <span className="block text-[12px] font-normal text-[var(--fg-muted)]">
                  Entradas
                </span>
                <span className="mt-1 block truncate text-[14px] font-medium tabular-nums text-[var(--success)]">
                  <MoneyValue cents={totals.income} prefix="+" />
                </span>
              </button>

              <div className="min-w-0 border-l-[0.5px] border-[var(--border)] pl-3 sm:pl-4">
                <span className="block text-[12px] font-normal text-[var(--fg-muted)]">
                  Saídas
                </span>
                <span className="mt-1 block truncate text-[14px] font-medium tabular-nums text-[var(--danger)]">
                  <MoneyValue cents={totals.expense} prefix="-" />
                </span>
                {totals.payrollLoanTotal > 0 && (
                  <span className="mt-0.5 block text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
                    <MoneyValue cents={totals.payrollLoanTotal} prefix="+" /> folha
                  </span>
                )}
              </div>

              <div className="min-w-0 border-l-[0.5px] border-[var(--border)] pl-3 sm:pl-4">
                <span className="block text-[12px] font-normal text-[var(--fg-muted)]">
                  Guardado
                </span>
                <span className="mt-1 block truncate text-[14px] font-medium tabular-nums text-[var(--accent)]">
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

          {/* ALTERNADOR DE VISUALIZAÇÃO: LISTA | CALENDÁRIO */}
          <div className="flex items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Modo de visualização"
              className="inline-grid grid-cols-2 items-center gap-1 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={displayMode === "list"}
                onClick={() => setDisplayMode("list")}
                className={`inline-flex min-h-8 items-center justify-center gap-1.5 rounded-full px-3.5 text-[12px] font-medium transition-colors ${
                  displayMode === "list"
                    ? "bg-[var(--segment-active)] text-[#E8ECF4]"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Lista</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={displayMode === "calendar"}
                onClick={() => {
                  if (!monthFilter || !/^\d{4}-\d{2}$/.test(monthFilter)) {
                    changeMonth(todayIso.slice(0, 7), 0);
                  }
                  setDisplayMode("calendar");
                }}
                className={`inline-flex min-h-8 items-center justify-center gap-1.5 rounded-full px-3.5 text-[12px] font-medium transition-colors ${
                  displayMode === "calendar"
                    ? "bg-[var(--segment-active)] text-[#E8ECF4]"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Calendário</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowQuickEntry(true)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium text-[var(--accent)] hover:underline sm:hidden"
            >
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Lançar por frase / print</span>
            </button>
          </div>

          {/* CALENDÁRIO FINANCEIRO OU LISTA DE LANÇAMENTOS */}
          {displayMode === "calendar" ? (
            <FinancialCalendar
              month={
                monthFilter && /^\d{4}-\d{2}$/.test(monthFilter)
                  ? monthFilter
                  : todayIso.slice(0, 7)
              }
              todayIso={todayIso}
              openingBalanceCents={previousMonthCarryCents}
              transactions={filteredTransactions}
              automaticIncomeEvents={automaticIncomeEvents}
              statementBills={budgetCardsData.statementBills}
              categories={categories}
              creditCards={creditCards}
              onEditTransaction={openEditTransactionModal}
              onNewTransactionForDate={(dateIso) =>
                openNewTransactionModal(dateIso)
              }
            />
          ) : filteredTransactions.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title="Nenhum lançamento encontrado"
              description="Adicione um lançamento ou ajuste os filtros para ver suas movimentações neste período."
              action={
                <Button
                  type="button"
                  onClick={() => openNewTransactionModal()}
                  className="text-xs"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Novo lançamento
                </Button>
              }
            />
          ) : (
            <div className="mb-list-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-[0.5px] border-[var(--border)] px-4 py-3 text-[12px] text-[var(--fg-muted)]">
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
                      className="font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    >
                      Concluir
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5">
                    <span className="text-[15px] font-medium text-[var(--fg)]">
                      Lançamentos
                    </span>
                    <span className="text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
                      {filteredTransactions.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectionMode(true)}
                      className="hidden items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)] sm:inline-flex"
                    >
                      <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      Selecionar
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={toggleExpandAllGroups}
                    className="text-[12px] font-medium text-[var(--accent)] hover:underline"
                  >
                    {allExpanded ? "Recolher" : "Detalhes"}
                  </button>
                </div>
              </div>

              <ul className="divide-y-[0.5px] divide-[var(--border)]">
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
                  const primaryIsCardPurchase = isTxCardPurchase(primary);
                  const primaryIsSubscription = isCardSubscriptionTx(primary);
                  const primaryIsPaid = primaryIsCardPurchase
                    ? isCardTxPaid(primary)
                    : primary.status === "paid";
                  const primarySubDay = getSubscriptionRenewalDay(primary);
                  const primaryPaymentLabel = getPaymentMethodLabel(primary, card);
                  const primaryStatementEntryText = primaryIsCardPurchase
                    ? resolveTxStatementEntryText(primary, card)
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
                    // Compras no cartão não podem ser marcadas como pagas individualmente (somente exclusão à esquerda)
                    if (
                      !group.isGroup &&
                      !state.longPressed &&
                      Math.abs(dx) > 12 &&
                      Math.abs(dx) > Math.abs(dy) * 1.25
                    ) {
                      const maxRight = primaryIsCardPurchase ? 0 : 110;
                      const clamped = Math.max(-110, Math.min(maxRight, dx));
                      setSwipePreview(clamped !== 0 ? { key: group.key, dx: clamped } : null);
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
                        if (!primaryIsCardPurchase) {
                          triggerStatusToggle(primary.id);
                        }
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
                          className={`pointer-events-none absolute inset-0 flex items-center px-5 text-[12px] font-medium text-[#0B1020] ${
                            activeSwipeDx > 0
                              ? "justify-start bg-[var(--success)]"
                              : "justify-end bg-[var(--danger)]"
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

                      {/* LINHA LIMPA DO LANÇAMENTO: ícone 38px/r12, data + categoria, valor e ícone discreto de check */}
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
                        className={`relative z-10 flex items-center gap-3 bg-[var(--surface)] px-4 py-3 transition-colors hover:bg-[var(--surface-muted)]/45 ${
                          groupAllSelected
                            ? "bg-[var(--active-surface)]/70"
                            : isRowFlash
                              ? "bg-[var(--success)]/12"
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
                          className={`flex min-w-0 flex-1 items-center justify-between gap-3 text-left transition-opacity ${
                            !group.isGroup && primaryIsPaid
                              ? "opacity-55"
                              : ""
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[12px]"
                              style={{
                                backgroundColor: `${category?.color ?? (primaryIsSubscription ? "#3FB6A0" : "#8A93A6")}29`,
                                color: category?.color ?? (primaryIsSubscription ? "#3FB6A0" : "#8A93A6"),
                              }}
                              aria-hidden="true"
                            >
                              <CategoryIcon
                                icon={category?.icon ?? (primaryIsSubscription ? "repeat" : undefined)}
                                name={category?.name ?? (primaryIsSubscription ? "Assinaturas" : primary.description)}
                                className="h-[18px] w-[18px]"
                              />
                            </span>

                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`truncate text-[14px] font-medium text-[var(--fg)] ${
                                    !group.isGroup && primaryIsPaid
                                      ? "line-through"
                                      : ""
                                  }`}
                                >
                                  {primary.description}
                                </span>
                                {primary.is_clt_payroll_loan && (
                                  <span className="shrink-0 rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[11px] font-normal text-[var(--accent)]">
                                    Folha
                                  </span>
                                )}
                                {primaryIsSubscription ? (
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[11px] font-normal tabular-nums text-[var(--accent)]">
                                    <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                                    Assinatura · todo dia {primarySubDay}
                                  </span>
                                ) : group.isGroup ? (
                                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[11px] font-normal tabular-nums text-[var(--accent)]">
                                    <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                                    {group.paidCount}/{group.items.length}
                                  </span>
                                ) : primary.installment_number && primary.installment_total ? (
                                  <span className="shrink-0 rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[11px] font-normal tabular-nums text-[var(--accent)]">
                                    {primary.installment_number}/{primary.installment_total}
                                  </span>
                                ) : null}
                              </div>

                              <p className="mt-0.5 truncate text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
                                {group.isGroup
                                  ? `${formatIsoDateBr(primary.date).slice(0, 5)}–${formatIsoDateBr(group.last.date).slice(0, 5)}`
                                  : formatIsoDateBr(primary.date).slice(0, 5)}
                                {" · "}
                                {category?.name ?? (primaryIsSubscription ? "Assinaturas" : "Sem categoria")}
                                {primaryIsSubscription
                                  ? ` · ${primaryPaymentLabel}`
                                  : card
                                    ? ` · ${card.name}`
                                    : ""}
                              </p>

                              {!group.isGroup && primaryStatementEntryText && (
                                <p className="mt-0.5 truncate text-[11px] font-normal tabular-nums text-[var(--fg-muted)]/90">
                                  {primaryStatementEntryText}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0 text-right">
                            <span
                              className={`block text-[14px] font-medium tabular-nums ${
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
                            {group.isGroup && !primaryIsSubscription && (
                              <span className="block text-[12px] font-normal text-[var(--fg-muted)]">
                                {group.items.length}x
                              </span>
                            )}
                            {!group.isGroup && primaryIsCardPurchase && (
                              <span
                                className={`mt-0.5 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                  primaryIsPaid
                                    ? "bg-[var(--success)]/15 text-[var(--success)]"
                                    : "bg-[var(--active-surface)] text-[var(--accent)]"
                                }`}
                              >
                                {primaryIsPaid ? "Paga" : "No cartão"}
                              </span>
                            )}
                          </div>
                        </button>

                        {!group.isGroup && !primaryIsCardPurchase && (
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() => triggerStatusToggle(primary.id)}
                            aria-label={
                              primary.status === "paid"
                                ? `Marcar ${primary.description} como pendente`
                                : `Marcar ${primary.description} como pago`
                            }
                            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
                              primary.status === "paid"
                                ? "text-[var(--success)]"
                                : "text-[var(--fg-muted)] hover:text-[var(--success)]"
                            }`}
                          >
                            {primary.status === "paid" ? (
                              <AnimatedCheckIcon checked size={18} />
                            ) : (
                              <Circle
                                className="h-[18px] w-[18px]"
                                strokeWidth={1.6}
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        )}
                      </div>

                      {/* CONTEÚDO EXPANDIDO PARA BAIXO COM ALTURA ANIMADA */}
                      <CollapsibleSection open={isOpen}>
                        <div className="border-t-[0.5px] border-[var(--border)] bg-[var(--bg)]/55 px-4 py-3">
                          <ul className="divide-y-[0.5px] divide-[var(--border)]">
                            {group.items.map((tx) => {
                              const txCat = tx.category_id
                                ? categoryMap.get(tx.category_id)
                                : null;
                              const txCard = tx.credit_card_id
                                ? cardMap.get(tx.credit_card_id)
                                : null;
                              const txIsCardPurchase = isTxCardPurchase(tx);
                              const txIsSubscription = isCardSubscriptionTx(tx);
                              const txIsPaid = txIsCardPurchase
                                ? isCardTxPaid(tx)
                                : tx.status === "paid";
                              const txSubDay = getSubscriptionRenewalDay(tx);
                              const txPaymentLabel = getPaymentMethodLabel(tx, txCard);
                              const txStatementEntryText = resolveTxStatementEntryText(
                                tx,
                                txCard,
                              );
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

                                    {!txIsCardPurchase && (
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
                                            : "text-[var(--fg-muted)] hover:text-[var(--success)]"
                                        }`}
                                      >
                                        {tx.status === "paid" ? (
                                          <AnimatedCheckIcon checked size={17} />
                                        ) : (
                                          <Circle
                                            className="h-[17px] w-[17px]"
                                            strokeWidth={1.6}
                                            aria-hidden="true"
                                          />
                                        )}
                                      </button>
                                    )}

                                    <div className="min-w-0 text-[12px]">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-medium tabular-nums text-[var(--fg)]">
                                          {formatIsoDateBr(tx.date)}
                                        </span>
                                        {!txIsSubscription &&
                                          tx.installment_number &&
                                          tx.installment_total && (
                                            <span className="rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[11px] font-normal tabular-nums text-[var(--accent)]">
                                              Parcela {tx.installment_number}/
                                              {tx.installment_total}
                                            </span>
                                          )}
                                        <span
                                          className={`font-medium ${
                                            txIsPaid
                                              ? "text-[var(--success)]"
                                              : txIsCardPurchase
                                                ? "text-[var(--accent)]"
                                                : "text-[var(--fg-muted)]"
                                          }`}
                                        >
                                          {txIsCardPurchase
                                            ? txIsPaid
                                              ? "Paga"
                                              : "No cartão"
                                            : tx.status === "paid"
                                              ? "Pago"
                                              : "Pendente"}
                                        </span>
                                        {(txCat || txIsSubscription) && (
                                          <span className="inline-flex items-center gap-1 text-[var(--fg-muted)]">
                                            <span
                                              className="h-2 w-2 rounded-full"
                                              style={{
                                                backgroundColor:
                                                  txCat?.color ?? "#3FB6A0",
                                              }}
                                            />
                                            {txCat?.name ?? "Assinaturas"}
                                          </span>
                                        )}
                                        {txCard && (
                                          <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                                            <CreditCard
                                              className="h-3 w-3 shrink-0"
                                              aria-hidden="true"
                                            />
                                            {txCard.name}
                                            {txStatementEntryText
                                              ? ` · ${txStatementEntryText}`
                                              : ""}
                                          </span>
                                        )}
                                        {isPixCreditTx(tx) && (
                                          <span className="rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[11px] font-normal text-[var(--accent)]">
                                            Pix no crédito
                                          </span>
                                        )}
                                        {txIsSubscription && (
                                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[11px] font-normal text-[var(--accent)]">
                                            <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                                            Assinatura · todo dia {txSubDay}
                                          </span>
                                        )}
                                        {isIncludedInManualStatementTx(tx) && (
                                          <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-normal text-[var(--fg-muted)]">
                                            Já na fatura
                                          </span>
                                        )}
                                        {isManualCardStatementTx(tx) && (
                                          <span className="rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[11px] font-normal text-[var(--accent)]">
                                            Fatura informada
                                          </span>
                                        )}
                                      </div>

                                      {txIsSubscription && (
                                        <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                                          Categoria:{" "}
                                          <span className="font-medium text-[var(--fg)]">
                                            {txCat?.name ?? "Assinaturas"}
                                          </span>
                                          {" · "}Pagamento:{" "}
                                          <span className="font-medium text-[var(--fg)]">
                                            {txPaymentLabel}
                                          </span>
                                          {" · "}Renova todo dia{" "}
                                          <span className="font-medium text-[var(--fg)]">
                                            {txSubDay}
                                          </span>
                                        </p>
                                      )}

                                      {tx.is_clt_payroll_loan &&
                                        (tx.payroll_loan_q1_cents > 0 ||
                                          tx.payroll_loan_q2_cents > 0) && (
                                          <p className="mt-1 text-[12px] tabular-nums text-[var(--fg-muted)]">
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
                                        <p className="mt-1 text-[12px] text-[var(--fg-muted)]">
                                          Obs.: {stripCardMetaTags(tx.notes)}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                                      <span
                                        className={`text-[14px] font-medium tabular-nums ${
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
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"
                                      >
                                        <CopyPlus
                                          className="h-4 w-4"
                                          aria-hidden="true"
                                        />
                                      </button>
                                      <button
                                        type="button"
                                        aria-label={`Editar ${tx.description}`}
                                        onClick={() => openEditTransactionModal(tx)}
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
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
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--danger)] hover:bg-[var(--surface-muted)]"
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
        /* VISÃO LIXEIRA (ABERTA PELO MENU "⋯") */
        <div className="space-y-3">
          <div className="mb-list-card flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setView("active")}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[12px] font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Voltar
              </button>
              <span className="text-[15px] font-medium text-[var(--fg)]">
                Lixeira ({trashedTransactions.length})
              </span>
            </div>

            {trashedTransactions.length > 0 && (
              <Button
                type="button"
                variant="danger"
                disabled={isMutating}
                onClick={() => runAction(() => emptyTrashAction(planId))}
                className="min-h-9 px-3.5 py-1.5 text-[12px]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Esvaziar lixeira
              </Button>
            )}
          </div>

          <div className="mb-list-card overflow-hidden">
            {trashedTransactions.length === 0 ? (
              <p className="p-8 text-center text-[14px] text-[var(--fg-muted)]">
                A lixeira está vazia.
              </p>
            ) : (
              <ul className="divide-y-[0.5px] divide-[var(--border)]">
                {trashedTransactions.map((tx) => (
                  <li
                    key={tx.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-[14px] font-medium text-[var(--fg)]">
                        {tx.description}
                      </p>
                      <p className="text-[12px] tabular-nums text-[var(--fg-muted)]">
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
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2.5 pt-1 sm:px-5 sm:pt-2">
          <h2
            id="filters-sheet-title"
            className="text-[16px] font-medium text-[var(--fg)]"
          >
            Filtros
            {activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ""}
          </h2>
          <button
            type="button"
            aria-label="Fechar filtros"
            onClick={() => setShowFiltersSheet(false)}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="panel-scroll-body space-y-4 px-4 pb-4 pt-1 sm:px-5">
          {/* Tipo — seletor segmentado em uma linha (4 opções) */}
          <div className="space-y-1.5">
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Tipo
            </p>
            <div
              role="radiogroup"
              aria-label="Filtrar por tipo"
              className="relative grid grid-cols-4 items-center gap-1 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-1"
            >
              {(
                [
                  { value: "all", label: "Todos" },
                  { value: "expense", label: "Saídas" },
                  { value: "income", label: "Entradas" },
                  { value: "savings", label: "Guardado" },
                ] as const
              ).map((opt) => {
                const active = typeFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setTypeFilter(opt.value)}
                    className={`relative z-10 flex min-h-8 items-center justify-center rounded-full px-1.5 py-1.5 text-[12px] font-medium transition-colors sm:text-[13px] ${
                      active
                        ? "text-[#E8ECF4]"
                        : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="filter-type-pill"
                        transition={
                          reducedMotion ? { duration: 0.01 } : SPRING_PILL
                        }
                        className="absolute inset-0 -z-10 rounded-full bg-[var(--segment-active)]"
                      />
                    )}
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Status — seletor segmentado em uma linha (3 opções) */}
          <div className="space-y-1.5">
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Status
            </p>
            <div
              role="radiogroup"
              aria-label="Filtrar por status"
              className="relative grid grid-cols-3 items-center gap-1 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-1"
            >
              {(
                [
                  { value: "all", label: "Todos" },
                  { value: "paid", label: "Pagos" },
                  { value: "pending", label: "Pendentes" },
                ] as const
              ).map((opt) => {
                const active = statusFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setStatusFilter(opt.value)}
                    className={`relative z-10 flex min-h-8 items-center justify-center rounded-full px-2 py-1.5 text-[13px] font-medium transition-colors ${
                      active
                        ? "text-[#E8ECF4]"
                        : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="filter-status-pill"
                        transition={
                          reducedMotion ? { duration: 0.01 } : SPRING_PILL
                        }
                        className="absolute inset-0 -z-10 rounded-full bg-[var(--segment-active)]"
                      />
                    )}
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Categoria — chips pequenos com bolinha na cor da categoria */}
          <div className="space-y-1.5">
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Categoria
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCategoryFilter("all")}
                aria-pressed={categoryFilter === "all"}
                className={`inline-flex h-8 items-center rounded-full px-3 text-[12px] transition-colors ${
                  categoryFilter === "all"
                    ? "border-[0.5px] border-[var(--accent)]/40 bg-[var(--segment-active)] font-medium text-[#E8ECF4]"
                    : "border-[0.5px] border-[var(--border)] bg-[var(--surface)] font-normal text-[var(--fg)] hover:border-[var(--border-strong)]"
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
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] transition-colors ${
                      selected
                        ? "border border-[var(--accent)] bg-[var(--active-surface)] font-medium text-[var(--accent)]"
                        : "border-[0.5px] border-[var(--border)] bg-[var(--surface)] font-normal text-[var(--fg)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: cat.color }}
                      aria-hidden="true"
                    />
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Apenas gastos obrigatórios — linha com estrela e interruptor */}
          <div className="flex w-full items-center justify-between gap-3 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 py-3">
            <span className="inline-flex min-w-0 items-center gap-2.5">
              <Star
                className={`h-4 w-4 shrink-0 transition-colors ${
                  mandatoryOnly
                    ? "fill-[var(--accent)] text-[var(--accent)]"
                    : "text-[var(--fg-muted)]"
                }`}
                aria-hidden="true"
              />
              <span className="text-[14px] font-normal text-[var(--fg)]">
                Apenas gastos obrigatórios
              </span>
            </span>
            <AnimatedSwitch
              checked={mandatoryOnly}
              onToggle={() => setMandatoryOnly((prev) => !prev)}
              ariaLabel="Apenas gastos obrigatórios"
              activeColorClass="bg-[var(--fab-bg)]"
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-3 sm:px-5">
          <Button
            type="button"
            variant="outline"
            disabled={activeFiltersCount === 0}
            onClick={clearAllFilters}
            className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
          >
            Limpar
          </Button>
          <Button
            type="button"
            onClick={() => setShowFiltersSheet(false)}
            className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] hover:brightness-110"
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
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        <div className="flex shrink-0 items-center justify-between px-4 pb-2.5 pt-1 sm:px-5 sm:pt-2">
          <div className="min-w-0">
            <h2
              id="tx-modal-title"
              className="truncate text-[16px] font-medium text-[var(--fg)]"
            >
              {editingTx
                ? "Editar lançamento"
                : repeatingTx
                  ? "Repetir lançamento"
                  : "Novo lançamento"}
            </h2>
            {repeatingTx && (
              <p className="text-[12px] font-normal text-[var(--fg-muted)]">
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
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          action={saveAction}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="panel-scroll-body space-y-2.5 px-4 pb-3 pt-0.5 sm:px-5">
            <input type="hidden" name="planId" value={planId} />
            {editingTx && (
              <input
                type="hidden"
                name="transactionId"
                value={editingTx.id}
              />
            )}

            {/* Seletor segmentado colorido: Saída (vermelho) / Entrada (verde) / Guardado (teal) */}
            <div>
              <div
                role="tablist"
                aria-label="Tipo de lançamento"
                className="relative grid grid-cols-3 items-center gap-1 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-1"
              >
                {(
                  [
                    {
                      id: "expense",
                      label: "Saída",
                      pillClass: "bg-[var(--danger)]/20 border-[0.5px] border-[var(--danger)]/40",
                      activeText: "text-[var(--danger)]",
                    },
                    {
                      id: "income",
                      label: "Entrada",
                      pillClass: "bg-[var(--success)]/18 border-[0.5px] border-[var(--success)]/40",
                      activeText: "text-[var(--success)]",
                    },
                    {
                      id: "savings",
                      label: "Guardado",
                      pillClass: "bg-[var(--segment-active)] border-[0.5px] border-[var(--accent)]/40",
                      activeText: "text-[#E8ECF4]",
                    },
                  ] as const
                ).map((item) => {
                  const active = txType === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleTxTypeChange(item.id)}
                      className={`relative z-10 flex min-h-8 items-center justify-center rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors ${
                        active
                          ? item.activeText
                          : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="tx-type-pill"
                          transition={
                            reducedMotion ? { duration: 0.01 } : SPRING_PILL
                          }
                          className={`absolute inset-0 -z-10 rounded-full ${item.pillClass}`}
                        />
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
              <input type="hidden" name="type" value={txType} />
            </div>

            {/* Campo Valor centralizado em 36px com "R$" na frente */}
            <div className="flex flex-col items-center justify-center py-1">
              <label htmlFor="tx-amount-input" className="sr-only">
                Valor (R$)
              </label>
              <div className="inline-flex items-baseline justify-center gap-1.5 rounded-[16px] px-3 py-1 transition-colors focus-within:bg-[var(--surface)]/70">
                <span
                  aria-hidden="true"
                  className={`text-[18px] font-normal ${
                    txType === "expense"
                      ? "text-[var(--danger)]/75"
                      : txType === "income"
                        ? "text-[var(--success)]/75"
                        : "text-[var(--accent)]/80"
                  }`}
                >
                  R$
                </span>
                <input
                  id="tx-amount-input"
                  name="amount"
                  inputMode="decimal"
                  value={modalAmountDraft}
                  onChange={(e) => setModalAmountDraft(e.target.value)}
                  placeholder="0,00"
                  required
                  className={`w-44 bg-transparent text-center text-[36px] font-medium leading-none tracking-tight tabular-nums placeholder:text-[var(--fg-muted)]/40 focus:outline-none sm:w-52 ${
                    txType === "expense"
                      ? "text-[var(--danger)]"
                      : txType === "income"
                        ? "text-[var(--success)]"
                        : "text-[var(--accent)]"
                  }`}
                />
              </div>
            </div>

            <CollapsibleSection open={txType === "income"}>
              <div className="rounded-[16px] border-[0.5px] border-[var(--accent)]/30 bg-[var(--active-surface)]/70 px-3.5 py-2.5 text-[12px] font-normal text-[var(--fg)]">
                <span className="font-medium text-[var(--accent)]">Dica:</span> seu salário mensal, 13º e férias
                cadastrados em{" "}
                <Link
                  href="/pagamentos"
                  className="font-medium text-[var(--accent)] underline"
                >
                  Salário e Renda
                </Link>{" "}
                já entram automaticamente. Use{" "}
                <span className="font-medium">Entrada</span> aqui apenas para dinheiro avulso extra.
              </div>
            </CollapsibleSection>

            {/* Descrição (largura total) */}
            <div className="space-y-1.5">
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
                  className="anim-fade inline-flex items-center gap-1.5 rounded-full border-[0.5px] border-[var(--accent)]/40 bg-[var(--active-surface)] px-3 py-1 text-[12px] font-normal text-[var(--accent)] transition-colors hover:brightness-110"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>
                    Sugestão:{" "}
                    <span className="font-medium">
                      {localCatSuggestion.categoryName}
                    </span>{" "}
                    (toque para usar)
                  </span>
                </button>
              )}
            </div>

            {/* Data e Categoria lado a lado */}
            <div className="grid grid-cols-2 gap-2.5">
              <DatePicker
                key={`tx-date-${editingTx?.id ?? repeatingTx?.id ?? "new"}`}
                name="date"
                value={modalDate}
                onChange={setModalDate}
                label="Data"
                align="left"
                required
              />
              <CustomSelect
                key={`tx-cat-${editingTx?.id ?? repeatingTx?.id ?? "new"}`}
                id="tx-category"
                name="categoryId"
                label="Categoria"
                value={modalCategoryId}
                onChange={setModalCategoryId}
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

            {/* Status e Pagamento lado a lado */}
            <div className="grid grid-cols-2 gap-2.5">
              {isCardPaymentSelected &&
              !(editingTx && isManualCardStatementTx(editingTx)) ? (
                <div className="space-y-1.5">
                  <span className="block text-[12px] font-normal leading-4 text-[var(--fg-muted)]">
                    Status
                  </span>
                  <input
                    type="hidden"
                    name="status"
                    value={editingTx?.status ?? "pending"}
                  />
                  <div className="flex h-11 items-center gap-2 rounded-[14px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--fg)]">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{
                        backgroundColor:
                          editingTx && isCardTxPaid(editingTx)
                            ? "#4ADE9A"
                            : "#3FB6A0",
                      }}
                    />
                    <span className="truncate">
                      {editingTx && isCardTxPaid(editingTx)
                        ? "Paga (fatura paga)"
                        : "No cartão"}
                    </span>
                  </div>
                </div>
              ) : (
                <CustomSelect
                  key={`tx-status-${editingTx?.id ?? repeatingTx?.id ?? "new"}`}
                  id="tx-status"
                  name="status"
                  label="Status"
                  defaultValue={editingTx?.status ?? "pending"}
                  align="left"
                  options={[
                    { value: "pending", label: "Pendente", dotColor: "#F0A93A" },
                    { value: "paid", label: "Pago", dotColor: "#4ADE9A" },
                  ]}
                />
              )}
              <CustomSelect
                id="tx-payment-method"
                name="paymentMethod"
                label="Pagamento"
                value={modalPaymentMethod}
                onChange={(val) =>
                  handlePaymentMethodChange(val as FormPaymentMethod)
                }
                align="right"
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
            </div>

            {/* Conta de origem (largura total) ou Seletor clicável de Cartão de crédito */}
            {isCardPaymentSelected ? (
              <div className="space-y-1.5">
                <input type="hidden" name="accountId" value="" />
                <input type="hidden" name="creditCardId" value={modalCreditCardId} />
                <span className="block text-[12px] font-normal leading-4 text-[var(--fg-muted)]">
                  Em qual cartão?
                </span>
                <div
                  role="radiogroup"
                  aria-label="Em qual cartão?"
                  className="space-y-2"
                >
                  {creditCards.map((card) => {
                    const selected = modalCreditCardId === card.id;
                    const cardBg = resolveBankSurfaceColor(card.name, card.color);
                    const initials = getCardInitials(card.name);
                    const isBestToday =
                      modalCardSelectorMeta.bestCardId === card.id;
                    const usagePct =
                      modalCardSelectorMeta.usagePctByCardId.get(card.id) ?? 0;
                    const isNearLimit = usagePct > 80;

                    return (
                      <button
                        key={card.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setModalCreditCardId(card.id)}
                        className={`flex w-full items-center gap-3 rounded-[20px] px-3.5 py-2.5 text-left transition-all duration-150 active:scale-[0.99] ${
                          selected
                            ? "border-[1.5px] border-[var(--accent)] bg-[var(--active-surface)]"
                            : "border-[0.5px] border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: cardBg }}
                          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-[13px] font-medium tracking-wide text-white"
                        >
                          {initials}
                        </span>

                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-[14px] font-medium text-[var(--fg)]">
                              {card.name}
                            </span>
                            {isBestToday && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success)]/15 px-2 py-0.5 text-[11px] font-medium text-[var(--success)]">
                                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                                Melhor hoje
                              </span>
                            )}
                            {isNearLimit && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warning)]/15 px-2 py-0.5 text-[11px] font-medium text-[var(--warning)]">
                                <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                Perto do limite
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 block text-[12px] font-normal text-[var(--fg-muted)]">
                            Fecha dia {card.closing_day} · vence dia {card.due_day}
                          </span>
                        </span>

                        {selected ? (
                          <span
                            aria-hidden="true"
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[#0B1020]"
                          >
                            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                          </span>
                        ) : (
                          <span
                            aria-hidden="true"
                            className="h-5 w-5 shrink-0 rounded-full border-[1.5px] border-[var(--fg-muted)]/45"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                {saveState?.fieldErrors?.creditCardId && !modalCreditCardId && (
                  <p
                    role="alert"
                    className="anim-shake text-[12px] font-medium text-[var(--danger)]"
                  >
                    {saveState.fieldErrors.creditCardId}
                  </p>
                )}
              </div>
            ) : (
              <>
                <input type="hidden" name="creditCardId" value="" />
                <CustomSelect
                  id="tx-account"
                  name="accountId"
                  label="Conta de origem"
                  value={modalAccountId}
                  onChange={setModalAccountId}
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

            <CollapsibleSection open={isCardPaymentSelected && Boolean(selectedModalCard)}>
              {selectedModalCard && (
                <div className="space-y-2.5 rounded-[20px] border-[0.5px] border-[var(--accent)]/30 bg-[var(--active-surface)]/55 p-3.5 text-[12px]">
                  {predictedStatementMonth && (
                    <p className="font-normal text-[var(--fg)]">
                      <span className="font-medium text-[var(--accent)]">
                        {formatStatementEntryLabel(
                          predictedStatementMonth,
                          selectedModalCard.closing_day,
                          selectedModalCard.due_day,
                        )}
                      </span>{" "}
                      ({selectedModalCard.name}).
                    </p>
                  )}

                  <CollapsibleSection open={Boolean(matchingManualStatementTx || modalIncludedInManual)}>
                    <div className="rounded-[16px] border-[0.5px] border-[var(--warning)]/40 bg-[var(--warning)]/12 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[12px] font-medium text-[var(--fg)]">
                            Já incluída na fatura informada de{" "}
                            {predictedStatementMonth
                              ? formatStatementMonthPt(predictedStatementMonth)
                              : "este mês"}
                            {matchingManualStatementTx
                              ? ` (${formatMoney(matchingManualStatementTx.amount_cents)})`
                              : ""}
                            ?
                          </p>
                          <p className="mt-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
                            Mantém o histórico sem somar duas vezes no saldo nem no limite.
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          name="includedInManualStatement"
                          checked={modalIncludedInManual}
                          readOnly
                          className="sr-only"
                        />
                        <AnimatedSwitch
                          checked={modalIncludedInManual}
                          ariaLabel="Já incluída na fatura informada"
                          activeColorClass="bg-[var(--warning)]"
                          onToggle={() =>
                            setModalIncludedInManual((prev) => !prev)
                          }
                        />
                      </div>
                    </div>
                  </CollapsibleSection>
                </div>
              )}
            </CollapsibleSection>

            {/* Assinatura mensal (funciona no cartão ou em qualquer outra forma de pagamento) */}
            {txType === "expense" &&
              !(editingTx && isManualCardStatementTx(editingTx)) && (
                <div className="space-y-2.5 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-3.5 text-[12px]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[var(--fg)]">
                        Assinatura mensal
                      </p>
                      <p className="mt-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
                        Renova sempre na data fixa, usa a categoria Assinaturas e mostra forma de pagamento e dia de renovação.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      name="isCardSubscription"
                      checked={modalIsCardSub}
                      readOnly
                      className="sr-only"
                    />
                    <AnimatedSwitch
                      checked={modalIsCardSub}
                      ariaLabel="Assinatura mensal"
                      onToggle={() => {
                        const checked = !modalIsCardSub;
                        setModalIsCardSub(checked);
                        if (checked) {
                          if (!modalBillingDay) {
                            setModalBillingDay(
                              String(Number(modalDate.slice(8, 10)) || 1),
                            );
                          }
                          if (!modalCategoryId && subscriptionsCategory) {
                            setModalCategoryId(subscriptionsCategory.id);
                          }
                        }
                      }}
                    />
                  </div>

                  <CollapsibleSection open={modalIsCardSub}>
                    <div className="space-y-2.5 border-t-[0.5px] border-[var(--border)] pt-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        <Input
                          name="subscriptionBillingDay"
                          type="number"
                          min={1}
                          max={31}
                          value={modalBillingDay}
                          onChange={(e) => setModalBillingDay(e.target.value)}
                          label="Dia de renovação"
                          placeholder="Ex.: 1"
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
                            label="Meses para prever"
                          />
                        )}
                      </div>

                      <div className="rounded-[14px] border-[0.5px] border-[var(--accent)]/30 bg-[var(--active-surface)]/55 px-3 py-2 text-[12px] text-[var(--fg-muted)]">
                        <p className="font-medium text-[var(--fg)]">
                          Assinatura · todo dia{" "}
                          {Number(modalBillingDay) ||
                            Number(modalDate.slice(8, 10)) ||
                            1}
                        </p>
                        <p className="mt-0.5">
                          Categoria:{" "}
                          <span className="font-medium text-[var(--fg)]">
                            {modalCategoryId
                              ? (categoryMap.get(modalCategoryId)?.name ??
                                "Assinaturas")
                              : subscriptionsCategory
                                ? subscriptionsCategory.name
                                : "Assinaturas (criada automaticamente)"}
                          </span>
                          {" · "}Pagamento:{" "}
                          <span className="font-medium text-[var(--fg)]">
                            {currentModalPaymentLabel}
                          </span>
                        </p>
                      </div>
                    </div>
                  </CollapsibleSection>
                </div>
              )}

            {/* Observação escondida atrás do link "+ Adicionar observação" */}
            <div>
              {!showNotesField ? (
                <>
                  <input type="hidden" name="notes" value={modalNotes} />
                  <button
                    type="button"
                    onClick={() => setShowNotesField(true)}
                    className="inline-flex items-center gap-1 py-0.5 text-[12px] font-medium text-[var(--accent)] transition-opacity hover:opacity-85"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Adicionar observação</span>
                  </button>
                </>
              ) : (
                <Input
                  key={`tx-notes-${editingTx?.id ?? repeatingTx?.id ?? "new"}`}
                  name="notes"
                  label="Observação (opcional)"
                  value={modalNotes}
                  onChange={(e) => setModalNotes(e.target.value)}
                  placeholder="Detalhes adicionais"
                />
              )}
            </div>

            {/* Lista de interruptores dentro de um bloco único */}
            <div className="divide-y divide-[var(--border)] rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)]">
              {/* 1. Marcar como obrigatório */}
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <span className="text-[14px] font-normal text-[var(--fg)]">
                  Marcar como obrigatório
                </span>
                <input
                  type="checkbox"
                  name="isMandatory"
                  checked={modalIsMandatory}
                  readOnly
                  className="sr-only"
                />
                <AnimatedSwitch
                  checked={modalIsMandatory}
                  ariaLabel="Marcar como obrigatório"
                  activeColorClass="bg-[var(--fab-bg)]"
                  onToggle={() => setModalIsMandatory((prev) => !prev)}
                />
              </div>

              {/* 2. Empréstimo CLT já descontado */}
              {txType === "expense" && (
                <div className="px-3.5 py-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[14px] font-normal text-[var(--fg)]">
                        Empréstimo CLT já descontado
                      </p>
                      <p className="mt-0.5 text-[12px] font-normal leading-snug text-[var(--fg-muted)]">
                        Fica registrado sem descontar duas vezes do salário líquido.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      name="isCltPayrollLoan"
                      checked={isCltPayrollLoan}
                      readOnly
                      className="sr-only"
                    />
                    <AnimatedSwitch
                      checked={isCltPayrollLoan}
                      ariaLabel="Empréstimo CLT já descontado"
                      activeColorClass="bg-[var(--fab-bg)]"
                      onToggle={() => setIsCltPayrollLoan((prev) => !prev)}
                    />
                  </div>

                  <CollapsibleSection open={isCltPayrollLoan}>
                    <div className="mt-2.5 space-y-2 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3">
                      <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                        Se você recebe por quinzena, informe quanto é descontado em cada uma (opcional):
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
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

              {/* 3. Repetir como recorrente */}
              {!editingTx && !modalIsCardSub && (
                <div className="px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[14px] font-normal text-[var(--fg)]">
                      Repetir como recorrente
                    </span>
                    <input
                      type="checkbox"
                      name="isRecurring"
                      checked={isRecurring}
                      readOnly
                      className="sr-only"
                    />
                    <AnimatedSwitch
                      checked={isRecurring}
                      ariaLabel="Repetir como recorrente"
                      activeColorClass="bg-[var(--fab-bg)]"
                      onToggle={() => setIsRecurring((prev) => !prev)}
                    />
                  </div>

                  <CollapsibleSection open={isRecurring}>
                    <div className="mt-2.5 space-y-2 pt-1">
                      <div className="grid grid-cols-2 gap-2.5">
                        <CustomSelect
                          name="recurrenceFrequency"
                          label="Frequência"
                          defaultValue="monthly"
                          align="left"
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
                          label="Parcelas / meses"
                        />
                      </div>
                      {Number(recurrenceOccurrencesInput) >= 2 && (
                        <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                          Serão criadas{" "}
                          <span className="font-medium text-[var(--fg)]">
                            {Number(recurrenceOccurrencesInput)}
                          </span>{" "}
                          ocorrências (término previsto em{" "}
                          <span className="font-medium text-[var(--fg)]">
                            {formatStatementMonthPt(
                              addYearMonths(
                                todayIso.slice(0, 7),
                                Math.max(
                                  0,
                                  Number(recurrenceOccurrencesInput) - 1,
                                ),
                              ),
                            )}
                          </span>
                          ).
                        </p>
                      )}
                    </div>
                  </CollapsibleSection>
                </div>
              )}
            </div>
          </div>

          {/* Rodapé fixo: botão secundário ~32% à esquerda, botão principal ocupando o restante */}
          <div className="shrink-0 space-y-2 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-3 sm:px-5">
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
                options={[
                  { value: "single", label: "Alterar só este" },
                  { value: "this_and_following", label: "Este e os próximos" },
                  { value: "all", label: "Todos da série" },
                ]}
              />
            )}
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowModal(false);
                  setRepeatingTx(null);
                }}
                className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                loading={isSaving}
                feedbackState={saveFeedback}
                className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] hover:brightness-110"
              >
                {saveFeedback === "success"
                  ? "Salvo"
                  : editingTx
                    ? "Salvar alterações"
                    : "Salvar lançamento"}
              </Button>
            </div>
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

      {/* MODAL LANÇAMENTO RÁPIDO POR FRASE OU COMPROVANTE */}
      <QuickEntrySheet
        open={showQuickEntry}
        onClose={() => setShowQuickEntry(false)}
        planId={planId}
        todayIso={todayIso}
        categories={categories}
        creditCards={creditCards}
        accounts={accounts}
        transactions={transactions}
        onApplyToFullModal={applyQuickEntryToModal}
        onSavedSuccess={(msg) =>
          setFeedback({
            variant: "success",
            text: msg,
            canUndoToast: true,
          })
        }
      />
    </div>
  );
}
