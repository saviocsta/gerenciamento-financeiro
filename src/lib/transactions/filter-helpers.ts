export interface TransactionFilterSummaryInput {
  typeFilter: "all" | "income" | "expense" | "savings";
  statusFilter: "all" | "paid" | "pending";
  categoryFilter: string;
  mandatoryOnly: boolean;
}

export function countActiveTransactionFilters(
  input: TransactionFilterSummaryInput,
): number {
  let count = 0;
  if (input.typeFilter !== "all") count += 1;
  if (input.statusFilter !== "all") count += 1;
  if (input.categoryFilter !== "all") count += 1;
  if (input.mandatoryOnly) count += 1;
  return count;
}

export function getPeriodBalanceLabel(params: {
  statusFilter: "all" | "paid" | "pending";
  includePreviousBalance: boolean;
  monthFilter: string;
}): string {
  const { statusFilter, includePreviousBalance, monthFilter } = params;
  const hasMonth = Boolean(monthFilter);

  if (includePreviousBalance && hasMonth) {
    if (statusFilter === "paid") return "Saldo acumulado dos pagos";
    if (statusFilter === "pending") return "Saldo acumulado dos pendentes";
    return "Saldo acumulado";
  }

  if (statusFilter === "paid") return "Saldo dos pagos";
  if (statusFilter === "pending") return "Saldo dos pendentes";
  if (!hasMonth) return "Saldo de todos os meses";
  return "Saldo do mês";
}
