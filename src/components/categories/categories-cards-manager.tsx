"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  GitMerge,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useActionState, useMemo, useState, useTransition } from "react";
import { AccountsManager } from "@/components/accounts/accounts-manager";
import { BankWatermark } from "@/components/cards/bank-watermark";
import { CardDetailModal } from "@/components/cards/card-detail-modal";
import { CreditCardFormModal } from "@/components/cards/credit-card-form-modal";
import type { ActionResult } from "@/app/actions/auth";
import {
  deleteCategoryAction,
  deleteCreditCardAction,
  mergeCategoriesAction,
  reorderCategoryAction,
  saveCategoryAction,
} from "@/app/actions/categories-cards";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import {
  AnimatedProgressBar,
  DirectionalSlide,
  FloatingToast,
  MotionPopover,
  MotionSheet,
  StaggerCard,
} from "@/components/motion/primitives";
import { MoneyValue, usePrivacy } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MonthPicker } from "@/components/ui/month-picker";
import {
  getCardInitials,
  resolveBankSurfaceColor,
} from "@/lib/finance/bank-visuals";
import { computeCategoryBudgetStatus } from "@/lib/finance/categories";
import {
  CATEGORY_ICON_OPTIONS as VISUAL_CATEGORY_ICONS,
  CategoryBadge,
  CategoryIcon,
  resolveCategoryIconId,
} from "@/lib/finance/category-icons";
import { getReadableCardColors } from "@/lib/finance/color-contrast";
import {
  computeCardStatementSummary,
  pickBestCardForToday,
} from "@/lib/finance/credit-cards";
import { addYearMonths } from "@/lib/finance/forecast";
import { PLAN_COLOR_OPTIONS } from "@/lib/finance/plans";
import { SPRING_PILL } from "@/lib/motion";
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

interface CategoriesCardsManagerProps {
  planId: string;
  todayIso: string;
  currentMonth: string; // YYYY-MM
  initialTab?: "accounts" | "cards" | "categories";
  openNewAccountOnMount?: boolean;
  categories: CategoryRow[];
  accounts: AccountRow[];
  creditCards: CreditCardRow[];
  creditCardStatements: CreditCardStatementRow[];
  transactions: TransactionRow[];
  paySchedules?: PayScheduleRow[];
  payEvents?: PayEventRow[];
  holidays?: HolidayRow[];
}

function centsToInput(cents: number | null): string {
  if (cents === null) return "";
  const reais = Math.floor(cents / 100);
  const centavos = String(cents % 100).padStart(2, "0");
  return `${reais.toLocaleString("pt-BR")},${centavos}`;
}

