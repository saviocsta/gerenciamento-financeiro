/**
 * Motores determinísticos da Fase 1:
 * 1) Resumo do Mês (usando exatamente o mesmo cálculo de entradas automáticas + lançamentos)
 * 2) Simulador rápido "Posso comprar?" (à vista ou parcelado sobre ciclo + previsão)
 * 3) Sugestão local de categoria a partir de lançamentos anteriores (zero IA paga)
 */

import type { HolidayEntry } from "./business-days";
import {
  addYearMonths,
  calculateMonthlyForecast,
  parseYearMonth,
} from "./forecast";
import { assertSafeCents, sumCents, type Cents } from "./money";
import {
  buildEffectivePayEvents,
  calculatePayCycleSummary,
  isUnconfirmedPastExpectedEvent,
  type CycleTransactionItem,
  type PayEventItem,
  type ResolvedPayScheduleInput,
} from "./pay-cycles";

export interface SummaryCategorySlice {
  categoryId: string;
  name: string;
  color: string;
  icon: string;
  cents: Cents;
  sharePct: number;
}

export interface MonthlySummaryReport {
  month: string; // YYYY-MM
  previousMonth: string; // YYYY-MM
  incomeCents: Cents;
  autoIncomeCents: Cents;
  manualIncomeCents: Cents;
  expenseCents: Cents;
  savingsCents: Cents;
  remainingCents: Cents;
  topCategories: SummaryCategorySlice[];
  comparison: {
    prevIncomeCents: Cents;
    prevExpenseCents: Cents;
    prevRemainingCents: Cents;
    incomeDeltaCents: Cents;
    expenseDeltaCents: Cents;
    remainingDeltaCents: Cents;
    expenseDeltaPct: number | null;
  };
}

export interface SummaryTransactionInput extends CycleTransactionItem {
  categoryId: string | null;
  description?: string;
  installmentTotal?: number | null;
}

export interface SummaryCategoryInput {
  id: string;
  name: string;
  color: string;
  icon: string;
}

function computeMonthBucket(params: {
  month: string;
  schedules: readonly ResolvedPayScheduleInput[];
  manualEvents: readonly PayEventItem[];
  transactions: readonly SummaryTransactionInput[];
  customHolidays: readonly HolidayEntry[];
  todayIso?: string;
}) {
  const { month, schedules, manualEvents, transactions, customHolidays, todayIso } =
    params;
  const events = buildEffectivePayEvents(
    schedules,
    manualEvents,
    [parseYearMonth(month)],
    customHolidays,
  );
  const autoIncomeCents = sumCents(
    events
      .filter(
        (ev) =>
          ev.amountCents > 0 &&
          ev.adjustedDate.slice(0, 7) === month &&
          !(todayIso && isUnconfirmedPastExpectedEvent(ev, todayIso)),
      )
      .map((ev) => ev.amountCents),
  );

  const monthTx = transactions.filter(
    (t) =>
      t.date.slice(0, 7) === month &&
      !t.isCltPayrollLoan &&
      !t.isNeutralTransferOrCardPayment,
  );
  const manualIncomeCents = sumCents(
    monthTx.filter((t) => t.type === "income").map((t) => t.amountCents),
  );
  const expenseTx = monthTx.filter((t) => t.type === "expense");
  const expenseCents = sumCents(expenseTx.map((t) => t.amountCents));
  const savingsCents = sumCents(
    monthTx.filter((t) => t.type === "savings").map((t) => t.amountCents),
  );
  const incomeCents = assertSafeCents(autoIncomeCents + manualIncomeCents);
  const remainingCents = assertSafeCents(incomeCents - expenseCents - savingsCents);

  return {
    autoIncomeCents,
    manualIncomeCents,
    incomeCents,
    expenseCents,
    savingsCents,
    remainingCents,
    expenseTx,
  };
}

/**
 * Calcula o Resumo do Mês com top categorias e comparação contra o mês anterior,
 * utilizando exatamente o mesmo motor de cálculo determinístico do app.
 */
