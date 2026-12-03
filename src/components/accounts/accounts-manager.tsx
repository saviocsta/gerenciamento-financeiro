"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import {
  ArrowLeftRight,
  ChevronRight,
  Landmark,
  Link2,
  Pencil,
  Plus,
  Scale,
  Trash2,
  X,
} from "lucide-react";
import {
  adjustAccountBalanceAction,
  deleteAccountAction,
  linkLegacyTransactionsToAccountAction,
  saveAccountAction,
  transferBetweenAccountsAction,
} from "@/app/actions/accounts";
import type { ActionResult } from "@/app/actions/auth";
import {
  FloatingToast,
  MotionSheet,
  StaggerCard,
} from "@/components/motion/primitives";
import { MoneyValue, usePrivacy } from "@/components/privacy/privacy-provider";
import { EmptyState } from "@/components/ui/empty-state";
import {
  computeAccountsOverview,
  getEntityInitials,
  type AccountBalanceSummary,
} from "@/lib/finance/accounts";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { parseYearMonth } from "@/lib/finance/forecast";
import { sumCents } from "@/lib/finance/money";
import {
  buildEffectivePayEvents,
  isUnconfirmedPastExpectedEvent,
} from "@/lib/finance/pay-cycles";
import { mapPayScheduleRowToResolved } from "@/lib/supabase/pay-schedule-mapper";
import type {
  AccountRow,
  HolidayRow,
  PayEventRow,
  PayScheduleRow,
  TransactionRow,
} from "@/lib/supabase/types";

function centsToInput(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const centavos = String(abs % 100).padStart(2, "0");
  return `${sign}${reais.toLocaleString("pt-BR")},${centavos}`;
}

const ACCOUNT_COLORS = [
  "#0F766E",
  "#8B5CF6",
  "#EA580C",
  "#2563EB",
  "#E11D48",
  "#16A34A",
  "#CA8A04",
  "#334155",
];

interface AccountsManagerProps {
  planId: string;
  todayIso: string;
  accounts: AccountRow[];
  transactions: TransactionRow[];
  paySchedules?: PayScheduleRow[];
  payEvents?: PayEventRow[];
  holidays?: HolidayRow[];
  openNewOnMount?: boolean;
}

