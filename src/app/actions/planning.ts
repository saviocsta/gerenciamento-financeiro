"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/actions/auth";
import {
  daysInMonth,
  formatPartsToIso,
  parseIsoParts,
} from "@/lib/finance/business-days";
import {
  computeStatementMonth,
  INCLUDED_IN_STATEMENT_TAG,
  isCardSubscriptionTx,
  isIncludedInManualStatementTx,
  isManualCardStatementTx,
  isPixCreditTx,
  MANUAL_STATEMENT_TAG,
  PIX_CREDIT_TAG,
  stripCardMetaTags,
  SUBSCRIPTION_TAG,
} from "@/lib/finance/credit-cards";
import { buildInstallmentSchedule } from "@/lib/finance/installments";
import { parseBrlToCents } from "@/lib/finance/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Json, TransactionRow } from "@/lib/supabase/types";
import {
  goalSchema,
  installmentTransactionSchema,
  seriesScopeSchema,
  seriesUpdateSchema,
} from "@/lib/validators/etapa4";

function revalidatePlanningRoutes() {
  revalidatePath("/inicio");
  revalidatePath("/lancamentos");
  revalidatePath("/planejar");
  revalidatePath("/categorias");
  revalidatePath("/pagamentos");
}

function toJsonSnapshot(row: TransactionRow): Json {
  return {
    id: row.id,
    plan_id: row.plan_id,
    category_id: row.category_id,
    credit_card_id: row.credit_card_id,
    recurrence_id: row.recurrence_id,
    statement_month: row.statement_month,
    type: row.type,
    description: row.description,
    amount_cents: Number(row.amount_cents),
    date: row.date,
    status: row.status,
    is_mandatory: row.is_mandatory,
    notes: row.notes,
    deleted_at: row.deleted_at,
  };
}

export async function createInstallmentsAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = installmentTransactionSchema.safeParse({
    planId: formData.get("planId"),
    type: formData.get("type") ?? "expense",
    description: formData.get("description"),
    amountCents: formData.get("amount"),
    amountMode: formData.get("amountMode") ?? "total",
    installmentsCount: formData.get("installmentsCount"),
    startDate: formData.get("startDate"),
    firstInstallmentPaid: formData.get("firstInstallmentPaid") === "on",
    isMandatory: formData.get("isMandatory") === "on",
    categoryId: formData.get("categoryId") ?? "",
    creditCardId: formData.get("creditCardId") ?? "",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revise os dados do parcelamento.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  let closingDay: number | null = null;
  let dueDay: number | null = null;
  if (parsed.data.creditCardId && parsed.data.type === "expense") {
    const { data: card } = await supabase
      .from("credit_cards")
      .select("closing_day, due_day")
      .eq("id", parsed.data.creditCardId)
      .eq("plan_id", parsed.data.planId)
      .maybeSingle();
    closingDay = card?.closing_day ?? null;
    dueDay = card?.due_day ?? null;
  }

  const schedule = buildInstallmentSchedule({
    amountCents: parsed.data.amountCents,
    installmentsCount: parsed.data.installmentsCount,
    startDateIso: parsed.data.startDate,
    amountMode: parsed.data.amountMode,
    creditCardClosingDay: closingDay,
    creditCardDueDay: dueDay,
  });

  const { data: recurrence, error: recError } = await supabase
    .from("recurrences")
    .insert({
      user_id: user.id,
      plan_id: parsed.data.planId,
      kind: "installment",
      frequency: "monthly",
      description: parsed.data.description,
      type: parsed.data.type,
      amount_cents: parsed.data.amountCents,
      total_installments: parsed.data.installmentsCount,
      start_date: parsed.data.startDate,
      end_date: schedule[schedule.length - 1]?.date ?? null,
      category_id: parsed.data.categoryId,
      credit_card_id:
        parsed.data.type === "expense" ? parsed.data.creditCardId : null,
      is_mandatory: parsed.data.isMandatory,
      notes: parsed.data.notes,
    })
    .select("id")
    .single();

  if (recError || !recurrence) {
    return { ok: false, message: "Não foi possível criar o parcelamento." };
  }

  const rows = schedule.map((occ) => ({
    user_id: user.id,
    plan_id: parsed.data.planId,
    category_id: parsed.data.categoryId,
    credit_card_id:
      parsed.data.type === "expense" ? parsed.data.creditCardId : null,
    recurrence_id: recurrence.id,
    installment_number: occ.installmentNumber,
    installment_total: occ.installmentTotal,
    statement_month: occ.statementMonth,
    type: parsed.data.type,
    description: parsed.data.description,
    amount_cents: occ.amountCents,
    date: occ.date,
    status:
      occ.installmentNumber === 1 && parsed.data.firstInstallmentPaid
        ? ("paid" as const)
        : ("pending" as const),
    is_mandatory: parsed.data.isMandatory,
    notes: parsed.data.notes,
  }));

  // Insere em lotes de 100 para suportar até 420 parcelas com estabilidade
  const insertedIds: TransactionRow[] = [];
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { data: chunkInserted, error } = await supabase
      .from("transactions")
      .insert(chunk)
      .select("*");
    if (error || !chunkInserted) {
      return {
        ok: false,
        message: "Erro ao gravar as parcelas no banco de dados.",
      };
    }
    insertedIds.push(...chunkInserted);
  }

  const batchId = crypto.randomUUID();
  await supabase
    .from("audit_history")
    .delete()
    .eq("plan_id", parsed.data.planId)
    .eq("user_id", user.id)
    .not("undone_at", "is", null);

  for (let i = 0; i < insertedIds.length; i += 100) {
    const chunk = insertedIds.slice(i, i + 100);
    await supabase.from("audit_history").insert(
      chunk.map((row) => ({
        user_id: user.id,
        plan_id: parsed.data.planId,
        batch_id: batchId,
        action_type: "create" as const,
        entity_type: "transaction" as const,
        entity_id: row.id,
        before_state: null,
        after_state: toJsonSnapshot(row),
      })),
    );
  }

  revalidatePlanningRoutes();
  return {
    ok: true,
    message: `Parcelamento "${parsed.data.description}" criado em ${parsed.data.installmentsCount}x.`,
  };
}