export function calculateMonthlySummary(params: {
  month: string; // YYYY-MM
  schedules: readonly ResolvedPayScheduleInput[];
  manualEvents: readonly PayEventItem[];
  transactions: readonly SummaryTransactionInput[];
  categories: readonly SummaryCategoryInput[];
  customHolidays?: readonly HolidayEntry[];
  todayIso?: string;
}): MonthlySummaryReport {
  const customHolidays = params.customHolidays ?? [];
  const previousMonth = addYearMonths(params.month, -1);

  const current = computeMonthBucket({
    month: params.month,
    schedules: params.schedules,
    manualEvents: params.manualEvents,
    transactions: params.transactions,
    customHolidays,
    todayIso: params.todayIso,
  });

  const previous = computeMonthBucket({
    month: previousMonth,
    schedules: params.schedules,
    manualEvents: params.manualEvents,
    transactions: params.transactions,
    customHolidays,
    todayIso: params.todayIso,
  });

  const catMap = new Map(params.categories.map((c) => [c.id, c]));
  const byCat = new Map<string, Cents>();
  for (const tx of current.expenseTx) {
    const key = tx.categoryId ?? "sem-categoria";
    byCat.set(key, assertSafeCents((byCat.get(key) ?? 0) + tx.amountCents));
  }

  const topCategories: SummaryCategorySlice[] = Array.from(byCat.entries())
    .map(([categoryId, cents]) => {
      const cat = catMap.get(categoryId);
      const sharePct =
        current.expenseCents > 0
          ? Math.round((cents / current.expenseCents) * 100)
          : 0;
      return {
        categoryId,
        name: cat?.name ?? "Sem categoria",
        color: cat?.color ?? "#64748B",
        icon: cat?.icon ?? "tag",
        cents,
        sharePct,
      };
    })
    .sort((a, b) => b.cents - a.cents);

  const expenseDeltaCents = assertSafeCents(
    current.expenseCents - previous.expenseCents,
  );
  const expenseDeltaPct =
    previous.expenseCents > 0
      ? Math.round((expenseDeltaCents / previous.expenseCents) * 100)
      : null;

  return {
    month: params.month,
    previousMonth,
    incomeCents: current.incomeCents,
    autoIncomeCents: current.autoIncomeCents,
    manualIncomeCents: current.manualIncomeCents,
    expenseCents: current.expenseCents,
    savingsCents: current.savingsCents,
    remainingCents: current.remainingCents,
    topCategories,
    comparison: {
      prevIncomeCents: previous.incomeCents,
      prevExpenseCents: previous.expenseCents,
      prevRemainingCents: previous.remainingCents,
      incomeDeltaCents: assertSafeCents(
        current.incomeCents - previous.incomeCents,
      ),
      expenseDeltaCents,
      remainingDeltaCents: assertSafeCents(
        current.remainingCents - previous.remainingCents,
      ),
      expenseDeltaPct,
    },
  };
}

export interface CanIBuyResult {
  verdict: "safe" | "caution" | "avoid";
  headline: string;
  explanation: string;
  installmentAmountCents: Cents;
  newRemainingInCycleCents: Cents;
  newAvailablePerDayCents: Cents;
  causesNegativeMonth: boolean;
  firstNegativeMonth: string | null;
  lowestBalanceCents: Cents;
}

/**
 * Avalia deterministicamente "Posso comprar?" simulando a compra (à vista ou em Nx)
 * sobre o ciclo atual e os próximos 12 meses de previsão.
 */
