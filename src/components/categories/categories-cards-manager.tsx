"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CreditCard,
  GitMerge,
  Landmark,
  Pencil,
  Plus,
  Receipt,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { useActionState, useMemo, useState, useTransition } from "react";
import { AccountsManager } from "@/components/accounts/accounts-manager";
import { CardDetailModal } from "@/components/cards/card-detail-modal";
import type { ActionResult } from "@/app/actions/auth";
import {
  deleteCategoryAction,
  deleteCreditCardAction,
  mergeCategoriesAction,
  reorderCategoryAction,
  saveCategoryAction,
  saveCreditCardAction,
} from "@/app/actions/categories-cards";
import { PageHeader } from "@/components/layout/page-header";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { computeCategoryBudgetStatus } from "@/lib/finance/categories";
import {
  CATEGORY_ICON_OPTIONS as VISUAL_CATEGORY_ICONS,
  CategoryBadge,
  CategoryIcon,
  resolveCategoryIconId,
} from "@/lib/finance/category-icons";
import {
  computeCardStatementSummary,
  pickBestCardForToday,
} from "@/lib/finance/credit-cards";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { PLAN_COLOR_OPTIONS } from "@/lib/finance/plans";
import type {
  AccountRow,
  CategoryRow,
  CreditCardRow,
  CreditCardStatementRow,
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
}

