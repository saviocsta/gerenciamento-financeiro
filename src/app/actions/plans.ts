"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/actions/auth";
import { buildDuplicatePlanName } from "@/lib/finance/plans";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  createPlanSchema,
  deletePlanSchema,
  planIdSchema,
  updatePlanSchema,
} from "@/lib/validators/plans";

export interface PlanActionResult extends ActionResult {
  planId?: string;
}

function revalidatePlanRoutes() {
  revalidatePath("/inicio");
  revalidatePath("/planejamentos");
  revalidatePath("/planejamentos/comparar");
  revalidatePath("/conta");
}

export async function createPlanAction(
  _prevState: PlanActionResult | null,
  formData: FormData,
): Promise<PlanActionResult> {
  const parsed = createPlanSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") ?? "",
    color: formData.get("color") ?? "#0F766E",
    icon: formData.get("icon") ?? "wallet",
    initialBalanceCents: formData.get("initialBalance") ?? "0",
    initialBalanceDate: formData.get("initialBalanceDate"),
    activateImmediately: formData.get("activateImmediately") !== "off",
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return {
      ok: false,
      fieldErrors,
      message: "Revise os dados do planejamento.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, message: "Sessão expirada. Entre novamente." };
    }

    const { count } = await supabase
      .from("plans")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);

    const { data: created, error: insertError } = await supabase
      .from("plans")
      .insert({
        user_id: user.id,
        name: parsed.data.name,
        description: parsed.data.description,
        color: parsed.data.color,
        icon: parsed.data.icon,
        initial_balance_cents: parsed.data.initialBalanceCents,
        initial_balance_date: parsed.data.initialBalanceDate,
        sort_order: count ?? 0,
      })
      .select("id")
      .single();

    if (insertError || !created) {
      return {
        ok: false,
        message: "Não foi possível criar o planejamento agora.",
      };
    }

    if (parsed.data.activateImmediately) {
      await supabase
        .from("profiles")
        .update({ active_plan_id: created.id })
        .eq("id", user.id);
    }

    revalidatePlanRoutes();
    return {
      ok: true,
      planId: created.id,
      message: `Planejamento "${parsed.data.name}" criado com sucesso.`,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Erro inesperado ao criar planejamento.",
    };
  }
}

export async function updatePlanAction(
  _prevState: PlanActionResult | null,
  formData: FormData,
): Promise<PlanActionResult> {
  const parsed = updatePlanSchema.safeParse({
    planId: formData.get("planId"),
    name: formData.get("name"),
    description: formData.get("description") ?? "",
    color: formData.get("color") ?? "#0F766E",
    icon: formData.get("icon") ?? "wallet",
    initialBalanceCents: formData.get("initialBalance") ?? "0",
    initialBalanceDate: formData.get("initialBalanceDate"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return {
      ok: false,
      fieldErrors,
      message: "Revise os dados informados.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, message: "Sessão expirada. Entre novamente." };
    }

    const { data: updated, error: updateError } = await supabase
      .from("plans")
      .update({
        name: parsed.data.name,
        description: parsed.data.description,
        color: parsed.data.color,
        icon: parsed.data.icon,
        initial_balance_cents: parsed.data.initialBalanceCents,
        initial_balance_date: parsed.data.initialBalanceDate,
      })
      .eq("id", parsed.data.planId)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();

    if (updateError || !updated) {
      return {
        ok: false,
        message: "Não foi possível atualizar o planejamento.",
      };
    }

    revalidatePlanRoutes();
    return {
      ok: true,
      planId: updated.id,
      message: `Planejamento "${parsed.data.name}" atualizado.`,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Erro inesperado ao atualizar planejamento.",
    };
  }
}

export async function setActivePlanAction(planId: string): Promise<PlanActionResult> {
  const parsed = planIdSchema.safeParse({ planId });
  if (!parsed.success) {
    return { ok: false, message: "Planejamento inválido." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, message: "Sessão expirada. Entre novamente." };
    }

    const { data: targetPlan, error: lookupError } = await supabase
      .from("plans")
      .select("id, name, is_archived")
      .eq("id", parsed.data.planId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (lookupError || !targetPlan) {
      return { ok: false, message: "Planejamento não encontrado." };
    }

    if (targetPlan.is_archived) {
      return {
        ok: false,
        message: "Restaure o planejamento arquivado antes de ativá-lo.",
      };
    }

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ active_plan_id: targetPlan.id })
      .eq("id", user.id);

    if (updateError) {
      return { ok: false, message: "Não foi possível trocar de planejamento." };
    }

    revalidatePlanRoutes();
    return {
      ok: true,
      planId: targetPlan.id,
      message: `Planejamento ativo alterado para "${targetPlan.name}".`,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Erro inesperado ao trocar planejamento.",
    };
  }
}

