/**
 * Orquestrador server-only de respostas de IA do Meu Bolso.
 * - Suporta Vercel AI Gateway (via AI_GATEWAY_API_KEY ou VERCEL_OIDC_TOKEN),
 *   Google Gemini (GEMINI_API_KEY) e OpenAI (OPENAI_API_KEY).
 * - Fallback analítico local profundo e sensível ao período/mês da pergunta
 *   usando exclusivamente os dados pré-calculados em centavos do motor financeiro.
 * - Bloqueia recomendações de investimentos em qualquer modo.
 */

import { addYearMonths } from "@/lib/finance/forecast";
import {
  formatCentsToBrl,
  parseBrlToCents,
  sumCents,
  type Cents,
} from "@/lib/finance/money";
import { stripAccents } from "@/lib/import-export/parse";
import {
  containsInvestmentAdviceRequest,
  INVESTMENT_REFUSAL_MESSAGE,
  type DigestCreditCardSummary,
  type DigestMonthSummary,
  type PlanFinancialDigest,
  type ProposedAiAction,
} from "./analyzer";

export type AiExecutionMode =
  | "ai_gateway"
  | "gemini"
  | "openai"
  | "local_deterministic";

export function getConfiguredAiMode(
  oidcToken?: string | null,
): AiExecutionMode {
  if (process.env.GEMINI_API_KEY?.trim()) return "gemini";
  if (process.env.OPENAI_API_KEY?.trim()) return "openai";
  if (
    process.env.AI_GATEWAY_API_KEY?.trim() ||
    oidcToken?.trim() ||
    process.env.VERCEL_OIDC_TOKEN?.trim()
  ) {
    return "ai_gateway";
  }
  return "local_deterministic";
}

export function getAiMonthlyLimit(): number {
  const raw = Number(process.env.AI_MONTHLY_LIMIT ?? "60");
  if (!Number.isFinite(raw) || raw < 5 || raw > 1000) return 60;
  return Math.floor(raw);
}

const MONTH_NAME_TO_NUM: Record<string, number> = {
  janeiro: 1,
  jan: 1,
  fevereiro: 2,
  fev: 2,
  marco: 3,
  mar: 3,
  abril: 4,
  abr: 4,
  maio: 5,
  mai: 5,
  junho: 6,
  jun: 6,
  julho: 7,
  jul: 7,
  agosto: 8,
  ago: 8,
  setembro: 9,
  set: 9,
  outubro: 10,
  out: 10,
  novembro: 11,
  nov: 11,
  dezembro: 12,
  dez: 12,
};

const MONTH_NAMES_PT_SHORT = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

function formatYmBr(ym: string): string {
  const [y, m] = ym.split("-");
  if (!y || !m) return ym;
  const idx = Number(m) - 1;
  const short = MONTH_NAMES_PT_SHORT[idx];
  return short ? `${short}/${y}` : `${m}/${y}`;
}

/**
 * Remove marcações Markdown visíveis (###, **, *, crases e aspas decorativas),
 * mantendo o texto limpo para formatação nativa no app e na web.
 */
