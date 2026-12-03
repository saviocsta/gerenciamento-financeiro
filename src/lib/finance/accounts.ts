/**
 * Motor determinístico de contas bancárias / carteiras em centavos inteiros.
 *
 * Regras principais:
 * - O saldo inicial (`initialBalanceCents`) é válido a partir de `balanceDate` (YYYY-MM-DD).
 *   Lançamentos com data anterior a `balanceDate` não são somados novamente.
 * - Compras no cartão de crédito (`creditCardId != null`) não debitam da conta bancária
 *   no ato da compra — apenas o pagamento da fatura (`statementPaymentId != null`) debita da conta.
 * - Transferências entre contas (`transferGroupId != null`) movimentam os saldos das duas contas,
 *   mas são neutras nos totais globais de entradas e saídas do planejamento.
 */

import { isCardCreditTx, isIncludedInManualStatementTx } from "./credit-cards";
import { assertSafeCents, type Cents } from "./money";

export type PaymentMethod =
  | "pix"
  | "debit"
  | "credit"
  | "cash"
  | "transfer"
  | "boleto"
  | "other";

export type FormPaymentMethod = PaymentMethod | "pix_credit";

export const PAYMENT_METHOD_LABELS: Record<FormPaymentMethod, string> = {
  pix: "Pix",
  debit: "Débito",
  credit: "Cartão de crédito",
  pix_credit: "Pix no crédito",
  cash: "Dinheiro",
  transfer: "Transferência",
  boleto: "Boleto",
  other: "Outro",
};

export const PAYMENT_METHOD_OPTIONS: readonly {
  value: FormPaymentMethod;
  label: string;
}[] = [
  { value: "pix", label: "Pix" },
  { value: "debit", label: "Débito" },
  { value: "credit", label: "Cartão de crédito" },
  { value: "pix_credit", label: "Pix no crédito" },
  { value: "cash", label: "Dinheiro" },
  { value: "boleto", label: "Boleto" },
  { value: "transfer", label: "Transferência" },
  { value: "other", label: "Outro" },
];

export function isCreditCardPaymentMethod(method: string): boolean {
  return method === "credit" || method === "pix_credit";
}

export interface AccountInput {
  id: string;
  name: string;
  color: string;
  initialBalanceCents: Cents;
  balanceDate: string; // YYYY-MM-DD
  isActive: boolean;
  sortOrder?: number;
}

export interface AccountTransactionInput {
  id: string;
  accountId?: string | null;
  creditCardId?: string | null;
  type: "income" | "expense" | "savings";
  amountCents: Cents;
  date: string; // YYYY-MM-DD
  status: "paid" | "pending";
  transferGroupId?: string | null;
  statementPaymentId?: string | null;
}

export interface AccountBalanceSummary {
  account: AccountInput;
  /** Saldo atual considerando apenas movimentações pagas com data >= balanceDate */
  currentBalanceCents: Cents;
  /** Saldo projetado considerando pagas + pendentes com data >= balanceDate */
  projectedBalanceCents: Cents;
  /** Total de entradas pagas na conta desde balanceDate */
  paidInflowsCents: Cents;
  /** Total de saídas pagas na conta desde balanceDate */
  paidOutflowsCents: Cents;
  /** Variação líquida de lançamentos pendentes na conta desde balanceDate */
  pendingNetCents: Cents;
  /** Quantidade de lançamentos vinculados anteriores a balanceDate (ignorados para evitar duplicidade) */
  ignoredOlderCount: number;
}

export interface AccountsOverview {
  summaries: AccountBalanceSummary[];
  totalCurrentBalanceCents: Cents;
  totalProjectedBalanceCents: Cents;
}

/**
 * Retorna true quando a transação NÃO deve entrar nos totais globais de entradas/saídas
 * do planejamento (transferência entre contas, pagamento de fatura de cartão, ou compra
 * individual marcada como já incluída em uma fatura manual do mesmo mês).
 */
