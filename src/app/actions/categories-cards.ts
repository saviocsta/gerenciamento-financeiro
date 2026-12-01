"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  categorySchema,
  creditCardSchema,
  mergeCategoriesSchema,
} from "@/lib/validators/etapa3";

function revalidateCategoryCardRoutes() {
  revalidatePath("/inicio");
  revalidatePath("/categorias");
  revalidatePath("/lancamentos");
}

export async function saveCategoryAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const rawCategoryId = String(formData.get("categoryId") ?? "").trim();
  const parsed = categorySchema.safeParse({
    planId: formData.get("planId"),
    categoryId: rawCategoryId || undefined,
    name: formData.get("name"),
    kind: formData.get("kind") ?? "expense",
    color: formData.get("color") ?? "#0F766E",
    icon: formData.get("icon") ?? "tag",
    monthlyLimitCents: formData.get("monthlyLimit") ?? "",
    alertThresholdPct: formData.get("alertThresholdPct") ?? "80",
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors, message: "Revise os dados da categoria." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  if (parsed.data.categoryId) {
    const { error } = await supabase
      .from("categories")
      .update({
        name: parsed.data.name,
        kind: parsed.data.kind,
        color: parsed.data.color,
        icon: parsed.data.icon,
        monthly_limit_cents: parsed.data.monthlyLimitCents,
        alert_threshold_pct: parsed.data.alertThresholdPct,
      })
      .eq("id", parsed.data.categoryId)
      .eq("plan_id", parsed.data.planId)
      .eq("user_id", user.id);

    if (error) {
      return { ok: false, message: "Não foi possível atualizar a categoria." };
    }
    revalidateCategoryCardRoutes();
    return { ok: true, message: `Categoria "${parsed.data.name}" atualizada.` };
  }

  const { count } = await supabase
    .from("categories")
    .select("id", { count: "exact", head: true })
    .eq("plan_id", parsed.data.planId);

  const { error } = await supabase.from("categories").insert({
    user_id: user.id,
    plan_id: parsed.data.planId,
    name: parsed.data.name,
    kind: parsed.data.kind,
    color: parsed.data.color,
    icon: parsed.data.icon,
    monthly_limit_cents: parsed.data.monthlyLimitCents,
    alert_threshold_pct: parsed.data.alertThresholdPct,
    sort_order: count ?? 0,
    is_default: false,
  });

  if (error) {
    return { ok: false, message: "Não foi possível criar a categoria." };
  }

  revalidateCategoryCardRoutes();
  return { ok: true, message: `Categoria "${parsed.data.name}" criada.` };
}

export async function reorderCategoryAction(
  planId: string,
  categoryId: string,
  direction: "up" | "down",
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: categories } = await supabase
    .from("categories")
    .select("id, sort_order")
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (!categories || categories.length < 2) {
    return { ok: false, message: "Nada para reordenar." };
  }

  const index = categories.findIndex((c) => c.id === categoryId);
  const swapIndex = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || swapIndex < 0 || swapIndex >= categories.length) {
    return { ok: true };
  }

  const reordered = [...categories];
  const [moved] = reordered.splice(index, 1);
  reordered.splice(swapIndex, 0, moved!);

  await Promise.all(
    reordered.map((cat, idx) =>
      supabase
        .from("categories")
        .update({ sort_order: idx })
        .eq("id", cat.id)
        .eq("user_id", user.id),
    ),
  );

  revalidateCategoryCardRoutes();
  return { ok: true, message: "Ordem das categorias atualizada." };
}

