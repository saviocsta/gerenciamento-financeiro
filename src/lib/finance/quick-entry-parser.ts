/**
 * Parser determinístico de lançamento rápido em português do Brasil.
 *
 * Converte frases livres (ex.: "Mercado 87,50 no Nubank", "Netflix 39,90 assinatura todo dia 15",
 * "Pix recebido 250 freela ontem", "Aluguel 1200 dia 10 pix") ou textos colados de comprovantes
 * e notificações bancárias em um rascunho estruturado pronto para salvar com 1 toque.
 */

import { suggestCategoryForDescription } from "@/lib/ai/categorizer";
import {
  isCreditCardPaymentMethod,
  type FormPaymentMethod,
} from "@/lib/finance/accounts";
import {
  addDaysIso,
  daysInMonth,
  formatPartsToIso,
  parseIsoParts,
} from "@/lib/finance/business-days";
import { parseBrlToCents, type Cents } from "@/lib/finance/money";
import { suggestCategoryLocally } from "@/lib/finance/monthly-summary";
import { stripAccents } from "@/lib/import-export/parse";

export interface QuickEntryContext {
  todayIso: string;
  categories: readonly {
    id: string;
    name: string;
    kind: "expense" | "income" | "savings";
  }[];
  creditCards: readonly { id: string; name: string }[];
  accounts: readonly { id: string; name: string }[];
  history?: readonly {
    description: string;
    categoryId: string | null;
    type: "expense" | "income" | "savings";
  }[];
}

export interface ParsedQuickEntry {
  type: "income" | "expense" | "savings";
  description: string;
  amountCents: Cents | null;
  date: string;
  status: "paid" | "pending";
  paymentMethod: FormPaymentMethod;
  creditCardId: string | null;
  creditCardName: string | null;
  accountId: string | null;
  accountName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  isSubscription: boolean;
  subscriptionBillingDay: number | null;
  installmentsCount: number | null;
  notes: string;
  confidence: "high" | "medium" | "low";
  detectedSummary: string[];
}