function SortableCategoryRow({
  cat,
  spentCents,
  formatMoney,
  canMerge,
  isMutating,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onEdit,
  onMerge,
  onDelete,
}: {
  cat: CategoryRow;
  spentCents: number;
  formatMoney: (cents: number) => string;
  canMerge: boolean;
  isMutating: boolean;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onEdit: () => void;
  onMerge: () => void;
  onDelete: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: cat.id, disabled: isMutating });

  const budget = computeCategoryBudgetStatus({
    spentCents,
    monthlyLimitCents: cat.monthly_limit_cents,
    alertThresholdPct: cat.alert_threshold_pct,
  });
  const pctClamped = Math.min(100, budget.usagePct ?? 0);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`relative flex items-center gap-3 px-3.5 py-3 transition-colors first:rounded-t-[20px] last:rounded-b-[20px] ${
        isDragging
          ? "z-30 rounded-[20px] bg-[var(--surface-muted)] shadow-xl ring-1 ring-[var(--accent)]/40"
          : menuOpen
            ? "z-20 bg-[var(--surface)]"
            : "bg-[var(--surface)]"
      }`}
    >
      {/* Quadrado 40px na cor da categoria com ícone */}
      <span
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
        style={{
          backgroundColor: `${cat.color}29`,
          color: cat.color,
        }}
        aria-hidden="true"
      >
        <CategoryIcon icon={cat.icon} name={cat.name} className="h-[18px] w-[18px]" />
      </span>

      {/* Nome + gasto no mês e limite */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <h2 className="truncate text-[14px] font-medium text-[var(--fg)]">
            {cat.name}
          </h2>
          {budget.level === "warning_80" && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--warning)]/15 px-1.5 py-0.5 text-[10px] font-medium text-[var(--warning)]">
              <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
              {budget.usagePct}%
            </span>
          )}
          {budget.level === "exceeded" && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--danger)]/15 px-1.5 py-0.5 text-[10px] font-medium text-[var(--danger)]">
              <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
              {budget.usagePct}%
            </span>
          )}
        </div>

        <p className="mt-0.5 truncate text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
          No mês <MoneyValue cents={spentCents} />
          {cat.monthly_limit_cents
            ? ` · Limite ${formatMoney(cat.monthly_limit_cents)}`
            : " · Sem limite"}
        </p>

        {cat.monthly_limit_cents !== null && cat.monthly_limit_cents > 0 && (
          <div className="mt-1.5">
            <AnimatedProgressBar
              percent={pctClamped}
              ariaLabel={`Uso do limite de ${cat.name}`}
              trackClassName="h-1 bg-[var(--surface-muted)]"
              fillClassName="bg-transparent"
              fillStyle={{
                backgroundColor:
                  budget.level === "exceeded"
                    ? "var(--danger)"
                    : budget.level === "warning_80"
                      ? "var(--warning)"
                      : cat.color,
              }}
            />
          </div>
        )}
      </div>

      {/* Alça de arrastar + menu ⋯ */}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label={`Arrastar ${cat.name} para reordenar`}
          {...attributes}
          {...listeners}
          className="inline-flex h-8 w-8 cursor-grab touch-none items-center justify-center rounded-full text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)] active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="relative">
          <button
            type="button"
            aria-label={`Mais ações para ${cat.name}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={onToggleMenu}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
              menuOpen
                ? "bg-[var(--active-surface)] text-[var(--accent)]"
                : "text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
            }`}
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              className="fixed inset-0 z-20"
              aria-hidden="true"
              onClick={onCloseMenu}
            />
          )}

          <MotionPopover
            open={menuOpen}
            role="menu"
            ariaLabel={`Opções da categoria ${cat.name}`}
            origin="top"
            className="absolute right-0 top-9 z-30 w-44 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-xl shadow-black/25"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCloseMenu();
                onEdit();
              }}
              className="flex min-h-9 w-full items-center gap-2.5 rounded-full px-3 py-1.5 text-left text-[13px] font-normal text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
            >
              <Pencil className="h-3.5 w-3.5 text-[var(--fg-muted)]" aria-hidden="true" />
              <span>Editar / Limite</span>
            </button>

            {canMerge && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onCloseMenu();
                  onMerge();
                }}
                className="flex min-h-9 w-full items-center gap-2.5 rounded-full px-3 py-1.5 text-left text-[13px] font-normal text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <GitMerge className="h-3.5 w-3.5 text-[var(--fg-muted)]" aria-hidden="true" />
                <span>Mesclar</span>
              </button>
            )}

            <div className="my-1 border-t-[0.5px] border-[var(--border)]" />

            <button
              type="button"
              role="menuitem"
              disabled={isMutating}
              onClick={() => {
                onCloseMenu();
                onDelete();
              }}
              className="flex min-h-9 w-full items-center gap-2.5 rounded-full px-3 py-1.5 text-left text-[13px] font-normal text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/10 disabled:opacity-45"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Excluir</span>
            </button>
          </MotionPopover>
        </div>
      </div>
    </div>
  );
}

