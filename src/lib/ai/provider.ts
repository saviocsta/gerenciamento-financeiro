/**
 * Orquestrador server-only de respostas de IA do Meu Bolso.
 * - Suporta Vercel AI Gateway (via AI_GATEWAY_API_KEY ou VERCEL_OIDC_TOKEN),
 *   Google Gemini (GEMINI_API_KEY) e OpenAI (OPENAI_API_KEY).
 * - Fallback analítico local profundo e sensível ao período/mês da pergunta
 *   usando exclusivamente os dados pré-calculados em centavos do motor financeiro.
 * - Bloqueia recomendações de investimentos em qualquer modo.
 */

import { addYearMonths } from "@/lib/finance/forecast";
import { formatCentsToBrl, sumCents, type Cents } from "@/lib/finance/money";
import { stripAccents } from "@/lib/import-export/parse";
import {
  containsInvestmentAdviceRequest,
  INVESTMENT_REFUSAL_MESSAGE,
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
    `### Plano prático de economia para **${digest.planName}** (${periodLabel})`,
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
      `No período (${monthCount} ${monthCount === 1 ? "mês" : "meses"}), suas entradas somam **${formatCentsToBrl(totalInflows)}** contra **${formatCentsToBrl(totalOutflows)}** em saídas. O ponto mais crítico é **${formatYmBr(worstInWindow.month)}**, fechando em **${formatCentsToBrl(worstInWindow.closingBalanceCents)}**.\n` +
        `• **Meta concreta:** cortar gastos ou reforçar renda em **${formatCentsToBrl(neededPerMonth)}/mês** até ${formatYmBr(worstInWindow.month)} zera o vermelho.`,
    );
  } else if (endingMonth) {
    lines.push(
      `Nesse período (${monthCount} ${monthCount === 1 ? "mês" : "meses"}), suas entradas somam **${formatCentsToBrl(totalInflows)}** e as saídas **${formatCentsToBrl(totalOutflows)}**, terminando **${formatYmBr(endingMonth.month)}** com saldo projetado de **${formatCentsToBrl(endingMonth.closingBalanceCents)}**.`,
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
        return `• **${e.description}** (${e.categoryName} · ${tag}): **${freqText}**`;
      })
      .join("\n");
    detailLines.push(`**Maiores despesas registradas nesse período:**\n${topList}`);
  }

  if (negativeInWindow.length > 0 && windowMonths.length > 1) {
    const redLines = negativeInWindow
      .slice(0, 5)
      .map(
        (m) =>
          `• **${formatYmBr(m.month)}:** entradas ${formatCentsToBrl(m.payInflowsCents + m.otherInflowsCents)} − saídas ${formatCentsToBrl(m.totalOutflowsCents)} → saldo acumulado **${formatCentsToBrl(m.closingBalanceCents)}**`,
      )
      .join("\n");
    detailLines.push(`**Meses no vermelho nesse intervalo:**\n${redLines}`);
  }

  if (detailLines.length > 0) {
    lines.push(`---DETALHES---\n\n${detailLines.join("\n\n")}`);
  }

  return lines.join("\n\n");
}

function buildMonthDetailReply(
  monthSummary: DigestMonthSummary,
  planName: string,
): string {
  const totalIn = monthSummary.payInflowsCents + monthSummary.otherInflowsCents;
  const lines: string[] = [
    `### Raio-X de **${formatYmBr(monthSummary.month)}** (${planName})`,
    `• **Entradas previstas:** +${formatCentsToBrl(totalIn)} (salário/renda: ${formatCentsToBrl(monthSummary.payInflowsCents)}${monthSummary.otherInflowsCents > 0 ? ` · outras: ${formatCentsToBrl(monthSummary.otherInflowsCents)}` : ""})\n` +
      `• **Saídas previstas:** -${formatCentsToBrl(monthSummary.totalOutflowsCents)}\n` +
      `• **Resultado do mês:** **${formatCentsToBrl(monthSummary.netMonthCents)}**\n` +
      `• **Saldo acumulado ao final do mês:** **${formatCentsToBrl(monthSummary.closingBalanceCents)}**`,
  ];

  if (monthSummary.topExpenses.length > 0) {
    const expLines = monthSummary.topExpenses
      .slice(0, 6)
      .map(
        (e) =>
          `• **${e.description}**${e.installmentLabel ? ` (${e.installmentLabel})` : ""}: **-${formatCentsToBrl(e.amountCents)}** · ${e.categoryName} (${e.isMandatory ? "Obrigatório" : "Opcional"})`,
      )
      .join("\n");
    lines.push(`**Principais contas desse mês:**\n${expLines}`);
  } else {
    lines.push("Nenhuma despesa cadastrada especificamente para esse mês.");
  }

  return lines.join("\n\n");
}