function normalizeCompact(text: string): string {
  return stripAccents(text)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function capitalizeFirst(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function clampDateDay(year: number, month: number, day: number): string {
  const safeDay = Math.max(1, Math.min(day, daysInMonth(year, month)));
  return formatPartsToIso(year, month, safeDay);
}

/**
 * Extrai a data mencionada na frase e devolve o texto sem o trecho de data,
 * para não confundir dia/mês com valor monetário.
 */
function extractDateFromText(
  rawText: string,
  todayIso: string,
): {
  date: string;
  billingDay: number | null;
  cleanedText: string;
  foundDate: boolean;
} {
  let working = rawText;
  const { year: curYear, month: curMonth } = parseIsoParts(todayIso);
  let date = todayIso;
  let billingDay: number | null = null;
  let foundDate = false;

  // 1) "todo dia X" / "todo o dia X"
  const everyDayMatch = /\btodo\s+(?:o\s+)?dia\s+(\d{1,2})\b/i.exec(working);
  if (everyDayMatch) {
    const day = Number(everyDayMatch[1]);
    if (day >= 1 && day <= 31) {
      billingDay = day;
      date = clampDateDay(curYear, curMonth, day);
      foundDate = true;
      working = working.replace(everyDayMatch[0], " ");
    }
  }

  // 2) Data explícita DD/MM/YYYY ou DD/MM/YY ou DD/MM
  if (!foundDate) {
    const brDateMatch = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(working);
    if (brDateMatch) {
      const d = Number(brDateMatch[1]);
      const m = Number(brDateMatch[2]);
      let y = curYear;
      if (brDateMatch[3]) {
        const rawY = Number(brDateMatch[3]);
        y = rawY < 100 ? 2000 + rawY : rawY;
      }
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        date = clampDateDay(y, m, d);
        foundDate = true;
        working = working.replace(brDateMatch[0], " ");
      }
    }
  }

  // 3) Palavras relativas: anteontem, ontem, hoje, amanhã
  if (!foundDate) {
    const norm = stripAccents(working).toLowerCase();
    if (/\banteontem\b/.test(norm)) {
      date = addDaysIso(todayIso, -2);
      foundDate = true;
      working = working.replace(/\banteontem\b/gi, " ");
    } else if (/\bontem\b/.test(norm)) {
      date = addDaysIso(todayIso, -1);
      foundDate = true;
      working = working.replace(/\bontem\b/gi, " ");
    } else if (/\bamanha\b/.test(norm)) {
      date = addDaysIso(todayIso, 1);
      foundDate = true;
      working = working.replace(/\bamanh[aã]\b/gi, " ");
    } else if (/\bhoje\b/.test(norm)) {
      date = todayIso;
      foundDate = true;
      working = working.replace(/\bhoje\b/gi, " ");
    }
  }

  // 4) "dia X" (ex.: "Aluguel 1200 dia 10")
  if (!foundDate) {
    const dayOnlyMatch = /\bdia\s+(\d{1,2})\b/i.exec(working);
    if (dayOnlyMatch) {
      const day = Number(dayOnlyMatch[1]);
      if (day >= 1 && day <= 31) {
        date = clampDateDay(curYear, curMonth, day);
        foundDate = true;
        working = working.replace(dayOnlyMatch[0], " ");
      }
    }
  }

  return { date, billingDay, cleanedText: working, foundDate };
}

/**
 * Extrai parcelas ("3x", "em 6x", "10 vezes") antes da busca por valor monetário.
 */
function extractInstallments(rawText: string): {
  installmentsCount: number | null;
  cleanedText: string;
} {
  const match = /\b(?:em\s+)?(\d{1,2})\s*(?:x|vezes)\b/i.exec(rawText);
  if (!match) return { installmentsCount: null, cleanedText: rawText };
  const n = Number(match[1]);
  if (n >= 2 && n <= 48) {
    return {
      installmentsCount: n,
      cleanedText: rawText.replace(match[0], " "),
    };
  }
  return { installmentsCount: null, cleanedText: rawText };
}

/**
 * Extrai o valor monetário em centavos inteiros.
 */
function extractAmountCents(rawText: string): {
  amountCents: Cents | null;
  cleanedText: string;
} {
  // 1) Valor explícito com "R$" (ex.: "R$ 1.250,90", "R$87,50", "R$ 50")
  const brlPrefixed = /R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i.exec(
    rawText,
  );
  if (brlPrefixed) {
    try {
      const cents = parseBrlToCents(brlPrefixed[1]!);
      if (cents > 0) {
        return {
          amountCents: cents,
          cleanedText: rawText.replace(brlPrefixed[0], " "),
        };
      }
    } catch {
      // tenta próximo padrão
    }
  }

  // 2) Valor com vírgula ou milhar (ex.: "87,50", "1.200,00")
  const commaNumber = /\b(\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+,\d{1,2})\b/.exec(
    rawText,
  );
  if (commaNumber) {
    try {
      const cents = parseBrlToCents(commaNumber[1]!);
      if (cents > 0) {
        return {
          amountCents: cents,
          cleanedText: rawText.replace(commaNumber[0], " "),
        };
      }
    } catch {
      // tenta próximo padrão
    }
  }

  // 3) Valor com ponto decimal estilo 45.90 (exatamente 2 casas decimais)
  const dotDecimal = /\b(\d+\.\d{2})\b/.exec(rawText);
  if (dotDecimal) {
    try {
      const cents = parseBrlToCents(dotDecimal[1]!.replace(".", ","));
      if (cents > 0) {
        return {
          amountCents: cents,
          cleanedText: rawText.replace(dotDecimal[0], " "),
        };
      }
    } catch {
      // tenta próximo padrão
    }
  }

  // 4) Número seguido de "reais" / "real" / "conto"
  const reaisWord = /\b(\d{1,6})\s*(?:reais|real|contos?)\b/i.exec(rawText);
  if (reaisWord) {
    try {
      const cents = parseBrlToCents(reaisWord[1]!);
      if (cents > 0) {
        return {
          amountCents: cents,
          cleanedText: rawText.replace(reaisWord[0], " "),
        };
      }
    } catch {
      // tenta próximo padrão
    }
  }

  // 5) Inteiro isolado (ex.: "Aluguel 1200 pix", "Mercado 80")
  const standaloneInt = /\b(\d{1,6})\b/.exec(rawText);
  if (standaloneInt) {
    try {
      const cents = parseBrlToCents(standaloneInt[1]!);
      if (cents > 0) {
        return {
          amountCents: cents,
          cleanedText: rawText.replace(standaloneInt[0], " "),
        };
      }
    } catch {
      // sem valor
    }
  }

  return { amountCents: null, cleanedText: rawText };
}

function matchEntityByName<T extends { id: string; name: string }>(
  text: string,
  entities: readonly T[],
): { matched: T | null; matchedTokenRegex: RegExp | null } {
  const normText = stripAccents(text).toLowerCase();
  const compactText = normalizeCompact(text);

  // Ordena por nome mais longo primeiro para evitar match parcial errado
  const sorted = [...entities].sort((a, b) => b.name.length - a.name.length);
  for (const entity of sorted) {
    const normName = stripAccents(entity.name).toLowerCase().trim();
    const compactName = normalizeCompact(entity.name);
    if (!normName || compactName.length < 2) continue;

    if (normText.includes(normName)) {
      const escaped = normName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return {
        matched: entity,
        matchedTokenRegex: new RegExp(`\\b(?:no|na|do|da|pelo|pela|via|cart[aã]o)?\\s*${escaped}\\b`, "gi"),
      };
    }

    if (compactName.length >= 4 && compactText.includes(compactName)) {
      return {
        matched: entity,
        matchedTokenRegex: new RegExp(
          `\\b(?:no|na|do|da|pelo|pela|via|cart[aã]o)?\\s*${compactName.split("").join("\\s*")}\\b`,
          "gi",
        ),
      };
    }
  }

  return { matched: null, matchedTokenRegex: null };
}

export function parseQuickEntryText(
  rawInput: string,
  context: QuickEntryContext,
): ParsedQuickEntry {
  const original = rawInput.trim();
  const normOriginal = stripAccents(original).toLowerCase();
  const detectedSummary: string[] = [];

  // 1) Detecta tipo (Entrada / Guardado / Saída)
  let type: "income" | "expense" | "savings" = "expense";
  if (
    /\b(guardei|guardar|guardado|reserva|poupanca|caixinha|cofrinho|apliquei|investi)\b/.test(
      normOriginal,
    )
  ) {
    type = "savings";
  } else if (
    /\b(recebi|recebido|pix recebido|entrou|salario|freela|freelance|renda extra|ganhei|venda|deposito|cashback|reembolso recebido)\b/.test(
      normOriginal,
    )
  ) {
    type = "income";
  }

  // 2) Extrai data / dia fixo de renovação
  const dateResult = extractDateFromText(original, context.todayIso);
  let working = dateResult.cleanedText;

  // 3) Extrai parcelamento ("3x", "6 vezes")
  const instResult = extractInstallments(working);
  working = instResult.cleanedText;

  // 4) Extrai valor em centavos
  const amountResult = extractAmountCents(working);
  working = amountResult.cleanedText;

  // 5) Detecta assinatura mensal
  const isSubscription =
    type === "expense" &&
    (Boolean(dateResult.billingDay) ||
      /\b(assinatura|mensalidade|mensal|recorrente)\b/.test(normOriginal));
  const subscriptionBillingDay = isSubscription
    ? (dateResult.billingDay ?? parseIsoParts(dateResult.date).day)
    : null;

  // 6) Detecta forma de pagamento, cartão e conta
  let paymentMethod: FormPaymentMethod = "pix";
  let creditCardId: string | null = null;
  let creditCardName: string | null = null;
  let accountId: string | null = null;
  let accountName: string | null = null;

  const hasPixCredit = /\bpix\s+(?:no\s+)?credito\b/.test(normOriginal);
  const hasCreditKeyword = /\b(credito|cartao|fatura)\b/.test(normOriginal);
  const hasDebitKeyword = /\bdebito\b/.test(normOriginal);
  const hasCashKeyword = /\b(dinheiro|especie)\b/.test(normOriginal);
  const hasBoletoKeyword = /\bboleto\b/.test(normOriginal);
  const hasPixKeyword = /\bpix\b/.test(normOriginal);

  if (type === "expense") {
    const cardMatch = matchEntityByName(original, context.creditCards);
    if (hasPixCredit) {
      paymentMethod = "pix_credit";
    } else if (hasCreditKeyword || cardMatch.matched) {
      // Se mencionou explicitamente débito/pix/dinheiro/boleto sem falar "crédito", não força cartão
      // a menos que não exista conta com o mesmo nome
      const accMatch = matchEntityByName(original, context.accounts);
      const prefersAccount =
        !hasCreditKeyword &&
        (hasDebitKeyword || hasPixKeyword || hasCashKeyword || hasBoletoKeyword) &&
        Boolean(accMatch.matched);

      if (!prefersAccount && (cardMatch.matched || hasCreditKeyword)) {
        paymentMethod = "credit";
      }
    }

    if (isCreditCardPaymentMethod(paymentMethod)) {
      if (cardMatch.matched) {
        creditCardId = cardMatch.matched.id;
        creditCardName = cardMatch.matched.name;
        if (cardMatch.matchedTokenRegex) {
          working = working.replace(cardMatch.matchedTokenRegex, " ");
        }
      } else if (context.creditCards.length === 1) {
        creditCardId = context.creditCards[0]!.id;
        creditCardName = context.creditCards[0]!.name;
      }
    }
  }

  if (!isCreditCardPaymentMethod(paymentMethod)) {
    if (hasDebitKeyword) paymentMethod = "debit";
    else if (hasCashKeyword) paymentMethod = "cash";
    else if (hasBoletoKeyword) paymentMethod = "boleto";
    else if (hasPixKeyword) paymentMethod = "pix";

    const accMatch = matchEntityByName(original, context.accounts);
    if (accMatch.matched) {
      accountId = accMatch.matched.id;
      accountName = accMatch.matched.name;
      if (accMatch.matchedTokenRegex) {
        working = working.replace(accMatch.matchedTokenRegex, " ");
      }
    }
  }

  // 7) Limpa termos de comando/pagamento para gerar descrição limpa
  const cleanDesc = working
    .replace(/\bpix\s+(?:no\s+)?cr[eé]dito\b/gi, " ")
    .replace(/\bpix\s+(?:recebido|enviado)\b/gi, " ")
    .replace(
      /\b(gastei|paguei|comprei|compra|aprovada|recebi|recebido|entrou|guardei|guardar|lan[cç]ar|registrar|adicionar|assinatura|mensal|recorrente|no\s+cr[eé]dito|no\s+d[eé]bito|no\s+cart[aã]o|cart[aã]o|cr[eé]dito|d[eé]bito|dinheiro|esp[eé]cie|boleto|pix|reais|real|pago|paga|pendente|a\s+pagar)\b/gi,
      " ",
    )
    .replace(/[-–—•·:;()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:de|do|da|dos|das|em|no|na|nos|nas|com|para|pra|por|via|o|a|os|as|um|uma)\s+/i, "")
    .replace(/\s+(?:de|do|da|dos|das|em|no|na|nos|nas|com|para|pra|por|via)$/i, "")
    .trim();

  const description =
    capitalizeFirst(cleanDesc) ||
    (type === "income"
      ? "Entrada rápida"
      : type === "savings"
        ? "Reserva"
        : "Compra rápida");

  // 8) Categoria automática (Assinaturas -> Histórico do usuário -> Dicionário BR)
  let categoryId: string | null = null;
  let categoryName: string | null = null;

  if (isSubscription) {
    const subCat = context.categories.find((c) => /assinatura/i.test(c.name));
    if (subCat) {
      categoryId = subCat.id;
      categoryName = subCat.name;
    } else {
      categoryName = "Assinaturas";
    }
  }

  if (!categoryId && !isSubscription) {
    if (context.history && context.history.length > 0) {
      const localMatch = suggestCategoryLocally({
        description,
        type,
        history: context.history,
        categories: context.categories,
      });
      if (localMatch) {
        categoryId = localMatch.categoryId;
        categoryName = localMatch.categoryName;
      }
    }

    if (!categoryId) {
      const dictMatch = suggestCategoryForDescription(
        `${description} ${original}`,
        [],
        context.categories,
      );
      if (dictMatch) {
        categoryId = dictMatch.categoryId;
        categoryName =
          context.categories.find((c) => c.id === dictMatch.categoryId)?.name ??
          null;
      }
    }
  }

  // 9) Status (compra no cartão sempre começa "pending" -> exibida como "No cartão")
  let status: "paid" | "pending" = "pending";
  if (isCreditCardPaymentMethod(paymentMethod)) {
    status = "pending";
  } else if (
    /\b(pendente|a pagar|vence|vencimento|agendado)\b/.test(normOriginal) ||
    dateResult.date > context.todayIso
  ) {
    status = "pending";
  } else if (
    /\b(gastei|paguei|comprei|recebi|recebido|guardei|aprovada|enviado|pago|paga)\b/.test(
      normOriginal,
    ) ||
    dateResult.date <= context.todayIso
  ) {
    status = "paid";
  }

  // Resumo humano do que foi entendido
  if (amountResult.amountCents) {
    detectedSummary.push("Valor identificado");
  }
  if (creditCardName) {
    detectedSummary.push(
      paymentMethod === "pix_credit"
        ? `Pix no crédito · ${creditCardName}`
        : `Cartão ${creditCardName}`,
    );
  } else if (accountName) {
    detectedSummary.push(`Conta ${accountName}`);
  }
  if (isSubscription && subscriptionBillingDay) {
    detectedSummary.push(`Assinatura · todo dia ${subscriptionBillingDay}`);
  }
  if (categoryName) {
    detectedSummary.push(`Categoria ${categoryName}`);
  }

  const confidence: "high" | "medium" | "low" =
    amountResult.amountCents && cleanDesc.length >= 2
      ? "high"
      : amountResult.amountCents
        ? "medium"
        : "low";

  return {
    type,
    description,
    amountCents: amountResult.amountCents,
    date: dateResult.date,
    status,
    paymentMethod,
    creditCardId,
    creditCardName,
    accountId,
    accountName,
    categoryId,
    categoryName,
    isSubscription,
    subscriptionBillingDay,
    installmentsCount: isSubscription ? null : instResult.installmentsCount,
    notes: "",
    confidence,
    detectedSummary,
  };
}