export function AccountsManager({
  planId,
  todayIso,
  accounts,
  transactions,
  paySchedules = [],
  payEvents = [],
  holidays = [],
  openNewOnMount = false,
}: AccountsManagerProps) {
  const { formatMoney } = usePrivacy();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pendingDetailTarget, setPendingDetailTarget] = useState<
    "all" | string | null
  >(null);

  const [showAccountModal, setShowAccountModal] = useState(openNewOnMount);
  const [editingAccount, setEditingAccount] = useState<AccountRow | null>(null);
  const [selectedColor, setSelectedColor] = useState("#0F766E");

  const [adjustingSummary, setAdjustingSummary] =
    useState<AccountBalanceSummary | null>(null);
  const [lastAdjustingSummary, setLastAdjustingSummary] =
    useState<AccountBalanceSummary | null>(null);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [linkingAccount, setLinkingAccount] = useState<AccountRow | null>(null);
  const [lastLinkingAccount, setLastLinkingAccount] = useState<AccountRow | null>(null);
  const [selectedLegacyIds, setSelectedLegacyIds] = useState<string[]>([]);

  const [saveState, saveFormAction, savePending] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await saveAccountAction(prev, fd);
    if (res.ok) {
      setShowAccountModal(false);
      setEditingAccount(null);
      setFeedback(res.message ?? "Conta salva.");
    }
    return res;
  }, null);

  const [adjustState, adjustFormAction, adjustPending] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await adjustAccountBalanceAction(prev, fd);
    if (res.ok) {
      setAdjustingSummary(null);
      setFeedback(res.message ?? "Saldo ajustado.");
    }
    return res;
  }, null);

  const [transferState, transferFormAction, transferPending] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await transferBetweenAccountsAction(prev, fd);
    if (res.ok) {
      setShowTransferModal(false);
      setFeedback(res.message ?? "Transferência registrada.");
    }
    return res;
  }, null);

  const overview = useMemo(() => {
    return computeAccountsOverview(
      accounts.map((a) => ({
        id: a.id,
        name: a.name,
        color: a.color,
        initialBalanceCents: a.initial_balance_cents,
        balanceDate: a.balance_date,
        isActive: a.is_active,
        sortOrder: a.sort_order,
      })),
      transactions.map((t) => ({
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
  }, [accounts, transactions]);

  const currentMonth = todayIso.slice(0, 7);

  // Detalhamento exato de todas as pendências vinculadas a cada conta ativa (respeitando balance_date)
  const pendingItemsByAccount = useMemo(() => {
    const balanceDateById = new Map(
      accounts.filter((a) => a.is_active).map((a) => [a.id, a.balance_date]),
    );
    const map = new Map<string, TransactionRow[]>();
    for (const tx of transactions) {
      if (!tx.account_id) continue;
      if (tx.credit_card_id && !tx.statement_payment_id) continue;
      if (tx.status !== "pending") continue;
      const minDate = balanceDateById.get(tx.account_id);
      if (!minDate || tx.date < minDate) continue;
      const list = map.get(tx.account_id);
      if (list) list.push(tx);
      else map.set(tx.account_id, [tx]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.date.localeCompare(b.date));
    }
    return map;
  }, [accounts, transactions]);

  // Entradas previstas no planejamento no mês atual (Salário, 13º, extras) para dar contexto honesto ao usuário
  const expectedIncomesCurrentMonth = useMemo(() => {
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
      [parseYearMonth(currentMonth)],
      holidays.map((h) => ({
        date: h.date,
        name: h.name,
        scope: h.scope,
        isRecurringAnnual: h.is_recurring_annual,
      })),
    );
    return effective.filter(
      (ev) =>
        ev.amountCents > 0 &&
        ev.adjustedDate.slice(0, 7) === currentMonth &&
        !isUnconfirmedPastExpectedEvent(ev, todayIso),
    );
  }, [paySchedules, payEvents, holidays, currentMonth, todayIso]);

  const expectedIncomesCurrentMonthCents = useMemo(
    () => sumCents(expectedIncomesCurrentMonth.map((ev) => ev.amountCents)),
    [expectedIncomesCurrentMonth],
  );

  const unlinkedTransactions = useMemo(
    () =>
      transactions
        .filter(
          (t) =>
            !t.account_id &&
            !t.credit_card_id &&
            !t.transfer_group_id &&
            !t.statement_payment_id,
        )
        .slice(0, 60),
    [transactions],
  );

  function openCreateAccount() {
    setEditingAccount(null);
    setSelectedColor("#0F766E");
    setShowAccountModal(true);
  }

  function openEditAccount(acc: AccountRow) {
    setEditingAccount(acc);
    setSelectedColor(acc.color);
    setShowAccountModal(true);
  }

  function handleDeleteAccount(acc: AccountRow) {
    if (
      !window.confirm(
        `Remover a conta "${acc.name}"? Os lançamentos já cadastrados não serão apagados.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await deleteAccountAction(planId, acc.id);
      if (res.message) setFeedback(res.message);
    });
  }

  function handleConfirmLinkLegacy() {
    if (!linkingAccount || selectedLegacyIds.length === 0) return;
    startTransition(async () => {
      const res = await linkLegacyTransactionsToAccountAction(
        planId,
        linkingAccount.id,
        selectedLegacyIds,
      );
      if (res.ok) {
        setLinkingAccount(null);
        setSelectedLegacyIds([]);
      }
      if (res.message) setFeedback(res.message);
    });
  }

  return (
    <div className="space-y-4">
      <FloatingToast
        message={feedback}
        variant="success"
        onDismiss={() => setFeedback(null)}
      />

      {/* Resumo consolidado das contas */}
      <div className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Em conta hoje ({overview.summaries.length})
            </p>
            <p className="mt-1 text-[28px] font-medium leading-tight tracking-tight tabular-nums text-[var(--fg)]">
              <MoneyValue
                cents={overview.totalCurrentBalanceCents}
              />
            </p>
            {overview.totalProjectedBalanceCents !==
              overview.totalCurrentBalanceCents && (
              <button
                type="button"
                onClick={() => setPendingDetailTarget("all")}
                className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[var(--bg)] px-2.5 py-1 text-[12px] font-normal text-[var(--fg-muted)] transition-colors hover:text-[var(--fg)]"
              >
                <span>
                  Se nada entrar:{" "}
                  <span
                    className={`font-medium tabular-nums ${
                      overview.totalProjectedBalanceCents < 0
                        ? "text-[var(--danger)]"
                        : "text-[var(--fg)]"
                    }`}
                  >
                    <MoneyValue
                      cents={overview.totalProjectedBalanceCents}
                    />
                  </span>
                </span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {accounts.length >= 2 && (
              <button
                type="button"
                onClick={() => setShowTransferModal(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 text-[13px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--border-strong)]"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Transferir
              </button>
            )}
            <button
              type="button"
              onClick={openCreateAccount}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--fab-bg)] px-4 text-[13px] font-medium text-[var(--fab-fg)] transition-opacity hover:brightness-110"
            >
              <Plus className="h-4 w-4" />
              Nova conta
            </button>
          </div>
        </div>
      </div>

      {/* Lista de contas */}
      {overview.summaries.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title="Nenhuma conta cadastrada"
          description="Cadastre suas contas bancárias ou carteira com o saldo atual a partir de hoje. Lançamentos anteriores à data informada não são somados de novo."
          action={
            <button
              type="button"
              onClick={openCreateAccount}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--fab-bg)] px-4 text-[14px] font-medium text-[var(--fab-fg)]"
            >
              <Plus className="h-4 w-4" />
              Cadastrar primeira conta
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {overview.summaries.map((summary, accIdx) => {
            const rawAcc = accounts.find((a) => a.id === summary.account.id)!;
            return (
              <StaggerCard
                key={summary.account.id}
                index={accIdx}
                onceKey={`acc-card:${summary.account.id}`}
                className="flex flex-col justify-between gap-3 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-[13px] font-medium text-white"
                      style={{ backgroundColor: summary.account.color }}
                    >
                      {getEntityInitials(summary.account.name)}
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-[14px] font-medium text-[var(--fg)]">
                        {summary.account.name}
                      </h3>
                      <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                        Desde {formatIsoDateBr(summary.account.balanceDate)}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="block text-[10px] font-normal uppercase tracking-wider text-[var(--fg-muted)]">
                      Em conta hoje
                    </span>
                    <p
                      className={`text-[16px] font-medium ${
                        summary.currentBalanceCents < 0
                          ? "text-[var(--danger)]"
                          : "text-[var(--fg)]"
                      }`}
                    >
                      <MoneyValue
                        cents={summary.currentBalanceCents}
                      />
                    </p>
                    {summary.pendingNetCents !== 0 && (
                      <button
                        type="button"
                        onClick={() => setPendingDetailTarget(summary.account.id)}
                        className="mt-0.5 inline-flex items-center gap-0.5 text-[12px] font-normal text-[var(--fg-muted)] transition-colors hover:text-[var(--fg)]"
                      >
                        <span>
                          Se nada entrar:{" "}
                          <span
                            className={`font-medium ${
                              summary.projectedBalanceCents < 0
                                ? "text-[var(--danger)]"
                                : "text-[var(--success)]"
                            }`}
                          >
                            <MoneyValue
                              cents={summary.projectedBalanceCents}
                            />
                          </span>
                        </span>
                        <ChevronRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t-[0.5px] border-[var(--border)] pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setLastAdjustingSummary(summary);
                      setAdjustingSummary(summary);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3 text-[12px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--border-strong)]"
                  >
                    <Scale className="h-3.5 w-3.5 text-[var(--fg-muted)]" />
                    Ajustar saldo
                  </button>
                  {unlinkedTransactions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setLastLinkingAccount(rawAcc);
                        setLinkingAccount(rawAcc);
                        setSelectedLegacyIds([]);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3 text-[12px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--border-strong)]"
                    >
                      <Link2 className="h-3.5 w-3.5 text-[var(--fg-muted)]" />
                      Vincular antigos
                    </button>
                  )}
                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditAccount(rawAcc)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                      aria-label={`Editar conta ${summary.account.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDeleteAccount(rawAcc)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--danger)]/10 hover:text-[var(--danger)]"
                      aria-label={`Remover conta ${summary.account.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </StaggerCard>
            );
          })}
        </div>
      )}

      {/* Modal Criar/Editar Conta */}
      <MotionSheet
        open={showAccountModal}
        onClose={() => setShowAccountModal(false)}
        ariaLabel={editingAccount ? "Editar conta" : "Nova conta"}
        maxWidthClass="max-w-md"
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2.5 pt-1 sm:px-5 sm:pt-2">
          <h2 className="text-[16px] font-medium text-[var(--fg)]">
            {editingAccount ? "Editar conta" : "Nova conta"}
          </h2>
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => setShowAccountModal(false)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          action={saveFormAction}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="panel-scroll-body space-y-3.5 px-4 pb-4 pt-1 sm:px-5">
            <input type="hidden" name="planId" value={planId} />
            {editingAccount && (
              <input
                type="hidden"
                name="accountId"
                value={editingAccount.id}
              />
            )}
            <input type="hidden" name="color" value={selectedColor} />

            <div className="space-y-1">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Nome da conta
              </label>
              <input
                name="name"
                required
                maxLength={60}
                defaultValue={editingAccount?.name ?? ""}
                placeholder="Ex.: Nubank, Itaú, Carteira"
                className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Cor da conta
              </label>
              <div className="flex flex-wrap gap-2.5">
                {ACCOUNT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSelectedColor(c)}
                    className={`h-8 w-8 rounded-full transition-transform ${
                      selectedColor === c
                        ? "scale-105 ring-2 ring-white ring-offset-2 ring-offset-[var(--bg)]"
                        : "ring-1 ring-white/15"
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Cor ${c}`}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                  Saldo atual (R$)
                </label>
                <input
                  name="initialBalance"
                  inputMode="decimal"
                  defaultValue={
                    editingAccount
                      ? centsToInput(
                          editingAccount.initial_balance_cents,
                        )
                      : "0,00"
                  }
                  placeholder="0,00"
                  className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-normal tabular-nums text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                  Válido a partir de
                </label>
                <input
                  type="date"
                  name="balanceDate"
                  required
                  defaultValue={editingAccount?.balance_date ?? todayIso}
                  className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Lançamentos anteriores à data informada não serão somados de
              novo ao saldo desta conta.
            </p>

            {saveState && !saveState.ok && saveState.message && (
              <p className="text-[12px] font-medium text-[var(--danger)]">{saveState.message}</p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => setShowAccountModal(false)}
              className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savePending}
              className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] transition-opacity hover:brightness-110 disabled:opacity-60"
            >
              {savePending ? "Salvando..." : "Salvar conta"}
            </button>
          </div>
        </form>
      </MotionSheet>

      {/* Modal Ajustar Saldo */}
      <MotionSheet
        open={Boolean(adjustingSummary)}
        onClose={() => setAdjustingSummary(null)}
        ariaLabel={
          (adjustingSummary ?? lastAdjustingSummary)
            ? `Ajustar saldo de ${(adjustingSummary ?? lastAdjustingSummary)!.account.name}`
            : "Ajustar saldo"
        }
        maxWidthClass="max-w-md"
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        {(adjustingSummary ?? lastAdjustingSummary) && (() => {
          const activeAdjust = (adjustingSummary ?? lastAdjustingSummary)!;
          return (
            <>
              <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2.5 pt-1 sm:px-5 sm:pt-2">
                <h2 className="truncate text-[16px] font-medium text-[var(--fg)]">
                  Ajustar saldo · {activeAdjust.account.name}
                </h2>
                <button
                  type="button"
                  aria-label="Fechar"
                  onClick={() => setAdjustingSummary(null)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form
                action={adjustFormAction}
                className="flex min-h-0 flex-1 flex-col overflow-hidden"
              >
                <div className="panel-scroll-body space-y-3.5 px-4 pb-4 pt-1 sm:px-5">
                  <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                    Saldo atual registrado:{" "}
                    <span className="font-medium text-[var(--fg)]">
                      {formatMoney(activeAdjust.currentBalanceCents)}
                    </span>
                    . Informe o valor real que está na conta agora e registraremos o
                    ajuste da diferença.
                  </p>

                  <input type="hidden" name="planId" value={planId} />
                  <input
                    type="hidden"
                    name="accountId"
                    value={activeAdjust.account.id}
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                        Novo saldo (R$)
                      </label>
                      <input
                        name="desiredBalance"
                        required
                        inputMode="decimal"
                        defaultValue={centsToInput(
                          activeAdjust.currentBalanceCents,
                        )}
                        className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-normal tabular-nums text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                        Data do ajuste
                      </label>
                      <input
                        type="date"
                        name="date"
                        required
                        defaultValue={todayIso}
                        className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                      Observação (opcional)
                    </label>
                    <input
                      name="notes"
                      maxLength={300}
                      placeholder="Ex.: Conferência do extrato"
                      className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  {adjustState && !adjustState.ok && adjustState.message && (
                    <p className="anim-shake text-[12px] font-medium text-[var(--danger)]">{adjustState.message}</p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-3 sm:px-5">
                  <button
                    type="button"
                    onClick={() => setAdjustingSummary(null)}
                    className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={adjustPending}
                    className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] transition-opacity hover:brightness-110 disabled:opacity-60"
                  >
                    {adjustPending ? "Ajustando..." : "Confirmar ajuste"}
                  </button>
                </div>
              </form>
            </>
          );
        })()}
      </MotionSheet>

      {/* Modal Transferência entre Contas */}
      <MotionSheet
        open={showTransferModal}
        onClose={() => setShowTransferModal(false)}
        ariaLabel="Transferir entre contas"
        maxWidthClass="max-w-md"
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2.5 pt-1 sm:px-5 sm:pt-2">
          <h2 className="text-[16px] font-medium text-[var(--fg)]">Transferir entre contas</h2>
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => setShowTransferModal(false)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          action={transferFormAction}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="panel-scroll-body space-y-3.5 px-4 pb-4 pt-1 sm:px-5">
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              A transferência atualiza o saldo das duas contas sem contar como
              gasto nem como entrada nos seus relatórios.
            </p>

            <input type="hidden" name="planId" value={planId} />

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                  De (origem)
                </label>
                <select
                  name="fromAccountId"
                  required
                  defaultValue={accounts[0]?.id ?? ""}
                  className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                  Para (destino)
                </label>
                <select
                  name="toAccountId"
                  required
                  defaultValue={accounts[1]?.id ?? accounts[0]?.id ?? ""}
                  className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                  Valor (R$)
                </label>
                <input
                  name="amount"
                  required
                  inputMode="decimal"
                  placeholder="0,00"
                  className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-normal tabular-nums text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                  Data
                </label>
                <input
                  type="date"
                  name="date"
                  required
                  defaultValue={todayIso}
                  className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[12px] font-normal text-[var(--fg-muted)]">
                Observação (opcional)
              </label>
              <input
                name="notes"
                maxLength={300}
                placeholder="Ex.: Reserva mensal"
                className="h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {transferState && !transferState.ok && transferState.message && (
              <p className="text-[12px] font-medium text-[var(--danger)]">{transferState.message}</p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => setShowTransferModal(false)}
              className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={transferPending}
              className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] transition-opacity hover:brightness-110 disabled:opacity-60"
            >
              {transferPending ? "Transferindo..." : "Transferir"}
            </button>
          </div>
        </form>
      </MotionSheet>

      {/* Modal Vincular Lançamentos Antigos à Conta */}
      <MotionSheet
        open={Boolean(linkingAccount)}
        onClose={() => setLinkingAccount(null)}
        ariaLabel={
          (linkingAccount ?? lastLinkingAccount)
            ? `Vincular lançamentos a ${(linkingAccount ?? lastLinkingAccount)!.name}`
            : "Vincular lançamentos"
        }
        maxWidthClass="max-w-lg"
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        {(linkingAccount ?? lastLinkingAccount) && (() => {
          const activeLink = (linkingAccount ?? lastLinkingAccount)!;
          return (
            <>
              <div className="shrink-0 px-4 pb-2.5 pt-1 sm:px-5 sm:pt-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="truncate text-[16px] font-medium text-[var(--fg)]">
                    Vincular lançamentos · {activeLink.name}
                  </h2>
                  <button
                    type="button"
                    aria-label="Fechar"
                    onClick={() => setLinkingAccount(null)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-1 text-[12px] font-normal text-[var(--fg-muted)]">
                  Opcional: escolha lançamentos sem conta para organizar seu
                  histórico. Lançamentos anteriores a{" "}
                  {formatIsoDateBr(activeLink.balance_date)} não alteram o saldo
                  inicial.
                </p>
              </div>

              <div className="panel-scroll-body space-y-1.5 px-4 py-3 sm:px-5">
                {unlinkedTransactions.map((tx) => {
                  const checked = selectedLegacyIds.includes(tx.id);
                  return (
                    <label
                      key={tx.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[13px] hover:border-[var(--border-strong)]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedLegacyIds((prev) => [...prev, tx.id]);
                            } else {
                              setSelectedLegacyIds((prev) =>
                                prev.filter((id) => id !== tx.id),
                              );
                            }
                          }}
                          className="h-4 w-4 rounded accent-[var(--accent)]"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[var(--fg)]">{tx.description}</p>
                          <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                            {formatIsoDateBr(tx.date)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-medium tabular-nums ${
                          tx.type === "income"
                            ? "text-[var(--success)]"
                            : "text-[var(--fg)]"
                        }`}
                      >
                        {formatMoney(tx.amount_cents)}
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="flex shrink-0 items-center gap-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-3 sm:px-5">
                <button
                  type="button"
                  onClick={() => setLinkingAccount(null)}
                  className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isPending || selectedLegacyIds.length === 0}
                  onClick={handleConfirmLinkLegacy}
                  className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] transition-opacity hover:brightness-110 disabled:opacity-50"
                >
                  Vincular ({selectedLegacyIds.length})
                </button>
              </div>
            </>
          );
        })()}
      </MotionSheet>

      {/* Modal Detalhamento "Se nada entrar" (pendências vinculadas à conta + entradas previstas) */}
      <MotionSheet
        open={Boolean(pendingDetailTarget)}
        onClose={() => setPendingDetailTarget(null)}
        ariaLabelledBy="pending-detail-title"
        maxWidthClass="max-w-lg"
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        {(() => {
          const targetSummary =
            pendingDetailTarget && pendingDetailTarget !== "all"
              ? overview.summaries.find(
                  (s) => s.account.id === pendingDetailTarget,
                ) ?? null
              : null;

          const items = targetSummary
            ? (pendingItemsByAccount.get(targetSummary.account.id) ?? [])
            : Array.from(pendingItemsByAccount.values())
                .flat()
                .sort((a, b) => a.date.localeCompare(b.date));

          const currentMonthItems = items.filter(
            (t) => t.date.slice(0, 7) === currentMonth,
          );
          const futureMonthItems = items.filter(
            (t) => t.date.slice(0, 7) > currentMonth,
          );
          const pastMonthItems = items.filter(
            (t) => t.date.slice(0, 7) < currentMonth,
          );

          const currentBalance = targetSummary
            ? targetSummary.currentBalanceCents
            : overview.totalCurrentBalanceCents;
          const projectedIfNothingEnters = targetSummary
            ? targetSummary.projectedBalanceCents
            : overview.totalProjectedBalanceCents;
          const sumSigned = (list: TransactionRow[]) =>
            list.reduce(
              (acc, t) =>
                acc + (t.type === "income" ? t.amount_cents : -t.amount_cents),
              0,
            );
          const currentMonthDelta = sumSigned(currentMonthItems);
          const futureMonthsDelta = sumSigned(futureMonthItems);
          const pastMonthsDelta = sumSigned(pastMonthItems);
          const monthIfNothingEnters =
            currentBalance + pastMonthsDelta + currentMonthDelta;

          return (
            <>
              <div className="flex shrink-0 items-center justify-between border-b-[0.5px] border-[var(--border)] px-5 pb-3.5 pt-3 sm:px-6 sm:pt-4">
                <div className="min-w-0">
                  <h2
                    id="pending-detail-title"
                    className="truncate text-[16px] font-medium text-[var(--fg)]"
                  >
                    {targetSummary
                      ? `Detalhe · ${targetSummary.account.name}`
                      : "Detalhe das contas"}
                  </h2>
                  <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                    Tudo o que está somando em &ldquo;Se nada entrar&rdquo;
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingDetailTarget(null)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  aria-label="Fechar detalhamento"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="panel-scroll-body space-y-4 px-5 py-4 text-[13px] sm:px-6">
                {/* Resumo numérico direto */}
                <div className="space-y-2 rounded-[18px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-4 tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--fg-muted)]">Em conta hoje</span>
                    <span className="font-medium text-[var(--fg)]">
                      <MoneyValue cents={currentBalance} />
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--fg-muted)]">
                      Pendências neste mês ({currentMonthItems.length})
                    </span>
                    <span className="font-medium text-[var(--danger)]">
                      <MoneyValue cents={currentMonthDelta} />
                    </span>
                  </div>
                  {futureMonthItems.length > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--fg-muted)]">
                        Pendências em meses futuros ({futureMonthItems.length})
                      </span>
                      <span className="font-medium text-[var(--danger)]">
                        <MoneyValue cents={futureMonthsDelta} />
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 border-t-[0.5px] border-[var(--border)] pt-2">
                    <span className="font-medium text-[var(--fg)]">
                      Se nada entrar (todos os meses)
                    </span>
                    <span
                      className={`font-medium ${
                        projectedIfNothingEnters < 0
                          ? "text-[var(--danger)]"
                          : "text-[var(--success)]"
                      }`}
                    >
                      <MoneyValue cents={projectedIfNothingEnters} />
                    </span>
                  </div>
                  {futureMonthItems.length > 0 && (
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="text-[var(--fg-muted)]">
                        Apenas este mês (se nada entrar)
                      </span>
                      <span
                        className={`font-medium ${
                          monthIfNothingEnters < 0
                            ? "text-[var(--danger)]"
                            : "text-[var(--fg)]"
                        }`}
                      >
                        <MoneyValue cents={monthIfNothingEnters} />
                      </span>
                    </div>
                  )}
                </div>

                {/* Entradas previstas no mês (contexto do Salário/13º) */}
                {expectedIncomesCurrentMonth.length > 0 && (
                  <div className="space-y-1.5 rounded-[18px] border-[0.5px] border-[var(--success)]/30 bg-[var(--success)]/10 p-3.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--fg)]">
                        Entradas previstas neste mês (Salário / extras)
                      </span>
                      <span className="font-medium tabular-nums text-[var(--success)]">
                        <MoneyValue
                          cents={expectedIncomesCurrentMonthCents}
                          prefix="+"
                        />
                      </span>
                    </div>
                    <ul className="space-y-1 pt-1 text-[var(--fg-muted)]">
                      {expectedIncomesCurrentMonth.map((ev) => (
                        <li
                          key={ev.id}
                          className="flex items-center justify-between gap-2 tabular-nums"
                        >
                          <span className="truncate">
                            {ev.label} · {formatIsoDateBr(ev.adjustedDate)}
                          </span>
                          <span className="shrink-0 font-medium text-[var(--success)]">
                            <MoneyValue cents={ev.amountCents} prefix="+" />
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="pt-1 text-[11px] text-[var(--fg-muted)]">
                      Essas entradas já aparecem em Início, Gastos e Previsão, mas só entram no saldo da conta quando você registrar o recebimento.
                    </p>
                  </div>
                )}

                {/* Lista detalhada das pendências vinculadas à conta */}
                <div className="space-y-2">
                  <p className="text-[12px] font-medium text-[var(--fg-muted)]">
                    Lançamentos pendentes vinculados ({items.length})
                  </p>
                  {items.length === 0 ? (
                    <p className="text-[12px] text-[var(--fg-muted)]">
                      Nenhuma pendência vinculada.
                    </p>
                  ) : (
                    <ul className="divide-y-[0.5px] divide-[var(--border)] rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5">
                      {items.map((tx) => (
                        <li
                          key={tx.id}
                          className="flex items-center justify-between gap-3 py-2.5 text-[12px]"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[var(--fg)]">
                              {tx.description}
                            </p>
                            <p className="tabular-nums text-[var(--fg-muted)]">
                              {formatIsoDateBr(tx.date)}
                              {tx.date.slice(0, 7) > currentMonth
                                ? " · mês futuro"
                                : ""}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 font-medium tabular-nums ${
                              tx.type === "income"
                                ? "text-[var(--success)]"
                                : "text-[var(--danger)]"
                            }`}
                          >
                            <MoneyValue
                              cents={tx.amount_cents}
                              prefix={tx.type === "income" ? "+" : "-"}
                            />
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 justify-end border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-5 py-3 sm:px-6">
                <button
                  type="button"
                  onClick={() => setPendingDetailTarget(null)}
                  className="h-10 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-5 text-[13px] font-medium text-[var(--fg)]"
                >
                  Fechar
                </button>
              </div>
            </>
          );
        })()}
      </MotionSheet>
    </div>
  );
}