function centsToInput(cents: number | null): string {
  if (cents === null) return "";
  const reais = Math.floor(cents / 100);
  const centavos = String(cents % 100).padStart(2, "0");
  return `${reais.toLocaleString("pt-BR")},${centavos}`;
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
}: CategoriesCardsManagerProps) {
  const { formatMoney } = usePrivacy();
  const [tab, setTab] = useState<"accounts" | "cards" | "categories">(initialTab);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [detailCard, setDetailCard] = useState<CreditCardRow | null>(null);

  const [editingCategory, setEditingCategory] = useState<CategoryRow | null>(null);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [catNameDraft, setCatNameDraft] = useState("");
  const [catColor, setCatColor] = useState("#0F766E");
  const [catIcon, setCatIcon] = useState("tag");

  const [mergingSource, setMergingSource] = useState<CategoryRow | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState("");

  const [editingCard, setEditingCard] = useState<CreditCardRow | null>(null);
  const [showCardModal, setShowCardModal] = useState(false);
  const [cardColor, setCardColor] = useState("#1D4ED8");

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

  const [, cardAction, isSavingCard] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await saveCreditCardAction(prev, fd);
    if (res.ok) {
      setShowCardModal(false);
      setEditingCard(null);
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
    <div className="space-y-6">
      <PageHeader
        title="Contas, Cartões e Categorias"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {tab !== "accounts" && (
              <input
                type="month"
                aria-label="Mês de referência"
                value={validMonth}
                onChange={(e) => {
                  if (/^\d{4}-\d{2}$/.test(e.target.value)) {
                    setSelectedMonth(e.target.value);
                  }
                }}
                className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--fg)] sm:text-sm"
              />
            )}
            {tab === "categories" ? (
              <Button
                type="button"
                className="min-h-10 px-3.5 text-xs"
                onClick={() => {
                  setEditingCategory(null);
                  setCatNameDraft("");
                  setCatColor("#0F766E");
                  setCatIcon("tag");
                  setShowCategoryModal(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nova categoria
              </Button>
            ) : tab === "cards" ? (
              <Button
                type="button"
                className="min-h-10 px-3.5 text-xs"
                onClick={() => {
                  setEditingCard(null);
                  setCardColor("#1D4ED8");
                  setShowCardModal(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Novo cartão
              </Button>
            ) : null}
          </div>
        }
      />

      {feedback && <Alert variant={feedback.variant}>{feedback.text}</Alert>}

      <div
        role="tablist"
        aria-label="Alternar entre contas, cartões e categorias"
        className="flex w-full gap-1 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 sm:inline-flex sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "accounts"}
          onClick={() => setTab("accounts")}
          className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
            tab === "accounts"
              ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
              : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
          }`}
        >
          <Landmark className="h-4 w-4" aria-hidden="true" />
          Contas ({accounts.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "cards"}
          onClick={() => setTab("cards")}
          className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
            tab === "cards"
              ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
              : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
          }`}
        >
          <CreditCard className="h-4 w-4" aria-hidden="true" />
          Cartões ({creditCards.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "categories"}
          onClick={() => setTab("categories")}
          className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
            tab === "categories"
              ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
              : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
          }`}
        >
          <Tag className="h-4 w-4" aria-hidden="true" />
          Categorias ({categories.length})
        </button>
      </div>

      {tab === "accounts" ? (
        <AccountsManager
          planId={planId}
          todayIso={todayIso}
          accounts={accounts}
          transactions={transactions}
          openNewOnMount={openNewAccountOnMount}
        />
      ) : tab === "categories" ? (
        <div className="grid gap-3 md:grid-cols-2">
          {categories.map((cat, index) => {
            const spent = spentByCategoryInMonth.get(cat.id) ?? 0;
            const budget = computeCategoryBudgetStatus({
              spentCents: spent,
              monthlyLimitCents: cat.monthly_limit_cents,
              alertThresholdPct: cat.alert_threshold_pct,
            });
            const pctClamped = Math.min(100, budget.usagePct ?? 0);

            return (
              <article
                key={cat.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden="true"
                      >
                        <CategoryIcon
                          icon={cat.icon}
                          name={cat.name}
                          className="h-4 w-4"
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-sm font-bold text-[var(--fg)]">
                            {cat.name}
                          </h2>
                          {budget.level === "warning_80" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                              Alerta {budget.usagePct}%
                            </span>
                          )}
                          {budget.level === "exceeded" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-600 dark:text-red-300">
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                              Excedido ({budget.usagePct}%)
                            </span>
                          )}
                        </div>
                        <p className="text-xs tabular-nums text-[var(--fg-muted)]">
                          Gasto no mês:{" "}
                          <strong className="text-[var(--fg)]">
                            {formatMoney(spent)}
                          </strong>
                          {cat.monthly_limit_cents
                            ? ` / Limite ${formatMoney(cat.monthly_limit_cents)}`
                            : " · Sem limite mensal"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isMutating || index === 0}
                        aria-label={`Mover ${cat.name} para cima`}
                        onClick={() =>
                          runAction(() =>
                            reorderCategoryAction(planId, cat.id, "up"),
                          )
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={isMutating || index === categories.length - 1}
                        aria-label={`Mover ${cat.name} para baixo`}
                        onClick={() =>
                          runAction(() =>
                            reorderCategoryAction(planId, cat.id, "down"),
                          )
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] disabled:opacity-40"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {cat.monthly_limit_cents !== null &&
                    cat.monthly_limit_cents > 0 && (
                      <div className="mt-3">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${pctClamped}%`,
                              backgroundColor:
                                budget.level === "exceeded"
                                  ? "#dc2626"
                                  : budget.level === "warning_80"
                                    ? "#d97706"
                                    : cat.color,
                            }}
                          />
                        </div>
                      </div>
                    )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-8 px-2.5 py-1 text-xs"
                    onClick={() => {
                      setEditingCategory(cat);
                      setCatNameDraft(cat.name);
                      setCatColor(cat.color);
                      setCatIcon(resolveCategoryIconId(cat.icon, cat.name));
                      setShowCategoryModal(true);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Editar / Limite
                  </Button>

                  {categories.length >= 2 && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-8 px-2.5 py-1 text-xs"
                      onClick={() => {
                        setMergingSource(cat);
                        const firstOther = categories.find(
                          (c) => c.id !== cat.id,
                        );
                        setMergeTargetId(firstOther?.id ?? "");
                      }}
                    >
                      <GitMerge className="h-3.5 w-3.5" aria-hidden="true" />
                      Mesclar
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    disabled={isMutating}
                    onClick={() =>
                      runAction(() => deleteCategoryAction(planId, cat.id))
                    }
                    className="ml-auto min-h-8 px-2 py-1 text-xs text-[var(--danger)]"
                    aria-label={`Excluir categoria ${cat.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {cardSummaries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
              <CreditCard
                className="mx-auto h-8 w-8 text-[var(--accent)]"
                aria-hidden="true"
              />
              <h2 className="mt-3 text-base font-bold text-[var(--fg)]">
                Nenhum cartão cadastrado neste planejamento
              </h2>
              <p className="mt-1 text-sm text-[var(--fg-muted)]">
                Cadastre nome, limite, fechamento e vencimento para acompanhar
                suas faturas. Nunca pedimos número completo nem CVV.
              </p>
              <Button
                type="button"
                className="mt-4"
                onClick={() => {
                  setEditingCard(null);
                  setCardColor("#1D4ED8");
                  setShowCardModal(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Cadastrar primeiro cartão
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {cardSummaries.map((summary) => {
                const rawCard = creditCards.find(
                  (c) => c.id === summary.card.id,
                )!;
                const usageClamped = Math.min(100, summary.limitUsagePct);

                return (
                  <article
                    key={summary.card.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: summary.card.color }}
                          aria-hidden="true"
                        >
                          <CreditCard className="h-5 w-5" />
                        </span>
                        <div>
                          <h2 className="font-bold text-[var(--fg)]">
                            {summary.card.name}
                            {summary.card.last4 && (
                              <span className="ml-1.5 font-mono text-xs font-normal text-[var(--fg-muted)]">
                                •••• {summary.card.last4}
                              </span>
                            )}
                          </h2>
                          <p className="text-xs text-[var(--fg-muted)] tabular-nums">
                            Fecha dia {summary.card.closingDay} (
                            {formatIsoDateBr(summary.closingDateIso)}) · Vence
                            dia {summary.card.dueDay} (
                            {formatIsoDateBr(summary.dueDateIso)})
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[var(--bg)] p-3.5">
                      <div>
                        <p className="text-[11px] font-medium text-[var(--fg-muted)]">
                          Fatura ({selectedMonth})
                        </p>
                        <p className="mt-0.5 text-lg font-extrabold tabular-nums text-[var(--fg)]">
                          {formatMoney(summary.statementTotalCents)}
                        </p>
                        <p className="text-[11px] text-[var(--fg-muted)]">
                          {summary.transactionCount} lançamento
                          {summary.transactionCount === 1 ? "" : "s"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[var(--fg-muted)]">
                          Limite disponível
                        </p>
                        <p
                          className={`mt-0.5 text-lg font-extrabold tabular-nums ${
                            summary.availableLimitCents < 0
                              ? "text-[var(--danger)]"
                              : "text-[var(--success)]"
                          }`}
                        >
                          {formatMoney(summary.availableLimitCents)}
                        </p>
                        <p className="text-[11px] tabular-nums text-[var(--fg-muted)]">
                          de {formatMoney(summary.card.limitCents)} (
                          {summary.limitUsagePct}% usado)
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${usageClamped}%`,
                          backgroundColor:
                            summary.limitUsagePct >= 90
                              ? "#dc2626"
                              : summary.card.color,
                        }}
                      />
                    </div>

                    {summary.effectiveAlertLevel !== "none" && (
                      <div
                        className={`mt-2.5 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                          summary.effectiveAlertLevel === "exceeded_100"
                            ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {summary.effectiveAlertLevel === "exceeded_100"
                            ? "Limite ou teto pessoal atingido (100%+)"
                            : "Atenção: acima de 80% do limite ou teto"}
                        </span>
                      </div>
                    )}

                    {bestCardToday?.card.id === rawCard.id &&
                      creditCards.length > 1 && (
                        <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          <Sparkles className="h-3 w-3" />
                          Melhor cartão hoje ({bestCardToday.reason})
                        </div>
                      )}

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                      <Button
                        type="button"
                        className="min-h-8 px-3 py-1 text-xs"
                        onClick={() => setDetailCard(rawCard)}
                      >
                        <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                        Fatura e pagar
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-8 px-3 py-1 text-xs"
                        onClick={() => {
                          setEditingCard(rawCard);
                          setCardColor(rawCard.color);
                          setShowCardModal(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Editar
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={isMutating}
                        onClick={() =>
                          runAction(() =>
                            deleteCreditCardAction(planId, rawCard.id),
                          )
                        }
                        className="ml-auto min-h-8 px-2.5 py-1 text-xs text-[var(--danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Excluir
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL CATEGORIA */}
      {showCategoryModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cat-modal-title"
          className="anim-overlay fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="anim-sheet max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="cat-modal-title" className="text-lg font-bold text-[var(--fg)]">
                {editingCategory ? "Editar categoria" : "Nova categoria"}
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setShowCategoryModal(false)}
                className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form action={catAction} className="space-y-4">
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

              <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5">
                <span className="text-xs font-medium text-[var(--fg-muted)]">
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

              <div className="space-y-1.5">
                <label
                  htmlFor="cat-kind"
                  className="block text-sm font-medium text-[var(--fg)]"
                >
                  Tipo
                </label>
                <select
                  id="cat-kind"
                  name="kind"
                  defaultValue={editingCategory?.kind ?? "expense"}
                  className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                >
                  <option value="expense">Saída</option>
                  <option value="savings">Guardado</option>
                  <option value="income">Entrada</option>
                </select>
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-medium text-[var(--fg)]">
                  Ícone fixo da categoria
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
                        className={`inline-flex h-9 w-full items-center justify-center rounded-xl border transition-all ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
                            : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                        }`}
                      >
                        <IconComp className="h-4 w-4" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  name="monthlyLimit"
                  label="Limite mensal (R$, opcional)"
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

              <div className="space-y-2">
                <span className="block text-sm font-medium text-[var(--fg)]">
                  Cor
                </span>
                <div className="flex flex-wrap gap-2">
                  {PLAN_COLOR_OPTIONS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      aria-label={`Cor ${c.label}`}
                      onClick={() => setCatColor(c.hex)}
                      className="h-8 w-8 rounded-full border-2"
                      style={{
                        backgroundColor: c.hex,
                        borderColor:
                          catColor.toUpperCase() === c.hex
                            ? "var(--fg)"
                            : "transparent",
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCategoryModal(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" loading={isSavingCat}>
                  Salvar
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL MESCLAR CATEGORIAS */}
      {mergingSource && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="merge-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <h2 id="merge-modal-title" className="text-lg font-bold text-[var(--fg)]">
              Mesclar categoria &ldquo;{mergingSource.name}&rdquo;
            </h2>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">
              Todos os lançamentos de <strong>{mergingSource.name}</strong>{" "}
              serão movidos para a categoria de destino e{" "}
              <strong>{mergingSource.name}</strong> será removida.
            </p>
            <form onSubmit={handleConfirmMerge} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="merge-target"
                  className="block text-sm font-medium text-[var(--fg)]"
                >
                  Categoria de destino
                </label>
                <select
                  id="merge-target"
                  value={mergeTargetId}
                  onChange={(e) => setMergeTargetId(e.target.value)}
                  className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                >
                  {categories
                    .filter((c) => c.id !== mergingSource.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setMergingSource(null)}
                >
                  Cancelar
                </Button>
                <Button type="submit" loading={isMutating}>
                  Confirmar mesclagem
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CARTÃO */}
      {showCardModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="card-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="card-modal-title" className="text-lg font-bold text-[var(--fg)]">
                {editingCard ? "Editar cartão" : "Novo cartão de crédito"}
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setShowCardModal(false)}
                className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form action={cardAction} className="space-y-4">
              <input type="hidden" name="planId" value={planId} />
              {editingCard && (
                <input type="hidden" name="cardId" value={editingCard.id} />
              )}
              <input type="hidden" name="color" value={cardColor} />

              <Input
                name="name"
                label="Nome do cartão"
                defaultValue={editingCard?.name ?? ""}
                placeholder="Ex.: Nubank, Inter, Itaú"
                required
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  name="limit"
                  label="Limite total (R$)"
                  defaultValue={centsToInput(editingCard?.limit_cents ?? 0)}
                  placeholder="5.000,00"
                  required
                />
                <Input
                  name="personalLimit"
                  label="Teto pessoal mensal (opcional)"
                  defaultValue={centsToInput(
                    editingCard?.personal_limit_cents ?? null,
                  )}
                  placeholder="Ex.: 1.500,00"
                  hint="Alerta automático em 80% e 100%."
                />
              </div>

              <Input
                name="last4"
                label="4 últimos dígitos (opcional)"
                defaultValue={editingCard?.last4 ?? ""}
                maxLength={4}
                placeholder="1234"
                hint="Nunca informe número completo, validade ou CVV."
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  name="closingDay"
                  type="number"
                  min={1}
                  max={31}
                  defaultValue={editingCard?.closing_day ?? 15}
                  label="Dia de fechamento"
                  required
                />
                <Input
                  name="dueDay"
                  type="number"
                  min={1}
                  max={31}
                  defaultValue={editingCard?.due_day ?? 22}
                  label="Dia de vencimento"
                  required
                />
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-medium text-[var(--fg)]">
                  Cor do cartão
                </span>
                <div className="flex flex-wrap gap-2">
                  {PLAN_COLOR_OPTIONS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      aria-label={`Cor ${c.label}`}
                      onClick={() => setCardColor(c.hex)}
                      className="h-8 w-8 rounded-full border-2"
                      style={{
                        backgroundColor: c.hex,
                        borderColor:
                          cardColor.toUpperCase() === c.hex
                            ? "var(--fg)"
                            : "transparent",
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCardModal(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" loading={isSavingCard}>
                  Salvar cartão
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {detailCard && (
        <CardDetailModal
          planId={planId}
          todayIso={todayIso}
          initialStatementMonth={validMonth}
          card={detailCard}
          accounts={accounts}
          statements={creditCardStatements}
          transactions={transactions}
          onClose={() => setDetailCard(null)}
        />
      )}
    </div>
  );
}
