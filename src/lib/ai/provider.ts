/**
 * Orquestrador server-only de respostas de IA.
 * - Chaves de API vivem exclusivamente no servidor (GEMINI_API_KEY ou OPENAI_API_KEY).
 * - Funciona 100% em modo determinístico local quando nenhuma chave está configurada.
 * - Bloqueia recomendações de investimentos em qualquer modo.
 */

import { formatCentsToBrl } from "@/lib/finance/money";
import { stripAccents } from "@/lib/import-export/parse";
import {
  containsInvestmentAdviceRequest,
  INVESTMENT_REFUSAL_MESSAGE,
  type PlanFinancialDigest,
  type ProposedAiAction,
} from "./analyzer";

export type AiExecutionMode = "gemini" | "openai" | "local_deterministic";

export function getConfiguredAiMode(): AiExecutionMode {
  if (process.env.GEMINI_API_KEY?.trim()) return "gemini";
  if (process.env.OPENAI_API_KEY?.trim()) return "openai";
  return "local_deterministic";
}

export function getAiMonthlyLimit(): number {
  const raw = Number(process.env.AI_MONTHLY_LIMIT ?? "60");
  if (!Number.isFinite(raw) || raw < 5 || raw > 1000) return 60;
  return Math.floor(raw);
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
      `Preparei uma sugestão de alteração para o planejamento "${digest.planName}": **${proposedAction.label}**.`,
    );
    lines.push(
      "Nenhuma mudança foi gravada ainda — clique em **Confirmar alteração** abaixo se quiser aplicá-la.",
    );
    return lines.join("\n\n");
  }

  if (
    norm.includes("economi") ||
    norm.includes("cortar") ||
    norm.includes("reduzir") ||
    norm.includes("poupar")
  ) {
    lines.push(
      `Análise de economia para **${digest.planName}** (mês ${digest.currentMonth}):`,
    );
    if (digest.savingsSuggestions.length === 0) {
      lines.push(
        `No momento você tem ${formatCentsToBrl(digest.currentMonthTotals.expenseCents)} em despesas registradas neste mês e nenhum estouro de limite. Cadastre seus gastos e limites de categorias para gerar oportunidades específicas de economia.`,
      );
    } else {
      for (const s of digest.savingsSuggestions) {
        lines.push(
          `• **${s.title}**: ${s.rationale}`,
        );
      }
    }
    return lines.join("\n\n");
  }

  if (
    norm.includes("previs") ||
    norm.includes("futuro") ||
    norm.includes("negativo") ||
    norm.includes("vermelho")
  ) {
    lines.push(
      `Previsão de 6 meses para **${digest.planName}**:`,
    );
    if (digest.forecast6m.negativeMonths.length === 0) {
      lines.push(
        `Nenhum mês negativo previsto nos próximos 6 meses. O saldo projetado ao final do horizonte é de **${formatCentsToBrl(digest.forecast6m.finalBalanceCents)}**.`,
      );
    } else {
      const negList = digest.forecast6m.negativeMonths
        .map((m) => `${m.month} (${formatCentsToBrl(m.closingBalanceCents)})`)
        .join(", ");
      lines.push(
        `Atenção: há **${digest.forecast6m.negativeMonths.length}** mês(es) com saldo negativo previsto: ${negList}.`,
      );
      if (digest.forecast6m.lowestBalanceMonth) {
        lines.push(
          `Menor saldo previsto: **${formatCentsToBrl(digest.forecast6m.lowestBalanceMonth.closingBalanceCents)}** em ${digest.forecast6m.lowestBalanceMonth.month}.`,
        );
      }
    }
    return lines.join("\n\n");
  }

  if (norm.includes("categoria") || norm.includes("limite") || norm.includes("onde gasto")) {
    lines.push(`Principais categorias de despesa em ${digest.currentMonth}:`);
    if (digest.topExpenseCategories.length === 0) {
      lines.push("Ainda não há despesas categorizadas neste mês.");
    } else {
      for (const cat of digest.topExpenseCategories.slice(0, 5)) {
        const limitPart =
          cat.monthlyLimitCents !== null
            ? ` (limite ${formatCentsToBrl(cat.monthlyLimitCents)} · ${cat.usagePct}%)`
            : "";
        lines.push(`• **${cat.name}**: ${formatCentsToBrl(cat.spentCents)}${limitPart}`);
      }
    }
    return lines.join("\n\n");
  }

  // Resumo geral do ciclo + alertas + sugestões
  lines.push(
    `Resumo atualizado do planejamento **${digest.planName}** (ciclo ${digest.cycle.cycleStartDate} a ${digest.cycle.cycleEndDate}):`,
  );
  lines.push(
    `• Sobra no ciclo atual: **${formatCentsToBrl(digest.cycle.remainingCents)}** (${formatCentsToBrl(digest.cycle.availablePerDayCents)}/dia nos próximos ${digest.cycle.remainingDays} dia(s)).\n` +
      `• No mês ${digest.currentMonth}: entradas de ${formatCentsToBrl(digest.currentMonthTotals.incomeCents)}, saídas de ${formatCentsToBrl(digest.currentMonthTotals.expenseCents)} (${formatCentsToBrl(digest.currentMonthTotals.mandatoryExpenseCents)} obrigatórias) e guardado de ${formatCentsToBrl(digest.currentMonthTotals.savingsCents)}.`,
  );

  if (digest.budgetAlerts.length > 0) {
    const alertText = digest.budgetAlerts
      .map(
        (a) =>
          `${a.name} (${a.usagePct}% — ${formatCentsToBrl(a.spentCents)} de ${formatCentsToBrl(a.monthlyLimitCents)})`,
      )
      .join("; ");
    lines.push(`• Alertas de limite: ${alertText}.`);
  }

  if (digest.savingsSuggestions.length > 0) {
    const top = digest.savingsSuggestions[0];
    lines.push(
      `• Sugestão prioritária: **${top.title}** (economia estimada de ${formatCentsToBrl(top.monthlySavingsCents)}/mês).`,
    );
  }

  lines.push(
    'Dica: você pode perguntar "onde posso economizar?", "como está minha previsão?", "quais categorias mais pesam?" ou pedir "definir limite de Alimentação para 800".',
  );

  return lines.join("\n\n");
}

