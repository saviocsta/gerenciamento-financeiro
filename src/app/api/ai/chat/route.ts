import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildPlanFinancialDigest,
  containsInvestmentAdviceRequest,
  detectProposedActionFromPrompt,
} from "@/lib/ai/analyzer";
import {
  generateAiAssistantReply,
  getAiMonthlyLimit,
} from "@/lib/ai/provider";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { checkRateLimit, isTrustedSameOrigin } from "@/lib/security/rate-limit";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { getPlanGoalsAndScenarios } from "@/lib/supabase/etapa4-queries";
import { createSupabaseClientFromRequest } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";

const chatBodySchema = z.object({
  planId: z.string().uuid("Planejamento inválido."),
  message: z
    .string()
    .trim()
    .min(2, "Digite uma pergunta ou comando.")
    .max(1000, "Mensagem muito longa (máximo 1000 caracteres)."),
});

export async function POST(request: NextRequest) {
  try {
    if (
      !isTrustedSameOrigin({
        originHeader: request.headers.get("origin"),
        hostHeader: request.headers.get("host"),
      })
    ) {
      return NextResponse.json(
        { error: "Origem da requisição não autorizada." },
        { status: 403 },
      );
    }

    const raw = await request.json().catch(() => null);
    const parsed = chatBodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Dados da mensagem inválidos.",
        },
        { status: 400 },
      );
    }

    const supabase = await createSupabaseClientFromRequest(request);
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Sessão expirada ou não autenticada." },
        { status: 401 },
      );
    }

    const burstLimit = checkRateLimit({
      key: `ai-chat:${user.id}`,
      limit: 15,
      windowMs: 60_000,
    });
    if (!burstLimit.allowed) {
      return NextResponse.json(
        {
          error: `Muitas mensagens seguidas. Aguarde ${burstLimit.retryAfterSeconds}s e tente novamente.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(burstLimit.retryAfterSeconds) },
        },
      );
    }

    const { data: plan } = await supabase
      .from("plans")
      .select("*")
      .eq("id", parsed.data.planId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!plan) {
      return NextResponse.json(
        { error: "Planejamento não encontrado." },
        { status: 404 },
      );
    }

    const todayIso = todayIsoInSaoPaulo();
    const currentMonth = todayIso.slice(0, 7);
    const monthlyLimit = getAiMonthlyLimit();

    // Verifica limite mensal de uso por usuário no servidor
    const { data: usageRow } = await supabase
      .from("ai_usage_logs")
      .select("*")
      .eq("user_id", user.id)
      .eq("month", currentMonth)
      .maybeSingle();

    const currentCount = usageRow?.request_count ?? 0;
    if (currentCount >= monthlyLimit) {
      return NextResponse.json(
        {
          error: `Você atingiu o limite mensal de ${monthlyLimit} interações com o assistente neste mês. O aplicativo continua funcionando normalmente sem IA.`,
        },
        { status: 429 },
      );
    }

    // Garante conversa isolada por planejamento
    let { data: conversation } = await supabase
      .from("ai_conversations")
      .select("*")
      .eq("user_id", user.id)
      .eq("plan_id", plan.id)
      .maybeSingle();

    if (!conversation) {
      const { data: created, error: convErr } = await supabase
        .from("ai_conversations")
        .insert({
          user_id: user.id,
          plan_id: plan.id,
          title: `Assistente · ${plan.name}`,
        })
        .select("*")
        .single();

      if (convErr || !created) {
        return NextResponse.json(
          { error: "Não foi possível iniciar a conversa do planejamento." },
          { status: 500 },
        );
      }
      conversation = created;
    }

    const [financial, goalsData, { data: recentMsgsDesc }] = await Promise.all([
      getPlanFinancialData(user.id, plan.id),
      getPlanGoalsAndScenarios(plan.id),
      supabase
        .from("ai_messages")
        .select("role, content")
        .eq("conversation_id", conversation.id)
        .order("created_at", { ascending: false })
        .limit(12),
    ]);
    const recentMsgs = [...(recentMsgsDesc ?? [])].reverse();

    const digest = buildPlanFinancialDigest({
      plan: {
        ...plan,
        initial_balance_cents: Number(plan.initial_balance_cents),
      },
      todayIso,
      schedules: financial.paySchedules,
      payEvents: financial.payEvents,
      holidays: financial.holidays,
      categories: financial.categories,
      transactions: financial.transactions,
      goals: goalsData.goals,
      accounts: financial.accounts,
      creditCards: financial.creditCards,
      creditCardStatements: financial.creditCardStatements,
    });

    const isInvestmentQuery = containsInvestmentAdviceRequest(
      parsed.data.message,
    );
    const proposedAction = isInvestmentQuery
      ? null
      : detectProposedActionFromPrompt(
          parsed.data.message,
          financial.categories,
        );

    const { data: userMsg, error: userMsgErr } = await supabase
      .from("ai_messages")
      .insert({
        user_id: user.id,
        plan_id: plan.id,
        conversation_id: conversation.id,
        role: "user",
        content: parsed.data.message,
      })
      .select("*")
      .single();

    if (userMsgErr || !userMsg) {
      return NextResponse.json(
        { error: "Não foi possível salvar sua mensagem." },
        { status: 500 },
      );
    }

    const reply = await generateAiAssistantReply({
      userMessage: parsed.data.message,
      digest,
      proposedAction,
      oidcToken:
        request.headers.get("x-vercel-oidc-token") ??
        process.env.VERCEL_OIDC_TOKEN ??
        null,
      history: (recentMsgs ?? []).map((m) => ({
        role: m.role,
        content: m.content,
      })),
    });

    const { data: assistantMsg, error: asstErr } = await supabase
      .from("ai_messages")
      .insert({
        user_id: user.id,
        plan_id: plan.id,
        conversation_id: conversation.id,
        role: "assistant",
        content: reply.content,
        proposed_action: proposedAction ? (proposedAction as unknown as Json) : null,
        action_status: proposedAction ? "pending" : null,
      })
      .select("*")
      .single();

    if (asstErr || !assistantMsg) {
      return NextResponse.json(
        { error: "Não foi possível gravar a resposta do assistente." },
        { status: 500 },
      );
    }

    // Atualiza contador mensal de uso
    if (usageRow) {
      await supabase
        .from("ai_usage_logs")
        .update({
          request_count: currentCount + 1,
          plan_id: plan.id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", usageRow.id)
        .eq("user_id", user.id);
    } else {
      await supabase.from("ai_usage_logs").insert({
        user_id: user.id,
        plan_id: plan.id,
        month: currentMonth,
        request_count: 1,
      });
    }

    return NextResponse.json(
      {
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        mode: reply.mode,
        usage: {
          used: currentCount + 1,
          limit: monthlyLimit,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erro interno no assistente de IA.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