export async function updateSeriesTransactionsAction(input: {
  planId: string;
  transactionId: string;
  scope: "single" | "this_and_following" | "all";
  description: string;
  amount: string;
  status: "paid" | "pending";
  isMandatory: boolean;
  categoryId: string | null;
  notes: string;
  billingDay?: number | null;
  isSubscription?: boolean;
}): Promise<ActionResult> {
  const parsed = seriesUpdateSchema.safeParse({
    planId: input.planId,
    transactionId: input.transactionId,
    scope: input.scope,
    description: input.description,
    amountCents: input.amount,
    status: input.status,
    isMandatory: input.isMandatory,
    categoryId: input.categoryId ?? "",
    notes: input.notes,
    billingDay: input.billingDay ?? null,
    isSubscription: input.isSubscription,
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Dados inválidos para edição.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: anchor } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", parsed.data.transactionId)
    .eq("plan_id", parsed.data.planId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!anchor) return { ok: false, message: "Lançamento não encontrado." };

  let targetRows: TransactionRow[] = [anchor];
  if (anchor.recurrence_id && parsed.data.scope !== "single") {
    let query = supabase
      .from("transactions")
      .select("*")
      .eq("plan_id", parsed.data.planId)
      .eq("user_id", user.id)
      .eq("recurrence_id", anchor.recurrence_id)
      .is("deleted_at", null);

    if (parsed.data.scope === "this_and_following") {
      query = query.gte("date", anchor.date);
    }

    const { data: seriesRows } = await query;
    if (seriesRows && seriesRows.length > 0) {
      targetRows = seriesRows;
    }
  }

  const anchorIsSub =
    parsed.data.isSubscription ?? isCardSubscriptionTx({ notes: anchor.notes });

  // Se for assinatura e nenhuma categoria foi informada, garante a categoria "Assinaturas"
  let effectiveCategoryId = parsed.data.categoryId;
  if (anchorIsSub && !effectiveCategoryId) {
    const { data: planCategories } = await supabase
      .from("categories")
      .select("id, name")
      .eq("plan_id", parsed.data.planId)
      .eq("user_id", user.id);

    const existingSubCat = (planCategories ?? []).find((c) =>
      /assinatura/i.test(c.name),
    );
    if (existingSubCat) {
      effectiveCategoryId = existingSubCat.id;
    } else {
      const { data: createdSubCat } = await supabase
        .from("categories")
        .insert({
          user_id: user.id,
          plan_id: parsed.data.planId,
          name: "Assinaturas",
          kind: "expense",
          color: "#3FB6A0",
          icon: "repeat",
          alert_threshold_pct: 80,
        })
        .select("id")
        .single();
      effectiveCategoryId = createdSubCat?.id ?? null;
    }
  }

  // Busca regras do cartão se a série estiver vinculada a cartão (para recalcular statement_month ao mudar dia)
  let cardRule: { closing_day: number; due_day: number } | null = null;
  if (anchor.credit_card_id) {
    const { data: card } = await supabase
      .from("credit_cards")
      .select("closing_day, due_day")
      .eq("id", anchor.credit_card_id)
      .eq("plan_id", parsed.data.planId)
      .maybeSingle();
    if (card) cardRule = card;
  }

  const cleanUserNotes = stripCardMetaTags(parsed.data.notes);
  const updatedRows: TransactionRow[] = [];

  for (const row of targetRows) {
    const tags: string[] = [];
    if (isManualCardStatementTx({ notes: row.notes })) {
      tags.push(MANUAL_STATEMENT_TAG);
    }
    if (isPixCreditTx({ notes: row.notes })) {
      tags.push(PIX_CREDIT_TAG);
    }
    if (anchorIsSub) {
      tags.push(SUBSCRIPTION_TAG);
    }
    if (isIncludedInManualStatementTx({ notes: row.notes })) {
      tags.push(INCLUDED_IN_STATEMENT_TAG);
    }
    const finalNotes = [...tags, cleanUserNotes]
      .filter(Boolean)
      .join(" ")
      .trim()
      .slice(0, 500);

    let nextDate = row.date;
    let nextStatementMonth = row.statement_month;

    if (parsed.data.billingDay && !isManualCardStatementTx({ notes: row.notes })) {
      const { year, month } = parseIsoParts(row.date);
      const clampedDay = Math.min(
        parsed.data.billingDay,
        daysInMonth(year, month),
      );
      nextDate = formatPartsToIso(year, month, clampedDay);
      if (row.credit_card_id && cardRule) {
        nextStatementMonth = computeStatementMonth(
          nextDate,
          cardRule.closing_day,
          cardRule.due_day,
        );
      }
    }

    const { data: updatedRow, error } = await supabase
      .from("transactions")
      .update({
        description: parsed.data.description,
        amount_cents: parsed.data.amountCents,
        date: nextDate,
        statement_month: nextStatementMonth,
        status: parsed.data.scope === "single" ? parsed.data.status : undefined,
        is_mandatory: parsed.data.isMandatory,
        category_id: effectiveCategoryId,
        notes: finalNotes,
      })
      .eq("id", row.id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !updatedRow) {
      return { ok: false, message: "Não foi possível atualizar a série." };
    }
    updatedRows.push(updatedRow);
  }

  const batchId = crypto.randomUUID();
  const afterMap = new Map(updatedRows.map((r) => [r.id, r]));
  await supabase.from("audit_history").insert(
    targetRows.map((before) => ({
      user_id: user.id,
      plan_id: parsed.data.planId,
      batch_id: batchId,
      action_type: "bulk_update" as const,
      entity_type: "transaction" as const,
      entity_id: before.id,
      before_state: toJsonSnapshot(before),
      after_state: afterMap.has(before.id)
        ? toJsonSnapshot(afterMap.get(before.id)!)
        : null,
    })),
  );

  revalidatePlanningRoutes();
  return {
    ok: true,
    message:
      updatedRows.length === 1
        ? "Lançamento atualizado."
        : `${updatedRows.length} lançamentos da série atualizados.`,
  };
}

export async function softDeleteSeriesTransactionsAction(
  planId: string,
  transactionId: string,
  scope: "single" | "this_and_following" | "all",
): Promise<ActionResult> {
  const validScope = seriesScopeSchema.safeParse(scope);
  if (!validScope.success) return { ok: false, message: "Escopo inválido." };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: anchor } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", transactionId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!anchor) return { ok: false, message: "Lançamento não encontrado." };

  let targetRows: TransactionRow[] = [anchor];
  if (anchor.recurrence_id && scope !== "single") {
    let query = supabase
      .from("transactions")
      .select("*")
      .eq("plan_id", planId)
      .eq("user_id", user.id)
      .eq("recurrence_id", anchor.recurrence_id)
      .is("deleted_at", null);

    if (scope === "this_and_following") {
      query = query.gte("date", anchor.date);
    }
    const { data: seriesRows } = await query;
    if (seriesRows && seriesRows.length > 0) targetRows = seriesRows;
  }

  const ids = targetRows.map((r) => r.id);
  const deletedAt = new Date().toISOString();
  const { data: updatedRows, error } = await supabase
    .from("transactions")
    .update({ deleted_at: deletedAt })
    .in("id", ids)
    .eq("user_id", user.id)
    .select("*");

  if (error || !updatedRows) {
    return { ok: false, message: "Erro ao mover série para a lixeira." };
  }

  const batchId = crypto.randomUUID();
  const afterMap = new Map(updatedRows.map((r) => [r.id, r]));
  await supabase.from("audit_history").insert(
    targetRows.map((before) => ({
      user_id: user.id,
      plan_id: planId,
      batch_id: batchId,
      action_type: "bulk_delete" as const,
      entity_type: "transaction" as const,
      entity_id: before.id,
      before_state: toJsonSnapshot(before),
      after_state: afterMap.has(before.id)
        ? toJsonSnapshot(afterMap.get(before.id)!)
        : null,
    })),
  );

  revalidatePlanningRoutes();
  return {
    ok: true,
    message:
      updatedRows.length === 1
        ? "Lançamento enviado para a lixeira."
        : `${updatedRows.length} lançamentos enviados para a lixeira.`,
  };
}