export async function mergeCategoriesAction(
  planId: string,
  sourceCategoryId: string,
  targetCategoryId: string,
): Promise<ActionResult> {
  const parsed = mergeCategoriesSchema.safeParse({
    planId,
    sourceCategoryId,
    targetCategoryId,
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Categorias inválidas.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: both } = await supabase
    .from("categories")
    .select("id, name")
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .in("id", [sourceCategoryId, targetCategoryId]);

  if (!both || both.length !== 2) {
    return { ok: false, message: "Categorias não encontradas neste planejamento." };
  }

  await Promise.all([
    supabase
      .from("transactions")
      .update({ category_id: targetCategoryId })
      .eq("plan_id", planId)
      .eq("category_id", sourceCategoryId)
      .eq("user_id", user.id),
    supabase
      .from("recurrences")
      .update({ category_id: targetCategoryId })
      .eq("plan_id", planId)
      .eq("category_id", sourceCategoryId)
      .eq("user_id", user.id),
  ]);

  const { error: deleteError } = await supabase
    .from("categories")
    .delete()
    .eq("id", sourceCategoryId)
    .eq("plan_id", planId)
    .eq("user_id", user.id);

  if (deleteError) {
    return { ok: false, message: "Não foi possível concluir a mesclagem." };
  }

  const targetName = both.find((c) => c.id === targetCategoryId)?.name ?? "";
  revalidateCategoryCardRoutes();
  return {
    ok: true,
    message: `Categorias mescladas em "${targetName}" com sucesso.`,
  };
}

export async function deleteCategoryAction(
  planId: string,
  categoryId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("categories")
    .delete()
    .eq("id", categoryId)
    .eq("plan_id", planId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, message: "Não foi possível excluir a categoria." };
  }

  revalidateCategoryCardRoutes();
  return { ok: true, message: "Categoria excluída." };
}

export async function saveCreditCardAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const rawCardId = String(formData.get("cardId") ?? "").trim();
  const parsed = creditCardSchema.safeParse({
    planId: formData.get("planId"),
    cardId: rawCardId || undefined,
    name: formData.get("name"),
    color: formData.get("color") ?? "#1D4ED8",
    limitCents: formData.get("limit") ?? "0",
    personalLimitCents: formData.get("personalLimit") ?? "",
    closingDay: formData.get("closingDay"),
    dueDay: formData.get("dueDay"),
    last4: formData.get("last4") ?? "",
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors, message: "Revise os dados do cartão." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  if (parsed.data.cardId) {
    const { error } = await supabase
      .from("credit_cards")
      .update({
        name: parsed.data.name,
        color: parsed.data.color,
        limit_cents: parsed.data.limitCents,
        personal_limit_cents: parsed.data.personalLimitCents,
        closing_day: parsed.data.closingDay,
        due_day: parsed.data.dueDay,
        last4: parsed.data.last4,
      })
      .eq("id", parsed.data.cardId)
      .eq("plan_id", parsed.data.planId)
      .eq("user_id", user.id);

    if (error) {
      return { ok: false, message: "Não foi possível atualizar o cartão." };
    }
    revalidateCategoryCardRoutes();
    return { ok: true, message: `Cartão "${parsed.data.name}" atualizado.` };
  }

  const { error } = await supabase.from("credit_cards").insert({
    user_id: user.id,
    plan_id: parsed.data.planId,
    name: parsed.data.name,
    color: parsed.data.color,
    limit_cents: parsed.data.limitCents,
    personal_limit_cents: parsed.data.personalLimitCents,
    closing_day: parsed.data.closingDay,
    due_day: parsed.data.dueDay,
    last4: parsed.data.last4,
    is_active: true,
  });

  if (error) {
    return { ok: false, message: "Não foi possível cadastrar o cartão." };
  }

  revalidateCategoryCardRoutes();
  return { ok: true, message: `Cartão "${parsed.data.name}" cadastrado.` };
}

export async function deleteCreditCardAction(
  planId: string,
  cardId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("credit_cards")
    .delete()
    .eq("id", cardId)
    .eq("plan_id", planId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, message: "Não foi possível excluir o cartão." };
  }

  revalidateCategoryCardRoutes();
  return { ok: true, message: "Cartão removido." };
}