export function evaluateCanIBuy(params: {
  amountCents: Cents;
  installments: number;
  initialBalanceCents: Cents;
  initialBalanceDate: string;
  referenceDate: string; // YYYY-MM-DD
  schedules: readonly ResolvedPayScheduleInput[];
  manualEvents: readonly PayEventItem[];
  transactions: readonly (CycleTransactionItem & {
    installmentTotal?: number | null;
  })[];
  customHolidays?: readonly HolidayEntry[];
}): CanIBuyResult {
  const safeAmount = assertSafeCents(Math.max(0, params.amountCents));
  const safeInstallments = Math.max(1, Math.min(48, Math.floor(params.installments)));
  const installmentAmountCents = assertSafeCents(
    Math.ceil(safeAmount / safeInstallments),
  );
  const currentMonth = params.referenceDate.slice(0, 7);

  const baseCycle = calculatePayCycleSummary({
    initialBalanceCents: params.initialBalanceCents,
    initialBalanceDate: params.initialBalanceDate,
    referenceDate: params.referenceDate,
    schedules: params.schedules,
    manualEvents: params.manualEvents,
    transactions: params.transactions,
    customHolidays: params.customHolidays,
  });

  const newRemainingInCycleCents = assertSafeCents(
    baseCycle.remainingCents - installmentAmountCents,
  );
  const newAvailablePerDayCents = assertSafeCents(
    Math.trunc(newRemainingInCycleCents / Math.max(1, baseCycle.remainingDays)),
  );

  const simulatedForecast = calculateMonthlyForecast({
    initialBalanceCents: params.initialBalanceCents,
    initialBalanceDate: params.initialBalanceDate,
    startMonth: currentMonth,
    endMonth: addYearMonths(currentMonth, Math.max(11, safeInstallments - 1)),
    schedules: params.schedules,
    manualEvents: params.manualEvents,
    transactions: params.transactions,
    customHolidays: params.customHolidays,
    scenario:
      safeInstallments === 1
        ? {
            oneTimeExpenseCents: safeAmount,
            oneTimeExpenseMonth: currentMonth,
          }
        : {
            newInstallmentAmountCents: installmentAmountCents,
            newInstallmentCount: safeInstallments,
            newInstallmentStartMonth: currentMonth,
          },
  });

  const firstNeg = simulatedForecast.negativeMonths[0] ?? null;
  const lowestBalanceCents =
    simulatedForecast.lowestBalanceMonth?.closingBalanceCents ??
    newRemainingInCycleCents;

  if (newRemainingInCycleCents < 0 || firstNeg) {
    return {
      verdict: "avoid",
      headline: "Melhor esperar",
      explanation: firstNeg
        ? `Essa compra deixa seu saldo projetado no vermelho a partir de ${firstNeg.month.split("-").reverse().join("/")}.`
        : "Essa compra estoura a sobra do ciclo atual até o próximo pagamento.",
      installmentAmountCents,
      newRemainingInCycleCents,
      newAvailablePerDayCents,
      causesNegativeMonth: Boolean(firstNeg),
      firstNegativeMonth: firstNeg?.month ?? null,
      lowestBalanceCents,
    };
  }

  // Se reduzir o disponível por dia em mais de 40% ou deixar menos de R$ 20/dia -> cautela
  const dropsHeavily =
    baseCycle.availablePerDayCents > 0 &&
    newAvailablePerDayCents < Math.round(baseCycle.availablePerDayCents * 0.6);

  if (dropsHeavily || newAvailablePerDayCents < 2000) {
    return {
      verdict: "caution",
      headline: "Cabe, mas aperta o ciclo",
      explanation:
        "Não fecha no vermelho, porém reduz bastante a sua margem diária até o próximo pagamento.",
      installmentAmountCents,
      newRemainingInCycleCents,
      newAvailablePerDayCents,
      causesNegativeMonth: false,
      firstNegativeMonth: null,
      lowestBalanceCents,
    };
  }

  return {
    verdict: "safe",
    headline: "Cabe no seu bolso",
    explanation:
      "Seu ciclo atual e os próximos meses continuam positivos mesmo após essa compra.",
    installmentAmountCents,
    newRemainingInCycleCents,
    newAvailablePerDayCents,
    causesNegativeMonth: false,
    firstNegativeMonth: null,
    lowestBalanceCents,
  };
}