function buildDeterministicReply(
  userMessage: string,
  digest: PlanFinancialDigest,
  proposedAction: ProposedAiAction | null,
): string {
  const norm = stripAccents(userMessage);
  const lines: string[] = [];

  if (proposedAction) {
    lines.push(
      `Preparei uma sugestão de alteração para o planejamento **${digest.planName}**: **${proposedAction.label}**.`,
    );
    lines.push(
      "Nenhuma mudança foi gravada ainda — clique em **Confirmar alteração** abaixo se quiser aplicá-la.",
    );
    return lines.join("\n\n");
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

  // 2) Pergunta sobre um mês específico (ex.: "como fica janeiro de 2027?", "gastos de dezembro")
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

    lines.push(
      `### Previsão mês a mês de **${digest.planName}** (${formatYmBr(list[0]!.month)} a ${formatYmBr(list.at(-1)!.month)})`,
    );

    const monthRows = list
      .map((m) => {
        const totalIn = m.payInflowsCents + m.otherInflowsCents;
        const statusFlag = m.closingBalanceCents < 0 ? "⚠️" : "✓";
        return `• ${statusFlag} **${formatYmBr(m.month)}:** entradas +${formatCentsToBrl(totalIn)} · saídas -${formatCentsToBrl(m.totalOutflowsCents)} · saldo final **${formatCentsToBrl(m.closingBalanceCents)}**`;
      })
      .join("\n");
    lines.push(monthRows);

    const negs = list.filter((m) => m.closingBalanceCents < 0);
    if (negs.length > 0) {
      const worst = negs.reduce((a, b) =>
        b.closingBalanceCents < a.closingBalanceCents ? b : a,
      );
      lines.push(
        `Atenção: há **${negs.length} mês(es) no vermelho** nesse período. O menor saldo é **${formatCentsToBrl(worst.closingBalanceCents)}** em **${formatYmBr(worst.month)}**. Pergunte **"onde posso economizar até ${formatYmBr(worst.month)}"** para ver exatamente quais contas atacam esse saldo.`,
      );
    } else {
      lines.push(
        `Nenhum mês negativo previsto nesse período! O saldo final projetado é de **${formatCentsToBrl(list.at(-1)!.closingBalanceCents)}**.`,
      );
    }
    return lines.join("\n\n");
  }

  // 4) Salário, empréstimos CLT, aumentos
  if (
    norm.includes("salario") ||
    norm.includes("emprestimo") ||
    norm.includes("renda") ||
    norm.includes("aumento")
  ) {
    lines.push(`### Salário e descontos em **${digest.planName}**`);
    if (digest.activeSchedules.length === 0) {
      lines.push(
        "Você ainda não cadastrou uma regra de salário ativa em **Salário e Renda**.",
      );
    } else {
      for (const s of digest.activeSchedules) {
        lines.push(
          `• **${s.name}** (${s.frequency === "biweekly" ? "Quinzenal" : "Mensal"}): líquido atual **${formatCentsToBrl(s.currentMonthNetCents)}/mês**`,
        );
        if (s.loans.length > 0) {
          const loansText = s.loans
            .map(
              (l) =>
                `  - ${l.label}: -${formatCentsToBrl(l.totalCents)}/mês (${l.startMonth ? `início ${formatYmBr(l.startMonth)}` : "já ativo"}${l.endMonth ? `, fim ${formatYmBr(l.endMonth)}` : ""})`,
            )
            .join("\n");
          lines.push(loansText);
        }
        if (s.salaryAdjustments.length > 0) {
          const adjText = s.salaryAdjustments
            .map(
              (a) =>
                `  - ${a.label}: a partir de ${formatYmBr(a.effectiveMonth)} → líquido base ${formatCentsToBrl(a.netBeforeLoansCents)}/mês`,
            )
            .join("\n");
          lines.push(adjText);
        }
      }
    }
    return lines.join("\n\n");
  }

  // 5) Categorias / maiores pesos / cartões
  if (
    norm.includes("categoria") ||
    norm.includes("limite") ||
    norm.includes("onde gasto") ||
    norm.includes("mais pesam") ||
    norm.includes("cartao")
  ) {
    lines.push(
      `### O que mais pesa em **${digest.planName}**`,
    );
    if (digest.topExpenseCategories.length > 0) {
      const catLines = digest.topExpenseCategories
        .slice(0, 6)
        .map((cat) => {
          const limitPart =
            cat.monthlyLimitCents !== null
              ? ` (limite ${formatCentsToBrl(cat.monthlyLimitCents)} · ${cat.usagePct}%)`
              : "";
          return `• **${cat.name}:** ${formatCentsToBrl(cat.spentCents)}${limitPart}`;
        })
        .join("\n");
      lines.push(`**Categorias em ${formatYmBr(digest.currentMonth)}:**\n${catLines}`);
    }
    if (digest.topExpensesInHorizon.length > 0) {
      const expLines = digest.topExpensesInHorizon
        .slice(0, 6)
        .map(
          (e) =>
            `• **${e.description}** (${e.categoryName}): **${formatCentsToBrl(e.totalCents)}** nos próximos meses (~${formatCentsToBrl(e.monthlyAvgCents)}/mês)`,
        )
        .join("\n");
      lines.push(`**Maiores contas nos próximos 6 meses:**\n${expLines}`);
    }
    return lines.join("\n\n");
  }

  // 6) Resumo geral do ciclo + mês + próximos meses
  lines.push(
    `### Resumo de **${digest.planName}** (ciclo ${digest.cycle.cycleStartDate.split("-").reverse().join("/")} a ${digest.cycle.cycleEndDate.split("-").reverse().join("/")})`,
  );
  lines.push(
    `• **Sobra no ciclo atual:** **${formatCentsToBrl(digest.cycle.remainingCents)}** (**${formatCentsToBrl(digest.cycle.availablePerDayCents)}/dia** nos próximos ${digest.cycle.remainingDays} dia(s)).\n` +
      `• **Em ${formatYmBr(digest.currentMonth)}:** entradas de **+${formatCentsToBrl(digest.currentMonthTotals.incomeCents)}**, saídas de **-${formatCentsToBrl(digest.currentMonthTotals.expenseCents)}** (${formatCentsToBrl(digest.currentMonthTotals.mandatoryExpenseCents)} obrigatórias) e guardado de **${formatCentsToBrl(digest.currentMonthTotals.savingsCents)}**.`,
  );

  if (digest.topExpensesInHorizon.length > 0) {
    const top3 = digest.topExpensesInHorizon
      .slice(0, 3)
      .map(
        (e) =>
          `${e.description} (${formatCentsToBrl(e.monthlyAvgCents)}/mês)`,
      )
      .join(", ");
    lines.push(`• **Maiores compromissos próximos:** ${top3}.`);
  }

  if (digest.forecast6m.negativeMonths.length > 0 && digest.forecast6m.lowestBalanceMonth) {
    lines.push(
      `• **Alerta dos próximos 6 meses:** há **${digest.forecast6m.negativeMonths.length} mês(es)** no vermelho, chegando a **${formatCentsToBrl(digest.forecast6m.lowestBalanceMonth.closingBalanceCents)}** em **${formatYmBr(digest.forecast6m.lowestBalanceMonth.month)}**.`,
    );
  }

  lines.push(
    'Você pode perguntar por exemplo: **"onde posso economizar até março de 2027?"**, **"como vai ficar dezembro?"**, **"quais gastos mais pesam?"** ou pedir **"definir limite de Cartão de crédito para 500"**.',
  );

  return lines.join("\n\n");
}