export function sanitizeAiPlainText(raw: string): string {
  return raw
    .replace(/\u00a0/g, " ")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => {
      let clean = line.trimEnd();
      if (clean.trim() === "---DETALHES---") return "---DETALHES---";
      clean = clean.replace(/^#{1,6}\s+/, "");
      clean = clean.replace(/^\s*[-*]\s+/, "• ");
      clean = clean.replace(/\*\*(.+?)\*\*/g, "$1");
      clean = clean.replace(/__(.+?)__/g, "$1");
      clean = clean.replace(/\*([^*\n]+)\*/g, "$1");
      clean = clean.replace(/`([^`\n]+)`/g, "$1");
      return clean;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractAmountCentsFromText(text: string): Cents | null {
  const m =
    /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\b/i.exec(
      text,
    );
  if (!m) return null;
  try {
    const val = Math.abs(parseBrlToCents(m[1]));
    return val > 0 ? val : null;
  } catch {
    return null;
  }
}

function findMentionedCard(
  text: string,
  cards: readonly DigestCreditCardSummary[],
): DigestCreditCardSummary | null {
  const normCompact = stripAccents(text).replace(/\s+/g, "");
  for (const card of cards) {
    const cardCompact = stripAccents(card.name).replace(/\s+/g, "");
    if (cardCompact.length >= 2 && normCompact.includes(cardCompact)) {
      return card;
    }
  }
  return null;
}

function extractInstallmentsFromText(text: string): number | null {
  const m = /\b(?:em\s+)?(\d{1,2})\s*(?:x|vezes|parcelas?)\b/i.exec(
    stripAccents(text),
  );
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 1 && n <= 48 ? n : null;
}

function isPurchaseQuestion(text: string): boolean {
  const norm = stripAccents(text);
  return (
    norm.includes("posso comprar") ||
    norm.includes("posso assinar") ||
    norm.includes("da pra comprar") ||
    norm.includes("da pra assinar") ||
    norm.includes("consigo comprar") ||
    norm.includes("consigo assinar") ||
    norm.includes("cabe no meu") ||
    norm.includes("vale a pena comprar")
  );
}

function buildPurchaseDecisionReply(
  userMessage: string,
  digest: PlanFinancialDigest,
  history: { role: "user" | "assistant"; content: string }[],
): string | null {
  const norm = stripAccents(userMessage);
  const directPurchase = isPurchaseQuestion(userMessage);
  const prevUserMsgs = history
    .filter((h) => h.role === "user")
    .map((h) => h.content)
    .reverse();
  const prevPurchaseUser = prevUserMsgs.find((m) => isPurchaseQuestion(m));

  const looksLikeFollowUp =
    !directPurchase &&
    Boolean(prevPurchaseUser) &&
    (/^e\s+(no|na|em|se|com|à|a)\b/.test(norm) ||
      Boolean(findMentionedCard(userMessage, digest.creditCards)) ||
      extractInstallmentsFromText(userMessage) !== null);

  if (!directPurchase && !looksLikeFollowUp) {
    return null;
  }

  const baseSource = directPurchase ? userMessage : (prevPurchaseUser ?? "");
  const amountCents =
    extractAmountCentsFromText(userMessage) ??
    extractAmountCentsFromText(baseSource);
  const isSub =
    norm.includes("assinar") ||
    norm.includes("assinatura") ||
    norm.includes("mensal") ||
    stripAccents(baseSource).includes("assinar") ||
    stripAccents(baseSource).includes("assinatura");
  const installments = isSub
    ? 1
    : (extractInstallmentsFromText(userMessage) ??
      extractInstallmentsFromText(baseSource) ??
      1);

  const curCard = findMentionedCard(userMessage, digest.creditCards);
  const prevCard = !curCard
    ? findMentionedCard(baseSource, digest.creditCards)
    : null;
  const selectedCard =
    curCard ??
    prevCard ??
    ((norm.includes("cartao") || stripAccents(baseSource).includes("cartao")) &&
    digest.creditCards.length === 1
      ? digest.creditCards[0]!
      : null);

  const asksCard =
    Boolean(selectedCard) ||
    norm.includes("cartao") ||
    norm.includes("credito") ||
    (!looksLikeFollowUp
      ? false
      : stripAccents(baseSource).includes("cartao") ||
        Boolean(findMentionedCard(baseSource, digest.creditCards)));

  const kindLabel = isSub ? "assinatura" : "compra";
  const parcLabel = isSub
    ? ", mensal"
    : installments > 1
      ? `, em ${installments}x`
      : ", à vista";
  const cardPart = selectedCard ? ` no ${selectedCard.name}` : "";

  const understoodLine = amountCents
    ? `Entendi: ${kindLabel} de ${formatCentsToBrl(amountCents)}${cardPart}${parcLabel}.`
    : `Entendi: ${kindLabel}${cardPart}${parcLabel}.`;

  if (!amountCents) {
    return sanitizeAiPlainText(
      `${understoodLine}\n\nQual é o valor exato dessa ${kindLabel}?`,
    );
  }

  if (asksCard && !selectedCard) {
    if (digest.creditCards.length === 0) {
      return sanitizeAiPlainText(
        `${understoodLine}\n\nDepende: você ainda não tem cartão cadastrado. Abra Contas > Cartões para cadastrar ou use o simulador Posso comprar? no Início.`,
      );
    }
    const cardNames = digest.creditCards.map((c) => c.name).join(" ou ");
    return sanitizeAiPlainText(
      `${understoodLine}\n\nEm qual cartão você quer lançar (${cardNames})?`,
    );
  }

  const perInstallmentCents = Math.round(amountCents / Math.max(1, installments));

  if (selectedCard) {
    const remainingLimit = selectedCard.availableLimitCents - amountCents;
    const stmtMonth = selectedCard.nextStatementMonth;
    const stmtMonthSummary =
      digest.monthlyBreakdown.find((m) => m.month === stmtMonth) ??
      digest.monthlyBreakdown[0];
    const closingAfter =
      (stmtMonthSummary?.closingBalanceCents ?? digest.inAccountsTodayCents) -
      perInstallmentCents;
    const exceedsPersonal =
      selectedCard.personalLimitCents !== null &&
      selectedCard.nextStatementPendingCents + perInstallmentCents >
        selectedCard.personalLimitCents;

    let decision = "";
    if (remainingLimit < 0) {
      decision = `Não recomendo agora: o valor excede em ${formatCentsToBrl(Math.abs(remainingLimit))} o limite disponível de ${formatCentsToBrl(selectedCard.availableLimitCents)} no ${selectedCard.name}.`;
    } else if (closingAfter < 0) {
      decision = `Não recomendo agora: no ${selectedCard.name} o limite cai para ${formatCentsToBrl(remainingLimit)} e o saldo previsto de ${formatYmBr(stmtMonth)} fica negativo em ${formatCentsToBrl(closingAfter)}.`;
    } else if (exceedsPersonal || digest.cycle.remainingCents - perInstallmentCents < 0) {
      decision = `Depende: cabe no limite do ${selectedCard.name} (${formatCentsToBrl(remainingLimit)} livres), mas aperta sua meta/sobra em ${formatYmBr(stmtMonth)}.`;
    } else {
      decision = `Sim: no ${selectedCard.name} ainda sobram ${formatCentsToBrl(remainingLimit)} de limite e ${formatCentsToBrl(closingAfter)} previstos em ${formatYmBr(stmtMonth)}.`;
    }

    const bullets = [
      `• Limite do ${selectedCard.name}: disponível atual de ${formatCentsToBrl(selectedCard.availableLimitCents)}, ficando em ${formatCentsToBrl(remainingLimit)}.`,
      `• Fatura ${formatYmBr(stmtMonth)}: vencimento dia ${String(selectedCard.dueDay).padStart(2, "0")}, fechamento previsto da conta no mês em ${formatCentsToBrl(closingAfter)}.`,
      `• Para ajustar teto ou revisar itens, abra Contas > Cartões > ${selectedCard.name}.`,
    ];

    return sanitizeAiPlainText(
      [
        understoodLine,
        decision,
        bullets.join("\n"),
        "Quer simular outro cartão ou parcelamento?",
      ].join("\n\n"),
    );
  }

  // Compra fora do cartão (à vista na conta/ciclo)
  const balanceAfter = digest.inAccountsTodayCents - amountCents;
  const cycleAfter = digest.cycle.remainingCents - amountCents;
  let decision = "";
  if (cycleAfter < 0 || balanceAfter < 0) {
    decision = `Não recomendo agora: essa saída deixa a sobra do ciclo em ${formatCentsToBrl(cycleAfter)} e o saldo atual iria para ${formatCentsToBrl(balanceAfter)}.`;
  } else {
    decision = `Sim: seu saldo atual vai para ${formatCentsToBrl(balanceAfter)} e ainda restam ${formatCentsToBrl(cycleAfter)} no ciclo.`;
  }

  const bullets = [
    `• Saldo atual hoje: ${formatCentsToBrl(digest.inAccountsTodayCents)}, indo para ${formatCentsToBrl(balanceAfter)}.`,
    `• Sobra do ciclo: ${formatCentsToBrl(digest.cycle.remainingCents)}, ficando em ${formatCentsToBrl(cycleAfter)}.`,
    `• Você também pode testar opções no botão Simular do Início.`,
  ];

  return sanitizeAiPlainText(
    [
      understoodLine,
      decision,
      bullets.join("\n"),
      "Quer simular em outra data ou no cartão?",
    ].join("\n\n"),
  );
}

/**
 * Extrai um mês alvo (AAAA-MM) mencionado pelo usuário em português
 * (ex.: "até março de 2027", "em janeiro", "03/2027", "próximos 4 meses").
 */
export function extractTargetMonthFromQuestion(
  question: string,
  currentMonth: string,
): { targetMonth: string | null; isRangeUntil: boolean } {
  const norm = stripAccents(question);
  const isRangeUntil =
    /\bate\b/.test(norm) ||
    /\bproximos?\b/.test(norm) ||
    /\bdaqui\b/.test(norm);

  // 1) Formato explícito AAAA-MM
  const isoMatch = /\b(20\d{2})-(0[1-9]|1[0-2])\b/.exec(norm);
  if (isoMatch) {
    return { targetMonth: `${isoMatch[1]}-${isoMatch[2]}`, isRangeUntil };
  }

  // 2) Formato MM/AAAA
  const brMatch = /\b(0?[1-9]|1[0-2])\/(20\d{2})\b/.exec(norm);
  if (brMatch) {
    return {
      targetMonth: `${brMatch[2]}-${String(Number(brMatch[1])).padStart(2, "0")}`,
      isRangeUntil,
    };
  }

  // 3) "próximos N meses"
  const nextNMatch = /proximos?\s+(\d{1,2})\s+mes/.exec(norm);
  if (nextNMatch) {
    const n = Math.max(1, Math.min(12, Number(nextNMatch[1])));
    return {
      targetMonth: addYearMonths(currentMonth, n - 1),
      isRangeUntil: true,
    };
  }

  // 4) Nome do mês em português + ano opcional (ex.: "março de 2027", "janeiro")
  const [curYear, curMon] = currentMonth.split("-").map(Number);
  for (const [name, monNum] of Object.entries(MONTH_NAME_TO_NUM)) {
    const regex = new RegExp(`\\b${name}\\b(?:\\s*(?:de\\s*|\\/)?(20\\d{2}))?`);
    const m = regex.exec(norm);
    if (m) {
      let year = m[1] ? Number(m[1]) : curYear!;
      if (!m[1] && monNum < (curMon ?? 1)) {
        year = curYear! + 1;
      }
      return {
        targetMonth: `${year}-${String(monNum).padStart(2, "0")}`,
        isRangeUntil,
      };
    }
  }

  return { targetMonth: null, isRangeUntil };
}

function aggregateExpensesForMonths(months: readonly DigestMonthSummary[]) {
  const map = new Map<
    string,
    {
      description: string;
      categoryName: string;
      isMandatory: boolean;
      isFixedInstallment: boolean;
      totalCents: Cents;
      pendingTotalCents: Cents;
      count: number;
      pendingCount: number;
    }
  >();

  for (const m of months) {
    for (const exp of m.topExpenses) {
      const cleanDesc = exp.description
        .replace(/\s*\(\d+\/\d+\)\s*$/g, "")
        .trim();
      const key = stripAccents(cleanDesc);
      const prev = map.get(key);
      const isPending = exp.status === "pending";
      const pendingAdd = isPending ? exp.amountCents : 0;
      if (prev) {
        prev.totalCents += exp.amountCents;
        prev.pendingTotalCents += pendingAdd;
        prev.count += 1;
        if (isPending) prev.pendingCount += 1;
        if (!exp.isMandatory) prev.isMandatory = false;
        if (exp.isFixedInstallment) prev.isFixedInstallment = true;
      } else {
        map.set(key, {
          description: cleanDesc,
          categoryName: exp.categoryName,
          isMandatory: exp.isMandatory,
          isFixedInstallment: exp.isFixedInstallment,
          totalCents: exp.amountCents,
          pendingTotalCents: pendingAdd,
          count: 1,
          pendingCount: isPending ? 1 : 0,
        });
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => b.totalCents - a.totalCents);
}

function buildSavingsAnalysisReply(
  userMessage: string,
  digest: PlanFinancialDigest,
): string {
  const norm = stripAccents(userMessage);
  const { targetMonth, isRangeUntil } = extractTargetMonthFromQuestion(
    userMessage,
    digest.currentMonth,
  );
  const asksCurrentMonthOnly =
    !targetMonth && (norm.includes("neste mes") || norm.includes("este mes"));

  let windowMonths: DigestMonthSummary[] = [];
  let periodLabel = "";

  if (asksCurrentMonthOnly) {
    windowMonths = digest.monthlyBreakdown.slice(0, 1);
    periodLabel = `em ${formatYmBr(digest.currentMonth)}`;
  } else if (targetMonth && targetMonth >= digest.currentMonth) {
    windowMonths = digest.monthlyBreakdown.filter(
      (m) => m.month >= digest.currentMonth && m.month <= targetMonth,
    );
    if (windowMonths.length === 0) {
      windowMonths = digest.monthlyBreakdown.slice(0, 6);
    }
    periodLabel =
      isRangeUntil || windowMonths.length > 1
        ? `de ${formatYmBr(windowMonths[0]!.month)} até ${formatYmBr(windowMonths.at(-1)!.month)}`
        : `em ${formatYmBr(targetMonth)}`;
  } else {
    // Padrão: do mês atual até o mês mais crítico (ou 6 meses)
    const targetEnd =
      digest.forecast6m.lowestBalanceMonth?.month ??
      addYearMonths(digest.currentMonth, 5);
    windowMonths = digest.monthlyBreakdown.filter(
      (m) => m.month >= digest.currentMonth && m.month <= targetEnd,
    );
    if (windowMonths.length === 0) {
      windowMonths = digest.monthlyBreakdown.slice(0, 6);
    }
    periodLabel =
      windowMonths.length === 1
        ? `em ${formatYmBr(windowMonths[0]!.month)}`
        : `de ${formatYmBr(windowMonths[0]!.month)} até ${formatYmBr(windowMonths.at(-1)!.month)}`;
  }

  const lines: string[] = [];
  const totalInflows = sumCents(
    windowMonths.map((m) => m.payInflowsCents + m.otherInflowsCents),
  );
  const totalOutflows = sumCents(windowMonths.map((m) => m.totalOutflowsCents));
  const endingMonth = windowMonths.at(-1);
  const negativeInWindow = windowMonths.filter((m) => m.closingBalanceCents < 0);
  const worstInWindow = windowMonths.reduce<DigestMonthSummary | null>(
    (lowest, m) =>
      !lowest || m.closingBalanceCents < lowest.closingBalanceCents ? m : lowest,
    null,
  );

  lines.push(
    `Entendi: plano de economia ${periodLabel} em ${digest.planName}.`,
  );

  // 1) Diagnóstico numérico do período pedido
  const monthCount = windowMonths.length;
  if (worstInWindow && worstInWindow.closingBalanceCents < 0) {
    const deficitCents = Math.abs(worstInWindow.closingBalanceCents);
    const monthsToWorst = Math.max(
      1,
      windowMonths.findIndex((m) => m.month === worstInWindow.month) + 1,
    );
    const neededPerMonth = Math.ceil(deficitCents / monthsToWorst);
    lines.push(
      `No período (${monthCount} ${monthCount === 1 ? "mês" : "meses"}), as entradas somam ${formatCentsToBrl(totalInflows)} e as saídas ${formatCentsToBrl(totalOutflows)}, com ponto crítico em ${formatYmBr(worstInWindow.month)} (${formatCentsToBrl(worstInWindow.closingBalanceCents)}).\n` +
        `Meta concreta: reduzir gastos ou reforçar renda em ${formatCentsToBrl(neededPerMonth)}/mês até ${formatYmBr(worstInWindow.month)} zera o vermelho.`,
    );
  } else if (endingMonth) {
    lines.push(
      `Nesse período (${monthCount} ${monthCount === 1 ? "mês" : "meses"}), as entradas somam ${formatCentsToBrl(totalInflows)} contra ${formatCentsToBrl(totalOutflows)} em saídas, fechando ${formatYmBr(endingMonth.month)} em ${formatCentsToBrl(endingMonth.closingBalanceCents)}.`,
    );
  }

  // 2) Onde o dinheiro realmente está indo nesse período
  const expensesInWindow = aggregateExpensesForMonths(windowMonths);
  // Cortes imediatos: APENAS gastos ainda pendentes, opcionais e que não sejam parcelas fixas assumidas
  const optionalExpenses = expensesInWindow.filter(
    (e) => !e.isMandatory && !e.isFixedInstallment && e.pendingTotalCents > 0,
  );
  const cardOrVariable = expensesInWindow.filter((e) => {
    if (e.pendingTotalCents <= 0) return false;
    const c = stripAccents(e.categoryName);
    return (
      (!e.isMandatory && !e.isFixedInstallment) ||
      c.includes("cartao") ||
      c.includes("lazer") ||
      c.includes("alimenta") ||
      c.includes("outros") ||
      c.includes("transporte")
    );
  });

  // 3) Onde atacar de forma concreta (até 3 ações objetivas)
  const actions: string[] = [];

  if (digest.budgetAlerts.length > 0) {
    for (const a of digest.budgetAlerts.filter((x) => x.exceeded).slice(0, 2)) {
      const excess = a.spentCents - a.monthlyLimitCents;
      actions.push(
        `• **Voltar ao limite em ${a.name}:** você passou **${formatCentsToBrl(excess)}** do teto (${formatCentsToBrl(a.spentCents)} / ${formatCentsToBrl(a.monthlyLimitCents)}).`,
      );
    }
  }

  if (optionalExpenses.length > 0) {
    const optTotal = sumCents(optionalExpenses.map((e) => e.pendingTotalCents));
    const names = optionalExpenses
      .slice(0, 3)
      .map((e) => `${e.description} (${formatCentsToBrl(e.pendingTotalCents)})`)
      .join(", ");
    actions.push(
      `• **Cortes imediatos (gastos opcionais a vencer):** você ainda tem **${formatCentsToBrl(optTotal)}** pendentes em itens não obrigatórios (${names}). Reduzir metade libera **${formatCentsToBrl(Math.round(optTotal / 2))}** no período.`,
    );
  } else if (expensesInWindow.length > 0) {
    actions.push(
      `• **Sem gastos opcionais em aberto:** as contas pendentes desse período são parcelas fixas já assumidas ou itens obrigatórios. O ganho real agora está em evitar novas compras e frear novas parcelas até as atuais encerrarem.`,
    );
  }

  const cardExpenses = cardOrVariable.filter(
    (e) =>
      stripAccents(e.categoryName).includes("cartao") &&
      !e.isFixedInstallment &&
      e.pendingTotalCents > 0,
  );
  if (cardExpenses.length > 0) {
    const cardTotal = sumCents(cardExpenses.map((e) => e.pendingTotalCents));
    const cardNames = cardExpenses
      .slice(0, 3)
      .map((e) => e.description)
      .join(", ");
    actions.push(
      `• **Frear novos gastos no cartão (${cardNames}):** as faturas ainda a pagar somam **${formatCentsToBrl(cardTotal)}** nesse intervalo. Evitar novas compras no crédito libera fôlego conforme as faturas atuais passam.`,
    );
  }

  const topActions = actions.slice(0, 3);
  if (topActions.length > 0) {
    lines.push(`**Onde economizar na prática:**\n${topActions.join("\n")}`);
  }

  // Bloco expansível ("Ver detalhes") com detalhamento mês a mês e maiores despesas
  const detailLines: string[] = [];
  if (expensesInWindow.length > 0) {
    const topList = expensesInWindow
      .slice(0, 5)
      .map((e) => {
        const avg = Math.round(e.totalCents / Math.max(1, e.count));
        const tag = e.isFixedInstallment
          ? "Parcela fixa"
          : e.isMandatory
            ? "Obrigatório"
            : "Opcional";
        const freqText =
          e.count > 1
            ? `${formatCentsToBrl(e.totalCents)} total · ~${formatCentsToBrl(avg)}/mês em ${e.count}x`
            : formatCentsToBrl(e.totalCents);
        return `• ${e.description} (${e.categoryName} · ${tag}): ${freqText}`;
      })
      .join("\n");
    detailLines.push(`Maiores despesas registradas nesse período:\n${topList}`);
  }

  if (negativeInWindow.length > 0 && windowMonths.length > 1) {
    const redLines = negativeInWindow
      .slice(0, 5)
      .map(
        (m) =>
          `• ${formatYmBr(m.month)}: entradas ${formatCentsToBrl(m.payInflowsCents + m.otherInflowsCents)} menos saídas ${formatCentsToBrl(m.totalOutflowsCents)} fecha em ${formatCentsToBrl(m.closingBalanceCents)}`,
      )
      .join("\n");
    detailLines.push(`Meses no vermelho nesse intervalo:\n${redLines}`);
  }

  if (detailLines.length > 0) {
    lines.push(`---DETALHES---\n\n${detailLines.join("\n\n")}`);
  }

  return sanitizeAiPlainText(lines.join("\n\n"));
}

function buildMonthDetailReply(
  monthSummary: DigestMonthSummary,
  planName: string,
): string {
  const totalIn = monthSummary.payInflowsCents + monthSummary.otherInflowsCents;
  const bullets: string[] = [
    `• Entradas previstas: +${formatCentsToBrl(totalIn)} e saídas previstas de -${formatCentsToBrl(monthSummary.totalOutflowsCents)}.`,
    `• Resultado de ${formatYmBr(monthSummary.month)}: ${formatCentsToBrl(monthSummary.netMonthCents)}, fechando o saldo acumulado em ${formatCentsToBrl(monthSummary.closingBalanceCents)}.`,
  ];

  if (monthSummary.topExpenses.length > 0) {
    const topNames = monthSummary.topExpenses
      .slice(0, 2)
      .map(
        (e) =>
          `${e.description} (${formatCentsToBrl(e.amountCents)})`,
      )
      .join(" e ");
    bullets.push(`• Maiores contas do mês: ${topNames} — veja tudo em Gastos.`);
  } else {
    bullets.push(`• Nenhuma despesa lançada para ${formatYmBr(monthSummary.month)}; use Previsão para acompanhar o ciclo.`);
  }

  return sanitizeAiPlainText(
    [
      `Entendi: consulta sobre a sobra e previsão de ${formatYmBr(monthSummary.month)} em ${planName}.`,
      bullets.slice(0, 3).join("\n"),
      "Quer comparar com outro mês ou ver onde economizar?",
    ].join("\n\n"),
  );
}

function buildDeterministicReply(
  userMessage: string,
  digest: PlanFinancialDigest,
  proposedAction: ProposedAiAction | null,
  history: { role: "user" | "assistant"; content: string }[] = [],
): string {
  const norm = stripAccents(userMessage);
  const lines: string[] = [];

  if (proposedAction) {
    lines.push(
      `Entendi: solicitação para ${proposedAction.label}.`,
    );
    lines.push(
      `Nenhuma mudança foi gravada ainda — confirme abaixo para aplicar no planejamento ${digest.planName}.`,
    );
    return sanitizeAiPlainText(lines.join("\n\n"));
  }

  // 0) Decisão de compra / assinatura (com manutenção de contexto da conversa)
  const purchaseReply = buildPurchaseDecisionReply(userMessage, digest, history);
  if (purchaseReply) {
    return purchaseReply;
  }

  // 1) Economia / cortar gastos / sair do vermelho (com suporte a período "até março de 2027")
  if (
    norm.includes("economi") ||
    norm.includes("cortar") ||
    norm.includes("reduzir") ||
    norm.includes("poupar") ||
    norm.includes("sair do vermelho") ||
    norm.includes("o que posso cortar")
  ) {
    return buildSavingsAnalysisReply(userMessage, digest);
  }

  // 2) Pergunta sobre um mês específico (ex.: "quanto sobra em dezembro?", "gastos de dezembro")
  const { targetMonth, isRangeUntil } = extractTargetMonthFromQuestion(
    userMessage,
    digest.currentMonth,
  );
  if (
    targetMonth &&
    !isRangeUntil &&
    !norm.includes("previs") &&
    !norm.includes("6 meses")
  ) {
    const foundMonth = digest.monthlyBreakdown.find(
      (m) => m.month === targetMonth,
    );
    if (foundMonth) {
      return buildMonthDetailReply(foundMonth, digest.planName);
    }
  }

  // 3) Previsão mês a mês / futuro / saldo negativo
  if (
    norm.includes("previs") ||
    norm.includes("futuro") ||
    norm.includes("negativo") ||
    norm.includes("vermelho") ||
    norm.includes("mes a mes") ||
    (targetMonth && isRangeUntil)
  ) {
    const monthsToShow =
      targetMonth && targetMonth >= digest.currentMonth
        ? digest.monthlyBreakdown.filter((m) => m.month <= targetMonth)
        : digest.monthlyBreakdown.slice(0, 6);
    const list = monthsToShow.length > 0 ? monthsToShow : digest.monthlyBreakdown.slice(0, 6);
    const negs = list.filter((m) => m.closingBalanceCents < 0);
    const worst = negs.length > 0
      ? negs.reduce((a, b) => (b.closingBalanceCents < a.closingBalanceCents ? b : a))
      : null;

    const bullets = list.slice(0, 3).map((m) => {
      const totalIn = m.payInflowsCents + m.otherInflowsCents;
      return `• ${formatYmBr(m.month)}: entradas +${formatCentsToBrl(totalIn)}, saídas -${formatCentsToBrl(m.totalOutflowsCents)} e saldo final de ${formatCentsToBrl(m.closingBalanceCents)}.`;
    });

    const summaryLine = worst
      ? `Há ${negs.length} mês(es) no vermelho até ${formatYmBr(list.at(-1)!.month)}, chegando a ${formatCentsToBrl(worst.closingBalanceCents)} em ${formatYmBr(worst.month)}.`
      : `Nenhum mês negativo previsto nesse período, fechando ${formatYmBr(list.at(-1)!.month)} em ${formatCentsToBrl(list.at(-1)!.closingBalanceCents)}.`;

    return sanitizeAiPlainText(
      [
        `Entendi: previsão de ${formatYmBr(list[0]!.month)} a ${formatYmBr(list.at(-1)!.month)} em ${digest.planName}.`,
        summaryLine,
        bullets.join("\n"),
        "Abra Previsão para ver todos os meses ou pergunte onde economizar.",
      ].join("\n\n"),
    );
  }

  // 4) Salário, empréstimos CLT, aumentos
  if (
    norm.includes("salario") ||
    norm.includes("emprestimo") ||
    norm.includes("renda") ||
    norm.includes("aumento")
  ) {
    if (digest.activeSchedules.length === 0) {
      return sanitizeAiPlainText(
        `Entendi: consulta sobre salário e renda em ${digest.planName}.\n\nVocê ainda não cadastrou regra de salário ativa; abra Salário ou toque em + > Renda.\n\nQuer lançar uma renda agora?`,
      );
    }
    const bullets = digest.activeSchedules.slice(0, 3).map((s) =>
      `• ${s.name} (${s.frequency === "biweekly" ? "Quinzenal" : "Mensal"}): líquido atual de ${formatCentsToBrl(s.currentMonthNetCents)}/mês.`,
    );
    return sanitizeAiPlainText(
      [
        `Entendi: consulta sobre salário e descontos em ${digest.planName}.`,
        bullets.join("\n"),
        "Abra Salário para conferir eventos ou editar regras.",
      ].join("\n\n"),
    );
  }

  // 5) Categorias / maiores pesos / cartões
  if (
    norm.includes("categoria") ||
    norm.includes("limite") ||
    norm.includes("onde gasto") ||
    norm.includes("mais pesam") ||
    norm.includes("cartao")
  ) {
    const bullets: string[] = [];
    for (const cat of digest.topExpenseCategories.slice(0, 2)) {
      const limitPart =
        cat.monthlyLimitCents !== null
          ? ` de ${formatCentsToBrl(cat.monthlyLimitCents)} (${cat.usagePct}%)`
          : "";
      bullets.push(`• ${cat.name}: ${formatCentsToBrl(cat.spentCents)}${limitPart} em ${formatYmBr(digest.currentMonth)}.`);
    }
    if (digest.creditCards.length > 0 && bullets.length < 3) {
      const c = digest.creditCards[0]!;
      bullets.push(`• Cartão ${c.name}: limite disponível de ${formatCentsToBrl(c.availableLimitCents)}; ajuste em Contas > Cartões > ${c.name}.`);
    }
    if (bullets.length === 0) {
      bullets.push("• Ainda não há despesas suficientes neste mês; lance um gasto ou revise Categorias.");
    }
    return sanitizeAiPlainText(
      [
        `Entendi: consulta sobre categorias e cartões em ${digest.planName}.`,
        bullets.slice(0, 3).join("\n"),
        "Quer ver onde pode economizar neste mês?",
      ].join("\n\n"),
    );
  }

  // 6) Resumo geral do saldo atual + ciclo + próximos meses
  const bullets = [
    `• Saldo atual hoje: ${formatCentsToBrl(digest.inAccountsTodayCents)}, com sobra no ciclo de ${formatCentsToBrl(digest.cycle.remainingCents)}.`,
    `• Em ${formatYmBr(digest.currentMonth)}: entradas de +${formatCentsToBrl(digest.currentMonthTotals.incomeCents)} e saídas de -${formatCentsToBrl(digest.currentMonthTotals.expenseCents)}.`,
  ];
  if (digest.forecast6m.negativeMonths.length > 0 && digest.forecast6m.lowestBalanceMonth) {
    bullets.push(
      `• Atenção em Previsão: menor saldo nos próximos 6 meses é ${formatCentsToBrl(digest.forecast6m.lowestBalanceMonth.closingBalanceCents)} em ${formatYmBr(digest.forecast6m.lowestBalanceMonth.month)}.`,
    );
  } else {
    bullets.push(
      `• Previsão para os próximos 6 meses está positiva, fechando em ${formatCentsToBrl(digest.forecast6m.finalBalanceCents)}.`,
    );
  }

  return sanitizeAiPlainText(
    [
      `Entendi: resumo geral de ${digest.planName}.`,
      bullets.slice(0, 3).join("\n"),
      "Quer perguntar se cabe uma compra ou ver quanto sobra em algum mês?",
    ].join("\n\n"),
  );
}

function buildSystemPrompt(digest: PlanFinancialDigest): string {
  return [
    "Você é o assistente financeiro pessoal do aplicativo Meu Bolso, falando em português do Brasil (pt-BR) de forma direta, objetiva e amigável.",
    "REGRAS OBRIGATÓRIAS:",
    "1. FONTE ÚNICA DE NÚMEROS: use EXCLUSIVAMENTE os valores exatos em centavos (divida por 100 para R$ X.XXX,XX) do JSON abaixo (inAccountsTodayCents como Saldo atual, cycle.remainingCents como Sobra no ciclo, creditCards, monthlyBreakdown, topExpenseCategories). NUNCA calcule valores do zero nem invente dados; se algum dado não existir no JSON, diga que não tem essa informação.",
    "2. NÃO USE MARKDOWN VISÍVEL: nunca escreva ###, **, *, crases ou aspas soltas de destaque. Use apenas texto limpo, títulos curtos em linha própria e tópicos com `• `.",
    "3. CONFIRME E DECIDA CURTO: comece confirmando em 1 linha (`Entendi: ...`). Em perguntas de compra ou assinatura (`posso comprar...`, `posso assinar...`), comece a decisão com Sim, Não recomendo agora ou Depende seguido do motivo em 1 frase. Se faltar valor ou cartão, pergunte só o que falta em 1 frase. Use no máximo 3 pontos (`• `), cada um com 1 frase, e termine com uma pergunta curta de próxima ação.",
    "4. SUGESTÕES SOMENTE DE TELAS REAIS DO APP: só cite funções existentes no Meu Bolso: Lançar, Gastos, Contas, Cartões, Metas, Previsão e Simular (ex.: 'Abra Contas > Cartões > Nubank para ajustar o limite').",
    "5. NUNCA mencione 'disponível por dia' (mostre apenas Saldo atual e Sobra no ciclo). NUNCA sugira cortar contas já pagas ou parcelas fixas assumidas (`isFixedInstallment: true`). NUNCA recomende investimentos.",
    "6. MANTENHA O CONTEXTO DA CONVERSA: se a pergunta anterior falava de uma compra/cartão e o usuário disser 'e no PicPay?', aplique o mesmo valor/item ao outro cartão.",
    "",
    "DADOS PRÉ-CALCULADOS DO PLANEJAMENTO ATIVO (centavos inteiros; ex.: 11000 = R$ 110,00):",
    JSON.stringify(digest),
  ].join("\n");
}

async function callVercelAiGateway(params: {
  token: string;
  model: string;
  systemPrompt: string;
  history: { role: "user" | "assistant"; content: string }[];
  userMessage: string;
}): Promise<string | null> {
  const response = await fetch(
    "https://ai-gateway.vercel.sh/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        model: params.model,
        temperature: 0.35,
        max_tokens: 900,
        messages: [
          { role: "system", content: params.systemPrompt },
          ...params.history.slice(-8).map((h) => ({
            role: h.role,
            content: h.content,
          })),
          { role: "user", content: params.userMessage },
        ],
      }),
      signal: AbortSignal.timeout(18000),
    },
  );

  if (!response.ok) return null;
  const json = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return json.choices?.[0]?.message?.content?.trim() || null;
}

export async function generateAiAssistantReply(params: {
  userMessage: string;
  digest: PlanFinancialDigest;
  proposedAction: ProposedAiAction | null;
  history: { role: "user" | "assistant"; content: string }[];
  oidcToken?: string | null;
}): Promise<{ content: string; mode: AiExecutionMode }> {
  // Guardrail determinístico contra recomendações de investimento
  if (containsInvestmentAdviceRequest(params.userMessage)) {
    return {
      content: INVESTMENT_REFUSAL_MESSAGE,
      mode: getConfiguredAiMode(params.oidcToken),
    };
  }

  // Se houver ação estruturada detectada, apresenta imediatamente o cartão de confirmação
  if (params.proposedAction) {
    return {
      content: buildDeterministicReply(
        params.userMessage,
        params.digest,
        params.proposedAction,
        params.history,
      ),
      mode: getConfiguredAiMode(params.oidcToken),
    };
  }

  const mode = getConfiguredAiMode(params.oidcToken);
  if (mode === "local_deterministic") {
    return {
      content: buildDeterministicReply(
        params.userMessage,
        params.digest,
        params.proposedAction,
        params.history,
      ),
      mode,
    };
  }

  const systemPrompt = buildSystemPrompt(params.digest);

  try {
    if (mode === "gemini") {
      const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [
              ...params.history.slice(-8).map((h) => ({
                role: h.role === "assistant" ? "model" : "user",
                parts: [{ text: h.content }],
              })),
              { role: "user", parts: [{ text: params.userMessage }] },
            ],
            generationConfig: {
              temperature: 0.35,
              maxOutputTokens: 900,
            },
          }),
          signal: AbortSignal.timeout(18000),
        },
      );

      if (response.ok) {
        const json = (await response.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          return { content: sanitizeAiPlainText(text), mode: "gemini" };
        }
      }
    } else if (mode === "openai") {
      const apiKey = process.env.OPENAI_API_KEY?.trim() ?? "";
      const response = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            temperature: 0.35,
            max_tokens: 900,
            messages: [
              { role: "system", content: systemPrompt },
              ...params.history.slice(-8).map((h) => ({
                role: h.role,
                content: h.content,
              })),
              { role: "user", content: params.userMessage },
            ],
          }),
          signal: AbortSignal.timeout(18000),
        },
      );

      if (response.ok) {
        const json = (await response.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        const text = json.choices?.[0]?.message?.content?.trim();
        if (text) {
          return { content: sanitizeAiPlainText(text), mode: "openai" };
        }
      }
    } else if (mode === "ai_gateway") {
      const gatewayToken =
        process.env.AI_GATEWAY_API_KEY?.trim() ||
        params.oidcToken?.trim() ||
        process.env.VERCEL_OIDC_TOKEN?.trim() ||
        "";

      if (gatewayToken) {
        const primaryModel =
          process.env.AI_GATEWAY_MODEL?.trim() || "google/gemini-2.5-flash";
        const primaryText = await callVercelAiGateway({
          token: gatewayToken,
          model: primaryModel,
          systemPrompt,
          history: params.history,
          userMessage: params.userMessage,
        });
        if (primaryText) {
          return {
            content: sanitizeAiPlainText(primaryText),
            mode: "ai_gateway",
          };
        }

        // Fallback leve caso o modelo primário esteja indisponível
        if (primaryModel !== "google/gemini-2.5-flash-lite") {
          const fallbackText = await callVercelAiGateway({
            token: gatewayToken,
            model: "google/gemini-2.5-flash-lite",
            systemPrompt,
            history: params.history,
            userMessage: params.userMessage,
          });
          if (fallbackText) {
            return {
              content: sanitizeAiPlainText(fallbackText),
              mode: "ai_gateway",
            };
          }
        }
      }
    }
  } catch {
    // Fallback automático para o motor analítico local se o provedor falhar
  }

  return {
    content: buildDeterministicReply(
      params.userMessage,
      params.digest,
      params.proposedAction,
      params.history,
    ),
    mode: "local_deterministic",
  };
}