function buildSystemPrompt(digest: PlanFinancialDigest): string {
  return [
    "Você é o assistente financeiro do sistema Meu Bolso, falando sempre em português do Brasil (pt-BR), de forma clara, objetiva e respeitosa.",
    "REGRAS OBRIGATÓRIAS:",
    "1. Use EXCLUSIVAMENTE os valores exatos fornecidos no JSON abaixo (já calculados em centavos pelo motor financeiro). Nunca invente ou recalcule números fora dos dados informados.",
    "2. Você analisa apenas o planejamento ativo informado. Nunca misture com outros planejamentos.",
    "3. NUNCA faça recomendações de investimentos (ações, FIIs, criptomoedas, CDBs, Tesouro, fundos ou ativos financeiros). Se o usuário pedir, recuse educadamente e foque apenas em orçamento, gastos e metas.",
    "4. NUNCA diga que alterou dados automaticamente. Qualquer alteração exige confirmação explícita do usuário na interface.",
    "5. Seja conciso (máximo 3 parágrafos curtos ou lista objetiva com valores em R$).",
    "",
    "DADOS PRE-CALCULADOS DO PLANEJAMENTO ATIVO:",
    JSON.stringify(digest),
  ].join("\n");
}

export async function generateAiAssistantReply(params: {
  userMessage: string;
  digest: PlanFinancialDigest;
  proposedAction: ProposedAiAction | null;
  history: { role: "user" | "assistant"; content: string }[];
}): Promise<{ content: string; mode: AiExecutionMode }> {
  // Guardrail determinístico contra recomendações de investimento
  if (containsInvestmentAdviceRequest(params.userMessage)) {
    return {
      content: INVESTMENT_REFUSAL_MESSAGE,
      mode: getConfiguredAiMode(),
    };
  }

  const mode = getConfiguredAiMode();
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
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [
              ...params.history.slice(-6).map((h) => ({
                role: h.role === "assistant" ? "model" : "user",
                parts: [{ text: h.content }],
              })),
              { role: "user", parts: [{ text: params.userMessage }] },
            ],
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 500,
            },
          }),
          signal: AbortSignal.timeout(15000),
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
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.3,
          max_tokens: 500,
          messages: [
            { role: "system", content: systemPrompt },
            ...params.history.slice(-6).map((h) => ({
              role: h.role,
              content: h.content,
            })),
            { role: "user", content: params.userMessage },
          ],
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (response.ok) {
        const json = (await response.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        const text = json.choices?.[0]?.message?.content?.trim();
        if (text) {
          return { content: text, mode: "openai" };
        }
      }
    }
  } catch {
    // Fallback automático para o modo determinístico local se o provedor falhar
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
