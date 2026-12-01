"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import {
  ArrowLeftRight,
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
import { MoneyValue, usePrivacy } from "@/components/privacy/privacy-provider";
import { EmptyState } from "@/components/ui/empty-state";
import {
  computeAccountsOverview,
  getEntityInitials,
  type AccountBalanceSummary,
} from "@/lib/finance/accounts";
import { formatIsoDateBr } from "@/lib/finance/dates";
import type { AccountRow, TransactionRow } from "@/lib/supabase/types";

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
  openNewOnMount?: boolean;
}

export function AccountsManager({
  planId,
  todayIso,
  accounts,
  transactions,
  openNewOnMount = false,
}: AccountsManagerProps) {
  const { formatMoney } = usePrivacy();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);

  const [showAccountModal, setShowAccountModal] = useState(openNewOnMount);
  const [editingAccount, setEditingAccount] = useState<AccountRow | null>(null);
  const [selectedColor, setSelectedColor] = useState("#0F766E");

  const [adjustingSummary, setAdjustingSummary] =
    useState<AccountBalanceSummary | null>(null);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [linkingAccount, setLinkingAccount] = useState<AccountRow | null>(null);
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
      {feedback && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-700 dark:text-emerald-300">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 hover:bg-emerald-500/15"
            aria-label="Fechar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Resumo consolidado das contas */}
      <div className="card-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--fg-muted)]">
              Total nas contas ({overview.summaries.length})
            </p>
            <p className="mt-1 text-2xl font-bold tracking-tight">
              <MoneyValue
                cents={overview.totalCurrentBalanceCents}
              />
            </p>
            {overview.totalProjectedBalanceCents !==
              overview.totalCurrentBalanceCents && (
              <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                Projetado com pendentes:{" "}
                <span className="font-medium text-[var(--fg)]">
                  <MoneyValue
                    cents={overview.totalProjectedBalanceCents}
                  />
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {accounts.length >= 2 && (
              <button
                type="button"
                onClick={() => setShowTransferModal(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Transferir
              </button>
            )}
            <button
              type="button"
              onClick={openCreateAccount}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-fg)] hover:opacity-95"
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
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)]"
            >
              <Plus className="h-4 w-4" />
              Cadastrar primeira conta
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {overview.summaries.map((summary) => {
            const rawAcc = accounts.find((a) => a.id === summary.account.id)!;
            return (
              <div
                key={summary.account.id}
                className="card-surface flex flex-col justify-between gap-3 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white shadow-xs"
                      style={{ backgroundColor: summary.account.color }}
                    >
                      {getEntityInitials(summary.account.name)}
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold">
                        {summary.account.name}
                      </h3>
                      <p className="text-[11px] text-[var(--fg-muted)]">
                        Saldo válido desde{" "}
                        {formatIsoDateBr(summary.account.balanceDate)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-base font-bold ${
                        summary.currentBalanceCents < 0
                          ? "text-rose-500"
                          : "text-[var(--fg)]"
                      }`}
                    >
                      <MoneyValue
                        cents={summary.currentBalanceCents}
                      />
                    </p>
                    {summary.pendingNetCents !== 0 && (
                      <p className="text-[11px] text-[var(--fg-muted)]">
                        Previsto:{" "}
                        <MoneyValue
                          cents={summary.projectedBalanceCents}
                        />
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)]/60 pt-2.5">
                  <button
                    type="button"
                    onClick={() => setAdjustingSummary(summary)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
                  >
                    <Scale className="h-3.5 w-3.5" />
                    Ajustar saldo
                  </button>
                  {unlinkedTransactions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setLinkingAccount(rawAcc);
                        setSelectedLegacyIds([]);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Vincular antigos
                    </button>
                  )}
                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditAccount(rawAcc)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                      aria-label={`Editar conta ${summary.account.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDeleteAccount(rawAcc)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-rose-500/10 hover:text-rose-500"
                      aria-label={`Remover conta ${summary.account.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Criar/Editar Conta */}
      {showAccountModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingAccount ? "Editar conta" : "Nova conta"}
          className="glass-overlay anim-overlay fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAccountModal(false);
          }}
        >
          <div className="glass-panel anim-sheet flex w-full max-w-md flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-2xl">
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[var(--border)] px-5 pb-3.5 pt-4">
              <h2 className="text-base font-bold">
                {editingAccount ? "Editar conta" : "Nova conta"}
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setShowAccountModal(false)}
                className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              action={saveFormAction}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <div className="panel-scroll-body space-y-3.5 px-5 py-4">
                <input type="hidden" name="planId" value={planId} />
                {editingAccount && (
                  <input
                    type="hidden"
                    name="accountId"
                    value={editingAccount.id}
                  />
                )}
                <input type="hidden" name="color" value={selectedColor} />

                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                    Nome da conta
                  </label>
                  <input
                    name="name"
                    required
                    maxLength={60}
                    defaultValue={editingAccount?.name ?? ""}
                    placeholder="Ex.: Nubank, Itaú, Carteira"
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--fg-muted)]">
                    Cor da conta
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {ACCOUNT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSelectedColor(c)}
                        className={`h-7 w-7 rounded-full border-2 ring-1 ring-white/30 transition ${
                          selectedColor === c
                            ? "scale-110 border-[var(--fg)]"
                            : "border-transparent"
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={`Cor ${c}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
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
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                      Válido a partir de
                    </label>
                    <input
                      type="date"
                      name="balanceDate"
                      required
                      defaultValue={editingAccount?.balance_date ?? todayIso}
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-[var(--fg-muted)]">
                  Lançamentos anteriores à data informada não serão somados de
                  novo ao saldo desta conta.
                </p>

                {saveState && !saveState.ok && saveState.message && (
                  <p className="text-xs text-rose-500">{saveState.message}</p>
                )}
              </div>

              <div className="shrink-0 flex justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => setShowAccountModal(false)}
                  className="h-10 rounded-xl border border-[var(--border)] px-4 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savePending}
                  className="h-10 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-60"
                >
                  {savePending ? "Salvando..." : "Salvar conta"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Ajustar Saldo */}
      {adjustingSummary && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Ajustar saldo de ${adjustingSummary.account.name}`}
          className="glass-overlay anim-overlay fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdjustingSummary(null);
          }}
        >
          <div className="glass-panel anim-sheet flex w-full max-w-md flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-2xl">
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[var(--border)] px-5 pb-3.5 pt-4">
              <h2 className="text-base font-bold">
                Ajustar saldo · {adjustingSummary.account.name}
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setAdjustingSummary(null)}
                className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              action={adjustFormAction}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <div className="panel-scroll-body space-y-3 px-5 py-4">
                <p className="text-xs text-[var(--fg-muted)]">
                  Saldo atual registrado:{" "}
                  <strong className="text-[var(--fg)]">
                    {formatMoney(adjustingSummary.currentBalanceCents)}
                  </strong>
                  . Informe o valor real que está na conta agora e registraremos o
                  ajuste da diferença.
                </p>

                <input type="hidden" name="planId" value={planId} />
                <input
                  type="hidden"
                  name="accountId"
                  value={adjustingSummary.account.id}
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                      Novo saldo (R$)
                    </label>
                    <input
                      name="desiredBalance"
                      required
                      inputMode="decimal"
                      defaultValue={centsToInput(
                        adjustingSummary.currentBalanceCents,
                      )}
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                      Data do ajuste
                    </label>
                    <input
                      type="date"
                      name="date"
                      required
                      defaultValue={todayIso}
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                    Observação (opcional)
                  </label>
                  <input
                    name="notes"
                    maxLength={300}
                    placeholder="Ex.: Conferência do extrato"
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                  />
                </div>

                {adjustState && !adjustState.ok && adjustState.message && (
                  <p className="text-xs text-rose-500">{adjustState.message}</p>
                )}
              </div>

              <div className="shrink-0 flex justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => setAdjustingSummary(null)}
                  className="h-10 rounded-xl border border-[var(--border)] px-4 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={adjustPending}
                  className="h-10 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-60"
                >
                  {adjustPending ? "Ajustando..." : "Confirmar ajuste"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Transferência entre Contas */}
      {showTransferModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Transferir entre contas"
          className="glass-overlay anim-overlay fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowTransferModal(false);
          }}
        >
          <div className="glass-panel anim-sheet flex w-full max-w-md flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-2xl">
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[var(--border)] px-5 pb-3.5 pt-4">
              <h2 className="text-base font-bold">Transferir entre contas</h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setShowTransferModal(false)}
                className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              action={transferFormAction}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <div className="panel-scroll-body space-y-3 px-5 py-4">
                <p className="text-xs text-[var(--fg-muted)]">
                  A transferência atualiza o saldo das duas contas sem contar como
                  gasto nem como entrada nos seus relatórios.
                </p>

                <input type="hidden" name="planId" value={planId} />

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                      De (origem)
                    </label>
                    <select
                      name="fromAccountId"
                      required
                      defaultValue={accounts[0]?.id ?? ""}
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                      Para (destino)
                    </label>
                    <select
                      name="toAccountId"
                      required
                      defaultValue={accounts[1]?.id ?? accounts[0]?.id ?? ""}
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                      Valor (R$)
                    </label>
                    <input
                      name="amount"
                      required
                      inputMode="decimal"
                      placeholder="0,00"
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                      Data
                    </label>
                    <input
                      type="date"
                      name="date"
                      required
                      defaultValue={todayIso}
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--fg-muted)]">
                    Observação (opcional)
                  </label>
                  <input
                    name="notes"
                    maxLength={300}
                    placeholder="Ex.: Reserva mensal"
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                  />
                </div>

                {transferState && !transferState.ok && transferState.message && (
                  <p className="text-xs text-rose-500">{transferState.message}</p>
                )}
              </div>

              <div className="shrink-0 flex justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="h-10 rounded-xl border border-[var(--border)] px-4 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={transferPending}
                  className="h-10 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-60"
                >
                  {transferPending ? "Transferindo..." : "Transferir"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Vincular Lançamentos Antigos à Conta */}
      {linkingAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Vincular lançamentos a ${linkingAccount.name}`}
          className="glass-overlay anim-overlay fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLinkingAccount(null);
          }}
        >
          <div className="glass-panel anim-sheet flex w-full max-w-lg flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-2xl">
            <div className="shrink-0 border-b border-[var(--border)] px-5 pb-3 pt-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">
                  Vincular lançamentos · {linkingAccount.name}
                </h2>
                <button
                  type="button"
                  aria-label="Fechar"
                  onClick={() => setLinkingAccount(null)}
                  className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">
                Opcional: escolha lançamentos sem conta para organizar seu
                histórico. Lançamentos anteriores a{" "}
                {formatIsoDateBr(linkingAccount.balance_date)} não alteram o saldo
                inicial.
              </p>
            </div>

            <div className="panel-scroll-body space-y-1.5 px-5 py-3">
              {unlinkedTransactions.map((tx) => {
                const checked = selectedLegacyIds.includes(tx.id);
                return (
                  <label
                    key={tx.id}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--border)]/70 px-3 py-2 text-xs hover:bg-[var(--surface-muted)]/60"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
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
                      />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{tx.description}</p>
                        <p className="text-[11px] text-[var(--fg-muted)]">
                          {formatIsoDateBr(tx.date)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 font-semibold ${
                        tx.type === "income"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-[var(--fg)]"
                      }`}
                    >
                      {formatMoney(tx.amount_cents)}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="shrink-0 flex items-center justify-between gap-2 border-t border-[var(--border)] px-5 py-3.5">
              <span className="text-xs text-[var(--fg-muted)]">
                {selectedLegacyIds.length} selecionado(s)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setLinkingAccount(null)}
                  className="h-9 rounded-xl border border-[var(--border)] px-3.5 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isPending || selectedLegacyIds.length === 0}
                  onClick={handleConfirmLinkLegacy}
                  className="h-9 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-fg)] disabled:opacity-50"
                >
                  Vincular selecionados
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