export function isNeutralForBudgetTotals(tx: {
  transferGroupId?: string | null;
  statementPaymentId?: string | null;
  transfer_group_id?: string | null;
  statement_payment_id?: string | null;
  notes?: string | null;
  includedInManualStatement?: boolean;
}): boolean {
  return (
    Boolean(tx.transferGroupId ?? tx.transfer_group_id) ||
    Boolean(tx.statementPaymentId ?? tx.statement_payment_id) ||
    isIncludedInManualStatementTx(tx) ||
    isCardCreditTx(tx)
  );
}

/**
 * Calcula o saldo atual e projetado de uma conta respeitando `balanceDate`.
 */
export function computeAccountBalance(
  account: AccountInput,
  transactions: readonly AccountTransactionInput[],
): AccountBalanceSummary {
  let paidInflowsCents = 0;
  let paidOutflowsCents = 0;
  let pendingNetCents = 0;
  let ignoredOlderCount = 0;

  for (const tx of transactions) {
    if (tx.accountId !== account.id) continue;
    // Compras feitas no cartão de crédito não debitam da conta bancária; o pagamento da fatura sim
    if (tx.creditCardId && !tx.statementPaymentId) continue;

    if (tx.date < account.balanceDate) {
      ignoredOlderCount += 1;
      continue;
    }

    const signedDelta =
      tx.type === "income" ? tx.amountCents : -tx.amountCents;

    if (tx.status === "paid") {
      if (tx.type === "income") {
        paidInflowsCents = assertSafeCents(paidInflowsCents + tx.amountCents);
      } else {
        paidOutflowsCents = assertSafeCents(paidOutflowsCents + tx.amountCents);
      }
    } else {
      pendingNetCents = assertSafeCents(pendingNetCents + signedDelta);
    }
  }

  const currentBalanceCents = assertSafeCents(
    account.initialBalanceCents + paidInflowsCents - paidOutflowsCents,
  );
  const projectedBalanceCents = assertSafeCents(
    currentBalanceCents + pendingNetCents,
  );

  return {
    account,
    currentBalanceCents,
    projectedBalanceCents,
    paidInflowsCents,
    paidOutflowsCents,
    pendingNetCents,
    ignoredOlderCount,
  };
}

/**
 * Calcula o resumo consolidado de todas as contas ativas do planejamento.
 */
export function computeAccountsOverview(
  accounts: readonly AccountInput[],
  transactions: readonly AccountTransactionInput[],
): AccountsOverview {
  const activeAccounts = accounts.filter((a) => a.isActive);
  const summaries = activeAccounts.map((acc) =>
    computeAccountBalance(acc, transactions),
  );

  let totalCurrentBalanceCents = 0;
  let totalProjectedBalanceCents = 0;

  for (const item of summaries) {
    totalCurrentBalanceCents = assertSafeCents(
      totalCurrentBalanceCents + item.currentBalanceCents,
    );
    totalProjectedBalanceCents = assertSafeCents(
      totalProjectedBalanceCents + item.projectedBalanceCents,
    );
  }

  return {
    summaries,
    totalCurrentBalanceCents,
    totalProjectedBalanceCents,
  };
}

/**
 * Calcula o lançamento de ajuste necessário para levar o saldo atual da conta
 * ao valor desejado pelo usuário ("Ajustar saldo").
 */
export function computeBalanceAdjustment(
  currentBalanceCents: Cents,
  desiredBalanceCents: Cents,
): {
  deltaCents: Cents;
  type: "income" | "expense";
  amountCents: Cents;
} {
  const deltaCents = assertSafeCents(desiredBalanceCents - currentBalanceCents);
  return {
    deltaCents,
    type: deltaCents >= 0 ? "income" : "expense",
    amountCents: assertSafeCents(Math.abs(deltaCents)),
  };
}

/**
 * Retorna iniciais curtas (2 letras) para exibir no avatar colorido da conta ou cartão.
 */
export function getEntityInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "MB";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}
