"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ProposedAiAction } from "@/lib/ai/analyzer";
import { extractPatternFromDescription } from "@/lib/ai/categorizer";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function revalidateAiRoutes() {
  revalidatePath("/ia");
  revalidatePath("/inicio");
  revalidatePath("/categorias");
  revalidatePath("/planejar");
  revalidatePath("/lancamentos");
}

export async function confirmAiProposedAction(
  planId: string,
  messageId: string,
): Promise<{ ok: boolean; message: string }> {
  if (
    !z.string().uuid().safeParse(planId).success ||
    !z.string().uuid().safeParse(messageId).success
  ) {
    return { ok: false, message: "Solicitação inválida." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: msg } = await supabase
    .from("ai_messages")
    .select("*")
    .eq("id", messageId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!msg || !msg.proposed_action) {
    return { ok: false, message: "Ação proposta não encontrada." };
  }

  if (msg.action_status !== "pending") {
    return { ok: false, message: "Esta proposta já foi processada." };
  }

  const action = msg.proposed_action as unknown as ProposedAiAction;

  if (action.kind === "set_category_limit") {
    const { error } = await supabase
      .from("categories")
      .update({ monthly_limit_cents: action.monthlyLimitCents })
      .eq("id", action.categoryId)
      .eq("plan_id", planId)
      .eq("user_id", user.id);

    if (error) {
      return { ok: false, message: "Não foi possível atualizar o limite da categoria." };
    }
  } else if (action.kind === "create_goal") {
    const { error } = await supabase.from("goals").insert({
      user_id: user.id,
      plan_id: planId,
      name: action.name,
      target_cents: action.targetCents,
      current_cents: 0,
      monthly_contribution_cents: action.monthlyContributionCents,
      color: "#0F766E",
      status: "active",
      notes: "Criada via confirmação no Assistente IA",
    });

    if (error) {
      return { ok: false, message: "Não foi possível criar a meta financeira." };
    }
  } else {
    return { ok: false, message: "Tipo de ação não suportado." };
  }

  await supabase
    .from("ai_messages")
    .update({ action_status: "confirmed" })
    .eq("id", messageId)
    .eq("user_id", user.id);

  revalidateAiRoutes();
  return {
    ok: true,
    message: `Alteração confirmada e aplicada: ${action.label}.`,
  };
}

export async function rejectAiProposedAction(
  planId: string,
  messageId: string,
): Promise<{ ok: boolean; message: string }> {
  if (
    !z.string().uuid().safeParse(planId).success ||
    !z.string().uuid().safeParse(messageId).success
  ) {
    return { ok: false, message: "Solicitação inválida." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("ai_messages")
    .update({ action_status: "rejected" })
    .eq("id", messageId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .eq("action_status", "pending");

  if (error) {
    return { ok: false, message: "Não foi possível recusar a ação." };
  }

  revalidateAiRoutes();
  return { ok: true, message: "Proposta recusada. Nenhum dado foi alterado." };
}

export async function learnCategorizationRuleAction(
  planId: string,
  description: string,
  categoryId: string,
): Promise<{ ok: boolean; message: string }> {
  if (
    !z.string().uuid().safeParse(planId).success ||
    !z.string().uuid().safeParse(categoryId).success
  ) {
    return { ok: false, message: "Dados inválidos para regra de categorização." };
  }

  const pattern = extractPatternFromDescription(description);
  if (pattern.length < 2) {
    return {
      ok: false,
      message: "Informe uma descrição com ao menos 2 letras para ensinar a regra.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: existing } = await supabase
    .from("ai_categorization_rules")
    .select("*")
    .eq("plan_id", planId)
    .eq("pattern", pattern)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("ai_categorization_rules")
      .update({
        category_id: categoryId,
        hits: existing.hits + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .eq("user_id", user.id);

    if (error) {
      return { ok: false, message: "Erro ao atualizar regra de categorização." };
    }
  } else {
    const { error } = await supabase.from("ai_categorization_rules").insert({
      user_id: user.id,
      plan_id: planId,
      pattern,
      category_id: categoryId,
      hits: 1,
    });

    if (error) {
      return { ok: false, message: "Erro ao salvar regra de categorização." };
    }
  }

  revalidateAiRoutes();
  return {
    ok: true,
    message: `Regra aprendida para "${pattern}". Futuras importações e sugestões usarão esta categoria.`,
  };
}

export async function deleteCategorizationRuleAction(
  planId: string,
  ruleId: string,
): Promise<{ ok: boolean; message: string }> {
  if (
    !z.string().uuid().safeParse(planId).success ||
    !z.string().uuid().safeParse(ruleId).success
  ) {
    return { ok: false, message: "Regra inválida." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("ai_categorization_rules")
    .delete()
    .eq("id", ruleId)
    .eq("plan_id", planId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, message: "Não foi possível remover a regra." };
  }

  revalidateAiRoutes();
  return { ok: true, message: "Regra removida com sucesso." };
}

export async function clearAiConversationAction(
  planId: string,
): Promise<{ ok: boolean; message: string }> {
  if (!z.string().uuid().safeParse(planId).success) {
    return { ok: false, message: "Planejamento inválido." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("ai_messages")
    .delete()
    .eq("plan_id", planId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, message: "Não foi possível limpar o histórico." };
  }

  revalidateAiRoutes();
  return { ok: true, message: "Histórico da conversa limpo." };
}