function normalizeForSuggest(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b\d{1,3}\s*\/\s*\d{1,3}\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface LocalCategorySuggestion {
  categoryId: string;
  categoryName: string;
  reason: "history" | "keyword";
}

const KEYWORD_TO_CATEGORY_HINT: readonly {
  keywords: readonly string[];
  categoryTokens: readonly string[];
}[] = [
  {
    keywords: ["ifood", "uber eats", "padaria", "mercado", "supermercado", "pizza", "lanch", "restaurante", "almoco", "janta", "cafe", "acougue"],
    categoryTokens: ["alimenta", "mercado"],
  },
  {
    keywords: ["uber", "99", "gasolina", "posto", "combustivel", "onibus", "metro", "estacionamento", "pedagio", "moto", "oficina"],
    categoryTokens: ["transporte"],
  },
  {
    keywords: ["aluguel", "condominio", "iptu", "luz", "energia", "agua", "gas", "internet", "vivo", "claro", "tim"],
    categoryTokens: ["moradia", "contas"],
  },
  {
    keywords: ["farmacia", "drogaria", "medico", "dentista", "academia", "plano de saude", "exame", "consulta"],
    categoryTokens: ["saude"],
  },
  {
    keywords: ["netflix", "spotify", "prime", "disney", "youtube", "cinema", "show", "bar", "viagem", "steam"],
    categoryTokens: ["lazer", "assinatura"],
  },
  {
    keywords: ["nubank", "inter", "itau", "picpay", "pic pay", "mercado pago", "fatura", "cartao"],
    categoryTokens: ["cartao"],
  },
  {
    keywords: ["curso", "faculdade", "escola", "livro", "udemy", "alura"],
    categoryTokens: ["educa"],
  },
  {
    keywords: ["salario", "freela", "freelance", "pix recebido", "bonus", "comissao", "reembolso"],
    categoryTokens: ["salario", "renda"],
  },
];

/**
 * Sugere uma categoria localmente (zero IA paga) priorizando descrições já usadas
 * pelo próprio usuário no planejamento e depois palavras-chave comuns em pt-BR.
 */
export function suggestCategoryLocally(params: {
  description: string;
  type: "income" | "expense" | "savings";
  history: readonly {
    description: string;
    categoryId: string | null;
    type: "income" | "expense" | "savings";
  }[];
  categories: readonly { id: string; name: string; kind: string }[];
}): LocalCategorySuggestion | null {
  const norm = normalizeForSuggest(params.description);
  if (norm.length < 3) return null;

  const validCatById = new Map(params.categories.map((c) => [c.id, c]));

  // 1) Busca correspondência no histórico do próprio usuário (exata ou por prefixo/token)
  const votes = new Map<string, number>();
  const tokens = norm.split(" ").filter((t) => t.length >= 3);

  for (const tx of params.history) {
    if (!tx.categoryId || !validCatById.has(tx.categoryId)) continue;
    if (tx.type !== params.type) continue;
    const txNorm = normalizeForSuggest(tx.description);
    if (!txNorm) continue;

    let weight = 0;
    if (txNorm === norm) {
      weight = 10;
    } else if (txNorm.includes(norm) || norm.includes(txNorm)) {
      weight = 5;
    } else if (tokens.length > 0) {
      const txTokens = new Set(txNorm.split(" ").filter((t) => t.length >= 3));
      const overlap = tokens.filter((t) => txTokens.has(t)).length;
      if (overlap > 0) {
        weight = overlap * 2;
      }
    }

    if (weight > 0) {
      votes.set(tx.categoryId, (votes.get(tx.categoryId) ?? 0) + weight);
    }
  }

  let bestCatId: string | null = null;
  let bestScore = 0;
  for (const [catId, score] of votes.entries()) {
    if (score > bestScore) {
      bestScore = score;
      bestCatId = catId;
    }
  }

  if (bestCatId) {
    const cat = validCatById.get(bestCatId);
    if (cat) {
      return {
        categoryId: cat.id,
        categoryName: cat.name,
        reason: "history",
      };
    }
  }

  // 2) Fallback por palavras-chave locais (sem custo)
  for (const entry of KEYWORD_TO_CATEGORY_HINT) {
    if (entry.keywords.some((kw) => norm.includes(kw))) {
      const matchedCat = params.categories.find((c) => {
        const catNorm = normalizeForSuggest(c.name);
        return entry.categoryTokens.some((tok) => catNorm.includes(tok));
      });
      if (matchedCat) {
        return {
          categoryId: matchedCat.id,
          categoryName: matchedCat.name,
          reason: "keyword",
        };
      }
    }
  }

  return null;
}