export async function duplicatePlanAction(planId: string): Promise<PlanActionResult> {
  const parsed = planIdSchema.safeParse({ planId });
  if (!parsed.success) {
    return { ok: false, message: "Planejamento inválido para duplicação." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, message: "Sessão expirada. Entre novamente." };
    }

    const [{ data: sourcePlan }, { data: allPlans }] = await Promise.all([
      supabase
        .from("plans")
        .select("*")
        .eq("id", parsed.data.planId)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("plans").select("name").eq("user_id", user.id),
    ]);

    if (!sourcePlan) {
      return { ok: false, message: "Planejamento original não encontrado." };
    }

    const existingNames = (allPlans ?? []).map((item) => item.name);
    const duplicateName = buildDuplicatePlanName(sourcePlan.name, existingNames);

    const { data: created, error: insertError } = await supabase
      .from("plans")
      .insert({
        user_id: user.id,
        name: duplicateName,
        description: sourcePlan.description,
        color: sourcePlan.color,
        icon: sourcePlan.icon,
        initial_balance_cents: Number(sourcePlan.initial_balance_cents),
        initial_balance_date: sourcePlan.initial_balance_date,
        is_archived: false,
        archived_at: null,
        sort_order: (allPlans ?? []).length,
      })
      .select("id")
      .single();

    if (insertError || !created) {
      return {
        ok: false,
        message: "Não foi possível duplicar o planejamento.",
      };
    }

    revalidatePlanRoutes();
    return {
      ok: true,
      planId: created.id,
      message: `Cópia independente "${duplicateName}" criada com sucesso.`,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Erro inesperado ao duplicar planejamento.",
    };
  }
}

export async function toggleArchivePlanAction(
  planId: string,
  archive: boolean,
): Promise<PlanActionResult> {
  const parsed = planIdSchema.safeParse({ planId });
  if (!parsed.success) {
    return { ok: false, message: "Planejamento inválido." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, message: "Sessão expirada. Entre novamente." };
    }

    const { data: updated, error: updateError } = await supabase
      .from("plans")
      .update({
        is_archived: archive,
        archived_at: archive ? new Date().toISOString() : null,
      })
      .eq("id", parsed.data.planId)
      .eq("user_id", user.id)
      .select("id, name")
      .maybeSingle();

    if (updateError || !updated) {
      return {
        ok: false,
        message: "Não foi possível atualizar o arquivamento do planejamento.",
      };
    }

    if (archive) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("active_plan_id")
        .eq("id", user.id)
        .maybeSingle();

      if (profile?.active_plan_id === updated.id) {
        const { data: nextActive } = await supabase
          .from("plans")
          .select("id")
          .eq("user_id", user.id)
          .eq("is_archived", false)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();

        await supabase
          .from("profiles")
          .update({ active_plan_id: nextActive?.id ?? null })
          .eq("id", user.id);
      }
    }

    revalidatePlanRoutes();
    return {
      ok: true,
      planId: updated.id,
      message: archive
        ? `Planejamento "${updated.name}" arquivado.`
        : `Planejamento "${updated.name}" restaurado.`,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Erro inesperado ao arquivar/restaurar planejamento.",
    };
  }
}

export async function deletePlanAction(
  planId: string,
  confirmationName: string,
): Promise<PlanActionResult> {
  const parsed = deletePlanSchema.safeParse({ planId, confirmationName });
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Confirme o nome do planejamento para excluir.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, message: "Sessão expirada. Entre novamente." };
    }

    const { data: targetPlan } = await supabase
      .from("plans")
      .select("id, name")
      .eq("id", parsed.data.planId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!targetPlan) {
      return { ok: false, message: "Planejamento não encontrado." };
    }

    if (targetPlan.name.trim() !== parsed.data.confirmationName.trim()) {
      return {
        ok: false,
        message: `Digite exatamente "${targetPlan.name}" para confirmar a exclusão.`,
      };
    }

    const { error: deleteError } = await supabase
      .from("plans")
      .delete()
      .eq("id", targetPlan.id)
      .eq("user_id", user.id);

    if (deleteError) {
      return {
        ok: false,
        message: "Não foi possível excluir o planejamento.",
      };
    }

    // Se o planejamento excluído era o ativo, FK ON DELETE SET NULL já limpou;
    // promove automaticamente o próximo ativo se existir.
    const { data: profile } = await supabase
      .from("profiles")
      .select("active_plan_id")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile?.active_plan_id) {
      const { data: nextActive } = await supabase
        .from("plans")
        .select("id")
        .eq("user_id", user.id)
        .eq("is_archived", false)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (nextActive) {
        await supabase
          .from("profiles")
          .update({ active_plan_id: nextActive.id })
          .eq("id", user.id);
      }
    }

    revalidatePlanRoutes();
    return {
      ok: true,
      message: `Planejamento "${targetPlan.name}" excluído permanentemente.`,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Erro inesperado ao excluir planejamento.",
    };
  }
}