function buildSystemPrompt(digest: PlanFinancialDigest): string {
  return [
    "Você é o assistente financeiro pessoal do aplicativo Meu Bolso, falando em português do Brasil (pt-BR) de forma direta, prática, amigável e bem estruturada.",
    "REGRAS OBRIGATÓRIAS:",
    "1. Use EXCLUSIVAMENTE os valores exatos em centavos (divida por 100 para formatar em R$ X.XXX,XX) e os nomes reais de despesas, categorias, salários, empréstimos e meses fornecidos no JSON abaixo. NUNCA invente números.",
    "2. Responda ESPECIFICAMENTE ao que o usuário perguntou (por exemplo, se ele perguntou 'até março de 2027', analise exatamente os meses de currentMonth até 2027-03, cite as despesas reais desse período, o saldo projetado mês a mês e onde ele pode cortar/segurar gastos na prática).",
    "3. NUNCA sugira cortar despesas já pagas (status: 'paid') nem parcelas fixas / financiamentos / empréstimos já assumidos (isFixedInstallment: true). Sugira cortes apenas sobre gastos variáveis/opcionais ainda pendentes (status: 'pending', isFixedInstallment: false) ou oriente a frear novas compras futuras no cartão.",
    "4. Você analisa apenas o planejamento ativo informado. Nunca misture com outros planejamentos.",
    "5. NUNCA faça recomendações de investimentos (ações, FIIs, criptomoedas, CDBs, Tesouro, fundos ou ativos financeiros). Se pedirem, recuse educadamente e foque em orçamento, gastos e metas.",
    "6. NUNCA diga que alterou dados automaticamente. Qualquer alteração exige confirmação explícita do usuário na interface.",
    "7. Responda de forma objetiva neste formato: comece com a **Meta** principal em 1-2 linhas, liste **no máximo 3 ações práticas** com marcadores (• ) e, se houver detalhamento mês a mês ou lista completa de contas, coloque após uma linha contendo apenas `---DETALHES---` para ficar recolhido em 'Ver detalhes'.",
    "",
    "DADOS PRÉ-CALCULADOS DO PLANEJAMENTO ATIVO (valores em centavos; ex.: 15000 = R$ 150,00):",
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
          return { content: text, mode: "gemini" };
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
          return { content: text, mode: "openai" };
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
          return { content: primaryText, mode: "ai_gateway" };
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
            return { content: fallbackText, mode: "ai_gateway" };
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
    ),
    mode: "local_deterministic",
  };
}