export function CategoriesCardsManager({
  planId,
  todayIso,
  currentMonth,
  initialTab = "categories",
  openNewAccountOnMount = false,
  categories,
  accounts,
  creditCards,
  creditCardStatements,
  transactions,
  paySchedules = [],
  payEvents = [],
  holidays = [],
}: CategoriesCardsManagerProps) {
  const { formatMoney } = usePrivacy();
  const reducedMotion = useAppReducedMotion();
  const [tab, setTab] = useState<"accounts" | "cards" | "categories">(initialTab);
  const [tabDir, setTabDir] = useState<1 | -1 | 0>(0);
  const CAT_TABS = ["accounts", "cards", "categories"] as const;
  function selectTab(next: "accounts" | "cards" | "categories") {
    const prevIdx = CAT_TABS.indexOf(tab);
    const nextIdx = CAT_TABS.indexOf(next);
    setTabDir(nextIdx > prevIdx ? 1 : nextIdx < prevIdx ? -1 : 0);
    setTab(next);
  }
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [detailCard, setDetailCard] = useState<CreditCardRow | null>(null);
  const [lastDetailCard, setLastDetailCard] = useState<CreditCardRow | null>(null);
  const [lastMergingSource, setLastMergingSource] = useState<CategoryRow | null>(null);

  const [editingCategory, setEditingCategory] = useState<CategoryRow | null>(null);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [catNameDraft, setCatNameDraft] = useState("");
  const [catColor, setCatColor] = useState("#0F766E");
  const [catIcon, setCatIcon] = useState("tag");

  const [mergingSource, setMergingSource] = useState<CategoryRow | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState("");

  const [editingCard, setEditingCard] = useState<CreditCardRow | null>(null);
  const [showCardModal, setShowCardModal] = useState(false);

  const [openCategoryMenuId, setOpenCategoryMenuId] = useState<string | null>(null);
  const [dragOrderIds, setDragOrderIds] = useState<string[] | null>(null);

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 140, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const orderedCategories = useMemo(() => {
    if (!dragOrderIds || dragOrderIds.length !== categories.length) {
      return categories;
    }
    const map = new Map(categories.map((c) => [c.id, c]));
    const resolved = dragOrderIds
      .map((id) => map.get(id))
      .filter((c): c is CategoryRow => Boolean(c));
    return resolved.length === categories.length ? resolved : categories;
  }, [categories, dragOrderIds]);

  function handleCategoryDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    const currentIds = orderedCategories.map((c) => c.id);
    const oldIndex = currentIds.indexOf(activeId);
    const newIndex = currentIds.indexOf(overId);
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;

    const nextOrder = arrayMove(currentIds, oldIndex, newIndex);
    setDragOrderIds(nextOrder);
    setOpenCategoryMenuId(null);

    const steps = Math.abs(newIndex - oldIndex);
    const direction: "up" | "down" = newIndex < oldIndex ? "up" : "down";
    runAction(async () => {
      let lastRes: ActionResult = { ok: true };
      for (let i = 0; i < steps; i += 1) {
        lastRes = await reorderCategoryAction(planId, activeId, direction);
        if (!lastRes.ok) break;
      }
      setDragOrderIds(null);
      return lastRes;
    });
  }

  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);
  const [isMutating, startMutation] = useTransition();

  const [, catAction, isSavingCat] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await saveCategoryAction(prev, fd);
    if (res.ok) {
      setShowCategoryModal(false);
      setEditingCategory(null);
    }
    if (res.message) {
      setFeedback({ variant: res.ok ? "success" : "error", text: res.message });
    }
    return res;
  }, null);

  const validMonth = /^\d{4}-\d{2}$/.test(selectedMonth)
    ? selectedMonth
    : currentMonth;

  const spentByCategoryInMonth = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.transfer_group_id || tx.statement_payment_id) continue;
      if (tx.date.slice(0, 7) !== validMonth) continue;
      if (tx.type === "income" || !tx.category_id) continue;
      map.set(tx.category_id, (map.get(tx.category_id) ?? 0) + tx.amount_cents);
    }
    return map;
  }, [transactions, validMonth]);

  const cardTxInputs = useMemo(
    () =>
      transactions.map((tx) => ({
        id: tx.id,
        creditCardId: tx.credit_card_id,
        statementMonth: tx.statement_month,
        type: tx.type,
        amountCents: tx.amount_cents,
        date: tx.date,
        status: tx.status,
        statementPaymentId: tx.statement_payment_id,
        notes: tx.notes,
      })),
    [transactions],
  );

  const stmtInputs = useMemo(
    () =>
      creditCardStatements.map((s) => ({
        id: s.id,
        creditCardId: s.credit_card_id,
        statementMonth: s.statement_month,
        status: s.status,
        paidAmountCents: s.paid_amount_cents,
        paidAt: s.paid_at,
        paidAccountId: s.paid_account_id,
      })),
    [creditCardStatements],
  );

  const cardSummaries = useMemo(() => {
    return creditCards.map((card) =>
      computeCardStatementSummary(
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
        validMonth,
        cardTxInputs,
        { referenceDateIso: todayIso, statements: stmtInputs },
      ),
    );
  }, [creditCards, validMonth, cardTxInputs, todayIso, stmtInputs]);

  const bestCardToday = useMemo(
    () =>
      pickBestCardForToday({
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
        transactions: cardTxInputs,
        statements: stmtInputs,
        referenceDateIso: todayIso,
      }),
    [creditCards, cardTxInputs, stmtInputs, todayIso],
  );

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

  function handleConfirmMerge(e: React.FormEvent) {
    e.preventDefault();
    if (!mergingSource || !mergeTargetId) return;
    runAction(async () => {
      const res = await mergeCategoriesAction(
        planId,
        mergingSource.id,
        mergeTargetId,
      );
      if (res.ok) {
        setMergingSource(null);
        setMergeTargetId("");
      }
      return res;
    });
  }

  return (
    <div className="space-y-4">
      {/* Título compacto somente no desktop (no mobile já aparece no cabeçalho global: menu, título, olho, ⋯) */}
      <div className="hidden items-center justify-between lg:flex">
        <h1 className="text-[16px] font-medium text-[var(--fg)]">
          Categorias e Cartões
        </h1>
      </div>

      <FloatingToast
        message={feedback?.text ?? null}
        variant={feedback?.variant ?? "success"}
        onDismiss={() => setFeedback(null)}
      />

      {/* Abas Contas / Cartões / Categorias em seletor segmentado */}
      <div
        role="tablist"
        aria-label="Alternar entre contas, cartões e categorias"
        className="relative grid w-full grid-cols-3 items-center gap-1 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-1 sm:inline-grid sm:w-auto sm:min-w-[340px]"
      >
        {(
          [
            { id: "accounts", label: "Contas" },
            { id: "cards", label: "Cartões" },
            { id: "categories", label: "Categorias" },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTab(item.id)}
              className={`relative z-10 flex min-h-9 items-center justify-center rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors ${
                active
                  ? "text-[#E8ECF4]"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="cats-cards-main-tabs"
                  transition={reducedMotion ? { duration: 0.01 } : SPRING_PILL}
                  className="absolute inset-0 -z-10 rounded-full bg-[var(--segment-active)]"
                />
              )}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Linha de controles abaixo das abas: pílula do mês à esquerda e botão "+ Novo cartão / + Nova categoria" à direita */}
      {tab !== "accounts" && (
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center justify-between gap-0.5 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-1 sm:max-w-[230px]">
            <button
              type="button"
              aria-label="Mês anterior"
              onClick={() => setSelectedMonth(addYearMonths(validMonth, -1))}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <MonthPicker
              ariaLabel="Escolher mês de referência"
              value={validMonth}
              onChange={(ym) => {
                if (/^\d{4}-\d{2}$/.test(ym)) setSelectedMonth(ym);
              }}
              referenceTodayYm={currentMonth}
              allowClear={false}
              hideTriggerClear={true}
              borderless={true}
              size="sm"
              className="min-w-0 flex-1"
            />

            <button
              type="button"
              aria-label="Próximo mês"
              onClick={() => setSelectedMonth(addYearMonths(validMonth, 1))}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {tab === "cards" ? (
            <button
              type="button"
              onClick={() => {
                setEditingCard(null);
                setShowCardModal(true);
              }}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[var(--fab-bg)] px-4 text-[13px] font-medium text-[var(--fab-fg)] transition-opacity hover:brightness-110 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Novo cartão</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingCategory(null);
                setCatNameDraft("");
                setCatColor("#3FB6A0");
                setCatIcon("tag");
                setShowCategoryModal(true);
              }}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[var(--fab-bg)] px-4 text-[13px] font-medium text-[var(--fab-fg)] transition-opacity hover:brightness-110 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nova categoria</span>
            </button>
          )}
        </div>
      )}

      <DirectionalSlide slideKey={tab} direction={tabDir}>
      {tab === "accounts" ? (
        <AccountsManager
          planId={planId}
          todayIso={todayIso}
          accounts={accounts}
          transactions={transactions}
          paySchedules={paySchedules}
          payEvents={payEvents}
          holidays={holidays}
          openNewOnMount={openNewAccountOnMount}
        />
      ) : tab === "categories" ? (
        orderedCategories.length === 0 ? (
          <div className="rounded-[24px] border-[0.5px] border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
            <h2 className="text-[16px] font-medium text-[var(--fg)]">
              Nenhuma categoria cadastrada
            </h2>
            <p className="mt-1 text-[14px] font-normal text-[var(--fg-muted)]">
              Crie categorias para organizar seus gastos e definir limites mensais.
            </p>
          </div>
        ) : (
          <DndContext
            sensors={dndSensors}
            collisionDetection={closestCenter}
            onDragEnd={handleCategoryDragEnd}
          >
            <SortableContext
              items={orderedCategories.map((c) => c.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="divide-y divide-[var(--border)] rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)]">
                {orderedCategories.map((cat) => (
                  <SortableCategoryRow
                    key={cat.id}
                    cat={cat}
                    spentCents={spentByCategoryInMonth.get(cat.id) ?? 0}
                    formatMoney={formatMoney}
                    canMerge={orderedCategories.length >= 2}
                    isMutating={isMutating}
                    menuOpen={openCategoryMenuId === cat.id}
                    onToggleMenu={() =>
                      setOpenCategoryMenuId((prev) =>
                        prev === cat.id ? null : cat.id,
                      )
                    }
                    onCloseMenu={() => setOpenCategoryMenuId(null)}
                    onEdit={() => {
                      setEditingCategory(cat);
                      setCatNameDraft(cat.name);
                      setCatColor(cat.color);
                      setCatIcon(resolveCategoryIconId(cat.icon, cat.name));
                      setShowCategoryModal(true);
                    }}
                    onMerge={() => {
                      setLastMergingSource(cat);
                      setMergingSource(cat);
                      const firstOther = orderedCategories.find(
                        (c) => c.id !== cat.id,
                      );
                      setMergeTargetId(firstOther?.id ?? "");
                    }}
                    onDelete={() =>
                      runAction(() => deleteCategoryAction(planId, cat.id))
                    }
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )
      ) : (
        <div className="space-y-4">
          {cardSummaries.length === 0 ? (
            <div className="anim-rise rounded-[24px] border-[0.5px] border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
              <CreditCard
                className="anim-float mx-auto h-8 w-8 text-[var(--accent)]"
                aria-hidden="true"
              />
              <h2 className="mt-3 text-[16px] font-medium text-[var(--fg)]">
                Nenhum cartão cadastrado neste planejamento
              </h2>
              <p className="mt-1 text-[14px] font-normal text-[var(--fg-muted)]">
                Cadastre nome, limite, fechamento e vencimento para acompanhar
                suas faturas. Nunca pedimos número completo nem CVV.
              </p>
              <Button
                type="button"
                className="mt-4 h-11 rounded-full bg-[var(--fab-bg)] px-5 text-[14px] font-medium text-[var(--fab-fg)]"
                onClick={() => {
                  setEditingCard(null);
                  setShowCardModal(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Cadastrar primeiro cartão
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {cardSummaries.map((summary, cardIdx) => {
                const rawCard = creditCards.find(
                  (c) => c.id === summary.card.id,
                )!;
                const usageClamped = Math.min(100, summary.limitUsagePct);
                const bankBg = resolveBankSurfaceColor(
                  summary.card.name,
                  summary.card.color,
                );
                const palette = getReadableCardColors(bankBg);
                const isBestToday =
                  bestCardToday?.card.id === rawCard.id &&
                  creditCards.length > 1;
                const isNearLimit =
                  summary.limitUsagePct > 80 ||
                  summary.effectiveAlertLevel !== "none";

                return (
                  <StaggerCard
                    key={summary.card.id}
                    index={cardIdx}
                    onceKey={`cc-card:${summary.card.id}`}
                  >
                    <article
                      className="relative overflow-hidden rounded-[24px] border-[0.5px] border-white/10 p-5"
                      style={{
                        backgroundColor: bankBg,
                        color: palette.textColor,
                      }}
                    >
                      <BankWatermark
                        bankName={summary.card.name}
                        inkColor={palette.textColor}
                      />

                      <div className="relative z-10 flex flex-col gap-4">
                        {/* Topo: sigla, nome, datas e selos */}
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-[13px] font-medium tracking-wide"
                              style={{ backgroundColor: palette.chipBg }}
                              aria-hidden="true"
                            >
                              {getCardInitials(summary.card.name)}
                            </span>
                            <div className="min-w-0">
                              <h2 className="truncate text-[16px] font-medium leading-tight">
                                {summary.card.name}
                              </h2>
                              <p
                                className="mt-0.5 text-[12px] font-normal tabular-nums"
                                style={{ color: palette.mutedTextColor }}
                              >
                                Fecha dia {summary.card.closingDay} · vence dia{" "}
                                {summary.card.dueDay}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-col items-end gap-1">
                            {isBestToday && (
                              <span
                                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                                style={{ backgroundColor: palette.chipBg }}
                              >
                                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                                Melhor hoje
                              </span>
                            )}
                            {isNearLimit && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#F0A93A]/25 px-2.5 py-0.5 text-[11px] font-medium text-[#FDE68A]">
                                <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                Perto do limite
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Centro: Fatura do mês (24px) + N lançamentos à esquerda | Disponível à direita */}
                        <div className="flex items-end justify-between gap-3">
                          <div className="min-w-0">
                            <p
                              className="text-[12px] font-normal"
                              style={{ color: palette.mutedTextColor }}
                            >
                              Fatura do mês
                            </p>
                            <p className="mt-0.5 text-[24px] font-medium leading-tight tracking-tight tabular-nums">
                              <MoneyValue cents={summary.statementTotalCents} />
                            </p>
                            <p
                              className="mt-0.5 text-[12px] font-normal"
                              style={{ color: palette.mutedTextColor }}
                            >
                              {summary.transactionCount} lançamento
                              {summary.transactionCount === 1 ? "" : "s"}
                            </p>
                          </div>

                          <div className="shrink-0 text-right">
                            <p
                              className="text-[12px] font-normal"
                              style={{ color: palette.mutedTextColor }}
                            >
                              Disponível
                            </p>
                            <p className="mt-0.5 text-[16px] font-medium leading-tight tabular-nums">
                              <MoneyValue cents={summary.availableLimitCents} />
                            </p>
                          </div>
                        </div>

                        {/* Barra de uso + N% do limite usado */}
                        <div className="space-y-1.5">
                          <AnimatedProgressBar
                            percent={usageClamped}
                            ariaLabel={`Uso do limite do cartão ${summary.card.name}`}
                            trackClassName="h-1.5 bg-transparent"
                            trackStyle={{ backgroundColor: palette.trackBg }}
                            fillClassName="bg-transparent"
                            fillStyle={{
                              backgroundColor:
                                summary.limitUsagePct >= 100
                                  ? "#FCA5A5"
                                  : palette.fillColor,
                            }}
                          />
                          <p
                            className="text-[12px] font-normal tabular-nums"
                            style={{ color: palette.mutedTextColor }}
                          >
                            {summary.limitUsagePct}% do limite usado
                          </p>
                        </div>

                        {/* Ações: botão branco "Fatura e pagar" ocupando a largura + 2 botões redondos só com ícone */}
                        <div className="flex items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setLastDetailCard(rawCard);
                              setDetailCard(rawCard);
                            }}
                            className="inline-flex h-10 flex-1 items-center justify-center rounded-full px-4 text-[13px] font-medium transition-opacity hover:opacity-92 active:scale-[0.98]"
                            style={{
                              backgroundColor: palette.isLightBg
                                ? "#0B1020"
                                : "#FFFFFF",
                              color: palette.isLightBg ? "#FFFFFF" : "#0B1020",
                            }}
                          >
                            Fatura e pagar
                          </button>

                          <button
                            type="button"
                            aria-label={`Editar cartão ${summary.card.name}`}
                            onClick={() => {
                              setEditingCard(rawCard);
                              setShowCardModal(true);
                            }}
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-opacity hover:opacity-90 active:scale-[0.95]"
                            style={{ backgroundColor: palette.chipBg }}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            disabled={isMutating}
                            aria-label={`Excluir cartão ${summary.card.name}`}
                            onClick={() =>
                              runAction(() =>
                                deleteCreditCardAction(planId, rawCard.id),
                              )
                            }
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-opacity hover:opacity-90 active:scale-[0.95] disabled:opacity-45"
                            style={{ backgroundColor: palette.chipBg }}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </article>
                  </StaggerCard>
                );
              })}
            </div>
          )}
        </div>
      )}
      </DirectionalSlide>

      {/* MODAL CATEGORIA */}
      <MotionSheet
        open={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        ariaLabelledBy="cat-modal-title"
        maxWidthClass="max-w-md"
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        <div className="flex shrink-0 items-center justify-between px-4 pb-2.5 pt-1 sm:px-5 sm:pt-2">
          <h2 id="cat-modal-title" className="text-[16px] font-medium text-[var(--fg)]">
            {editingCategory ? "Editar categoria" : "Nova categoria"}
          </h2>
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => setShowCategoryModal(false)}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          action={catAction}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="panel-scroll-body space-y-3.5 px-4 pb-4 pt-1 sm:px-5">
            <input type="hidden" name="planId" value={planId} />
            {editingCategory && (
              <input
                type="hidden"
                name="categoryId"
                value={editingCategory.id}
              />
            )}
            <input type="hidden" name="color" value={catColor} />
            <input type="hidden" name="icon" value={catIcon} />

            <div className="flex items-center justify-between rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5">
              <span className="text-[12px] font-normal text-[var(--fg-muted)]">
                Prévia no app
              </span>
              <CategoryBadge
                name={catNameDraft.trim() || "Categoria"}
                icon={catIcon}
                color={catColor}
              />
            </div>

            <Input
              name="name"
              label="Nome da categoria"
              value={catNameDraft}
              onChange={(e) => setCatNameDraft(e.target.value)}
              placeholder="Ex.: Mercado, Pets, Assinaturas"
              required
            />

            <div className="space-y-1">
              <label
                htmlFor="cat-kind"
                className="block text-[12px] font-normal text-[var(--fg-muted)]"
              >
                Tipo
              </label>
              <select
                id="cat-kind"
                name="kind"
                defaultValue={editingCategory?.kind ?? "expense"}
                className="block h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="expense">Saída</option>
                <option value="savings">Guardado</option>
                <option value="income">Entrada</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Ícone da categoria
              </span>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
                {VISUAL_CATEGORY_ICONS.map((opt) => {
                  const IconComp = opt.icon;
                  const selected = catIcon === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.label}
                      aria-label={opt.label}
                      aria-pressed={selected}
                      onClick={() => setCatIcon(opt.id)}
                      className={`inline-flex h-9 w-full items-center justify-center rounded-[12px] border-[0.5px] transition-all ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--active-surface)] text-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      <IconComp className="h-4 w-4" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Input
                name="monthlyLimit"
                label="Limite mensal (opcional)"
                defaultValue={centsToInput(
                  editingCategory?.monthly_limit_cents ?? null,
                )}
                placeholder="800,00"
              />
              <Input
                name="alertThresholdPct"
                type="number"
                min={1}
                max={100}
                defaultValue={editingCategory?.alert_threshold_pct ?? 80}
                label="Alerta em (%)"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Cor
              </span>
              <div className="flex flex-wrap gap-2.5">
                {PLAN_COLOR_OPTIONS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={`Cor ${c.label}`}
                    onClick={() => setCatColor(c.hex)}
                    className={`h-8 w-8 rounded-full transition-transform ${
                      catColor.toUpperCase() === c.hex
                        ? "scale-105 ring-2 ring-white ring-offset-2 ring-offset-[var(--bg)]"
                        : "ring-1 ring-white/15"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-3 sm:px-5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowCategoryModal(false)}
              className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              loading={isSavingCat}
              className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] hover:brightness-110"
            >
              Salvar
            </Button>
          </div>
        </form>
      </MotionSheet>

      {/* MODAL MESCLAR CATEGORIAS */}
      <MotionSheet
        open={Boolean(mergingSource)}
        onClose={() => setMergingSource(null)}
        ariaLabelledBy="merge-modal-title"
        align="center"
        maxWidthClass="max-w-md"
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        {(mergingSource ?? lastMergingSource) && (
          <>
            <div className="flex shrink-0 items-center justify-between gap-2 px-5 pb-2.5 pt-4">
              <h2 id="merge-modal-title" className="truncate text-[16px] font-medium text-[var(--fg)]">
                Mesclar &ldquo;{(mergingSource ?? lastMergingSource)!.name}&rdquo;
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setMergingSource(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={handleConfirmMerge}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <div className="panel-scroll-body space-y-3.5 px-5 pb-4 pt-1">
                <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                  Todos os lançamentos de{" "}
                  <span className="font-medium text-[var(--fg)]">
                    {(mergingSource ?? lastMergingSource)!.name}
                  </span>{" "}
                  serão movidos para a categoria de destino e esta categoria será removida.
                </p>
                <div className="space-y-1">
                  <label
                    htmlFor="merge-target"
                    className="block text-[12px] font-normal text-[var(--fg-muted)]"
                  >
                    Categoria de destino
                  </label>
                  <select
                    id="merge-target"
                    value={mergeTargetId}
                    onChange={(e) => setMergeTargetId(e.target.value)}
                    className="block h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    {categories
                      .filter(
                        (c) => c.id !== (mergingSource ?? lastMergingSource)!.id,
                      )
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-5 py-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setMergingSource(null)}
                  className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  loading={isMutating}
                  className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] hover:brightness-110"
                >
                  Confirmar mesclagem
                </Button>
              </div>
            </form>
          </>
        )}
      </MotionSheet>

      {/* FORMULÁRIO ÚNICO DE CARTÃO */}
      <CreditCardFormModal
        key={editingCard?.id ?? (showCardModal ? "new-open" : "new-closed")}
        open={showCardModal}
        planId={planId}
        editingCard={editingCard}
        onClose={() => {
          setShowCardModal(false);
          setEditingCard(null);
        }}
        onSaved={(msg) => setFeedback({ variant: "success", text: msg })}
      />

      {(detailCard ?? lastDetailCard) && (
        <CardDetailModal
          key={(detailCard ?? lastDetailCard)!.id}
          open={Boolean(detailCard)}
          planId={planId}
          todayIso={todayIso}
          initialStatementMonth={validMonth}
          card={(detailCard ?? lastDetailCard)!}
          accounts={accounts}
          statements={creditCardStatements}
          transactions={transactions}
          onClose={() => setDetailCard(null)}
        />
      )}
    </div>
  );
}
