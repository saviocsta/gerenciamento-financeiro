/**
 * Regra pura (server + client) que decide se o assistente de primeiro uso deve aparecer.
 * Mantida fora de arquivos "use client" para poder ser chamada em Server Components
 * sem disparar o erro React #441.
 */
export function shouldShowFirstUseOnboarding(params: {
  onboardingCompleted: boolean;
  transactionsCount: number;
  paySchedulesCount: number;
  accountsCount: number;
  creditCardsCount: number;
}): boolean {
  if (params.onboardingCompleted) return false;
  return (
    params.transactionsCount === 0 &&
    params.paySchedulesCount === 0 &&
    params.accountsCount === 0 &&
    params.creditCardsCount === 0
  );
}