export async function quickInlineUpdateTransactionAction(input: {
  planId: string;
  transactionId: string;
  description: string;
  date: string;
  amount: string;
  categoryId: string | null;
  status: "paid" | "pending";
  isMandatory: boolean;
}): Promise<ActionResult> {
  if (!input.description.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false, message: "Descrição ou data inválida." };
  }

  let amountCents: number;
  try {
    amountCents = parseBrlToCents(input.amount);
    if (amountCents <= 0) {
      return { ok: false, message: "O valor deve ser maior que zero." };
    }
  } catch {
    return { ok: false, message: "Valor inválido." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("transactions")
    .update({
      description: input.description.trim(),
      date: input.date,
      amount_cents: amountCents,
      category_id: input.categoryId || null,
      status: input.status,
      is_mandatory: input.isMandatory,
    })
    .eq("id", input.transactionId)
    .eq("plan_id", input.planId)
    .eq("user_id", user.id);

  if (error) return { ok: false, message: "Erro ao salvar linha." };
  revalidatePlanningRoutes();
  return { ok: true, message: "Linha atualizada." };
}

export async function saveGoalAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const rawGoalId = String(formData.get("goalId") ?? "").trim();
  const parsed = goalSchema.safeParse({
    planId: formData.get("planId"),
    goalId: rawGoalId || undefined,
    name: formData.get("name"),
    targetCents: formData.get("targetAmount"),
    currentCents: formData.get("currentAmount") ?? "0",
    monthlyContributionCents: formData.get("monthlyContribution") ?? "0",
    targetDate: formData.get("targetDate") ?? "",
    color: formData.get("color") ?? "#0F766E",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados da meta.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const status =
    parsed.data.currentCents >= parsed.data.targetCents ? "completed" : "active";

  if (parsed.data.goalId) {
    const { error } = await supabase
      .from("goals")
      .update({
        name: parsed.data.name,
        target_cents: parsed.data.targetCents,
        current_cents: parsed.data.currentCents,
        monthly_contribution_cents: parsed.data.monthlyContributionCents,
        target_date: parsed.data.targetDate,
        color: parsed.data.color,
        status,
        notes: parsed.data.notes,
      })
      .eq("id", parsed.data.goalId)
      .eq("plan_id", parsed.data.planId)
      .eq("user_id", user.id);

    if (error) return { ok: false, message: "Erro ao atualizar meta." };
    revalidatePlanningRoutes();
    return { ok: true, message: `Meta "${parsed.data.name}" atualizada.` };
  }

  const { error } = await supabase.from("goals").insert({
    user_id: user.id,
    plan_id: parsed.data.planId,
    name: parsed.data.name,
    target_cents: parsed.data.targetCents,
    current_cents: parsed.data.currentCents,
    monthly_contribution_cents: parsed.data.monthlyContributionCents,
    target_date: parsed.data.targetDate,
    color: parsed.data.color,
    status,
    notes: parsed.data.notes,
  });

  if (error) return { ok: false, message: "Erro ao criar meta." };
  revalidatePlanningRoutes();
  return { ok: true, message: `Meta "${parsed.data.name}" criada.` };
}

export async function addGoalContributionAction(
  planId: string,
  goalId: string,
  amountStr: string,
): Promise<ActionResult> {
  let deltaCents: number;
  try {
    deltaCents = parseBrlToCents(amountStr);
    if (deltaCents <= 0) {
      return { ok: false, message: "Informe um aporte maior que zero." };
    }
  } catch {
    return { ok: false, message: "Valor de aporte inválido." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: goal } = await supabase
    .from("goals")
    .select("current_cents, target_cents")
    .eq("id", goalId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!goal) return { ok: false, message: "Meta não encontrada." };

  const nextCurrent = Number(goal.current_cents) + deltaCents;
  const nextStatus =
    nextCurrent >= Number(goal.target_cents) ? "completed" : "active";

  const { error } = await supabase
    .from("goals")
    .update({ current_cents: nextCurrent, status: nextStatus })
    .eq("id", goalId)
    .eq("user_id", user.id);

  if (error) return { ok: false, message: "Erro ao registrar aporte." };
  revalidatePlanningRoutes();
  return { ok: true, message: "Aporte registrado na meta!" };
}

export async function deleteGoalAction(
  planId: string,
  goalId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("goals")
    .delete()
    .eq("id", goalId)
    .eq("plan_id", planId)
    .eq("user_id", user.id);

  if (error) return { ok: false, message: "Erro ao excluir meta." };
  revalidatePlanningRoutes();
  return { ok: true, message: "Meta excluída." };
}
