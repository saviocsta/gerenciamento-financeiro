"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/actions/auth";
import {
  addDaysIso,
  daysInMonth,
  formatPartsToIso,
  parseIsoParts,
} from "@/lib/finance/business-days";
import { isCreditCardPaymentMethod } from "@/lib/finance/accounts";
import {
  computeStatementMonth,
  INCLUDED_IN_STATEMENT_TAG,
  isManualCardStatementTx,
  MANUAL_STATEMENT_TAG,
  PIX_CREDIT_TAG,
  stripCardMetaTags,
  SUBSCRIPTION_TAG,
} from "@/lib/finance/credit-cards";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Json, TransactionRow } from "@/lib/supabase/types";
import {
  bulkTransactionUpdateSchema,
  transactionSchema,
} from "@/lib/validators/etapa3";

function revalidateTransactionRoutes() {
  revalidatePath("/inicio");
  revalidatePath("/lancamentos");
  revalidatePath("/categorias");
  revalidatePath("/pagamentos");
}

function advanceRecurrenceDate(
  startIso: string,
  frequency: "monthly" | "biweekly" | "weekly" | "yearly",
  index: number,
): string {
  if (index === 0) return startIso;
  if (frequency === "weekly") return addDaysIso(startIso, index * 7);
  if (frequency === "biweekly") return addDaysIso(startIso, index * 14);

  const { year, month, day } = parseIsoParts(startIso);
  const monthsToAdd = frequency === "yearly" ? index * 12 : index;
  const totalMonths = year * 12 + (month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return formatPartsToIso(targetYear, targetMonth, targetDay);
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

export async function saveTransactionAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const rawTxId = String(formData.get("transactionId") ?? "").trim();
  const parsed = transactionSchema.safeParse({
    planId: formData.get("planId"),
    transactionId: rawTxId || undefined,
    type: formData.get("type"),
    description: formData.get("description"),
    amountCents: formData.get("amount"),
    date: formData.get("date"),
    status: formData.get("status") ?? "pending",
    isMandatory: formData.get("isMandatory") === "on",
    isCltPayrollLoan: formData.get("isCltPayrollLoan") === "on",
    payrollLoanQ1Cents: formData.get("payrollLoanQ1") ?? "0",
    payrollLoanQ2Cents: formData.get("payrollLoanQ2") ?? "0",
    categoryId: formData.get("categoryId") ?? "",
    accountId: formData.get("accountId") ?? "",
    creditCardId: formData.get("creditCardId") ?? "",
    paymentMethod: formData.get("paymentMethod") ?? "pix",
    isCardSubscription: formData.get("isCardSubscription") === "on",
    subscriptionBillingDay: formData.get("subscriptionBillingDay")
      ? Number(formData.get("subscriptionBillingDay"))
      : null,
    includedInManualStatement:
      formData.get("includedInManualStatement") === "on",
    notes: formData.get("notes") ?? "",
    isRecurring: formData.get("isRecurring") === "on",
    recurrenceFrequency: formData.get("recurrenceFrequency") ?? "monthly",
    recurrenceOccurrences: formData.get("recurrenceOccurrences") ?? "12",
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors, message: "Revise os dados do lançamento." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const wantsCard =
    parsed.data.type === "expense" &&
    isCreditCardPaymentMethod(parsed.data.paymentMethod);

  if (wantsCard && !parsed.data.creditCardId) {
    return {
      ok: false,
      fieldErrors: { creditCardId: "Selecione o cartão de crédito." },
      message: "Escolha qual cartão de crédito foi usado.",
    };
  }

  const effectiveCreditCardId = wantsCard ? parsed.data.creditCardId : null;
  const effectiveAccountId = wantsCard ? null : parsed.data.accountId;
  const dbPaymentMethod: "pix" | "debit" | "credit" | "cash" | "transfer" | "boleto" | "other" =
    wantsCard
      ? "credit"
      : parsed.data.paymentMethod === "pix_credit"
        ? "pix"
        : parsed.data.paymentMethod;

  let cardClosingDay: number | null = null;
  let cardDueDay: number | null = null;
  if (effectiveCreditCardId) {
    const { data: card } = await supabase
      .from("credit_cards")
      .select("closing_day, due_day")
      .eq("id", effectiveCreditCardId)
      .eq("plan_id", parsed.data.planId)
      .maybeSingle();
    cardClosingDay = card?.closing_day ?? null;
    cardDueDay = card?.due_day ?? null;
  }

  const isSubscriptionExpense =
    parsed.data.type === "expense" && parsed.data.isCardSubscription;

  // Se for assinatura e nenhuma categoria foi selecionada, usa ou cria a categoria "Assinaturas"
  let effectiveCategoryId = parsed.data.categoryId;
  if (isSubscriptionExpense && !effectiveCategoryId) {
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

  const buildNotesWithTags = (
    preserveManualTag: boolean,
    includeManualStatementRef = parsed.data.includedInManualStatement,
  ) => {
    const clean = stripCardMetaTags(parsed.data.notes);
    const tags: string[] = [];
    if (preserveManualTag) tags.push(MANUAL_STATEMENT_TAG);
    if (wantsCard && parsed.data.paymentMethod === "pix_credit") {
      tags.push(PIX_CREDIT_TAG);
    }
    if (isSubscriptionExpense) {
      tags.push(SUBSCRIPTION_TAG);
    }
    if (wantsCard && includeManualStatementRef) {
      tags.push(INCLUDED_IN_STATEMENT_TAG);
    }
    const combined = [...tags, clean].filter(Boolean).join(" ").trim();
    return combined.slice(0, 500);
  };

  // Limpa pilha de "refazer" quando uma nova mutação é feita
  await supabase
    .from("audit_history")
    .delete()
    .eq("plan_id", parsed.data.planId)
    .eq("user_id", user.id)
    .not("undone_at", "is", null);

  const batchId = crypto.randomUUID();

  if (parsed.data.transactionId) {
    const { data: beforeRow } = await supabase
      .from("transactions")
      .select("*")
      .eq("id", parsed.data.transactionId)
      .eq("plan_id", parsed.data.planId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!beforeRow) {
      return { ok: false, message: "Lançamento não encontrado." };
    }

    const wasManualStatement = isManualCardStatementTx({ notes: beforeRow.notes });
    // Se for assinatura editada individualmente com dia de renovação informado, ajusta o dia
    let editedDate = parsed.data.date;
    if (
      isSubscriptionExpense &&
      !wasManualStatement &&
      parsed.data.subscriptionBillingDay
    ) {
      const { year, month } = parseIsoParts(parsed.data.date);
      const clampedDay = Math.min(
        parsed.data.subscriptionBillingDay,
        daysInMonth(year, month),
      );
      editedDate = formatPartsToIso(year, month, clampedDay);
    }

    // Faturas manuais nunca são reclassificadas pelo fechamento
    const statementMonth = !effectiveCreditCardId
      ? null
      : wasManualStatement && beforeRow.statement_month
        ? beforeRow.statement_month
        : cardClosingDay !== null
          ? computeStatementMonth(
              editedDate,
              cardClosingDay,
              cardDueDay ?? undefined,
            )
          : null;

    const { data: updated, error } = await supabase
      .from("transactions")
      .update({
        type: parsed.data.type,
        description: parsed.data.description,
        amount_cents: parsed.data.amountCents,
        date: editedDate,
        status:
          wantsCard && !wasManualStatement ? beforeRow.status : parsed.data.status,
        is_mandatory: parsed.data.isMandatory,
        is_clt_payroll_loan:
          parsed.data.type === "expense" ? parsed.data.isCltPayrollLoan : false,
        payroll_loan_q1_cents:
          parsed.data.type === "expense" && parsed.data.isCltPayrollLoan
            ? parsed.data.payrollLoanQ1Cents
            : 0,
        payroll_loan_q2_cents:
          parsed.data.type === "expense" && parsed.data.isCltPayrollLoan
            ? parsed.data.payrollLoanQ2Cents
            : 0,
        category_id: effectiveCategoryId,
        account_id: effectiveAccountId,
        credit_card_id: effectiveCreditCardId,
        payment_method: dbPaymentMethod,
        statement_month: statementMonth,
        notes: buildNotesWithTags(wasManualStatement && Boolean(effectiveCreditCardId)),
      })
      .eq("id", beforeRow.id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !updated) {
      return { ok: false, message: "Não foi possível atualizar o lançamento." };
    }

    await supabase.from("audit_history").insert({
      user_id: user.id,
      plan_id: parsed.data.planId,
      batch_id: batchId,
      action_type: "update",
      entity_type: "transaction",
      entity_id: updated.id,
      before_state: toJsonSnapshot(beforeRow),
      after_state: toJsonSnapshot(updated),
    });

    revalidateTransactionRoutes();
    return { ok: true, message: "Lançamento atualizado." };
  }

  // Novo lançamento (único, recorrente ou assinatura mensal)
  const isSubscriptionSeries = isSubscriptionExpense;
  const effectiveIsRecurring = parsed.data.isRecurring || isSubscriptionSeries;
  const effectiveFrequency = isSubscriptionSeries
    ? "monthly"
    : parsed.data.recurrenceFrequency;
  const occurrences = effectiveIsRecurring
    ? Math.max(2, parsed.data.recurrenceOccurrences)
    : 1;

  // Se for assinatura com dia de renovação informado, fixa o dia em todas as cobranças
  let effectiveStartDate = parsed.data.date;
  if (isSubscriptionSeries && parsed.data.subscriptionBillingDay) {
    const { year, month } = parseIsoParts(parsed.data.date);
    const clampedDay = Math.min(
      parsed.data.subscriptionBillingDay,
      daysInMonth(year, month),
    );
    effectiveStartDate = formatPartsToIso(year, month, clampedDay);
  }

  const finalNotesFirst = buildNotesWithTags(false, parsed.data.includedInManualStatement);
  const finalNotesSubsequent = buildNotesWithTags(false, false);

  let recurrenceId: string | null = null;
  if (effectiveIsRecurring && occurrences > 1) {
    const { data: recurrence } = await supabase
      .from("recurrences")
      .insert({
        user_id: user.id,
        plan_id: parsed.data.planId,
        kind: "recurring",
        frequency: effectiveFrequency,
        description: parsed.data.description,
        type: parsed.data.type,
        amount_cents: parsed.data.amountCents,
        start_date: effectiveStartDate,
        category_id: effectiveCategoryId,
        credit_card_id: effectiveCreditCardId,
        is_mandatory: parsed.data.isMandatory,
        notes: finalNotesSubsequent,
      })
      .select("id")
      .single();
    recurrenceId = recurrence?.id ?? null;
  }

  const rowsToInsert = Array.from({ length: occurrences }, (_, idx) => {
    const occurrenceDate = advanceRecurrenceDate(
      effectiveStartDate,
      effectiveFrequency,
      idx,
    );
    const statementMonth =
      cardClosingDay !== null
        ? computeStatementMonth(
            occurrenceDate,
            cardClosingDay,
            cardDueDay ?? undefined,
          )
        : null;

    // Compras no cartão nunca nascem marcadas como pagas individualmente (pagam-se via fatura)
    const rowStatus = wantsCard
      ? ("pending" as const)
      : idx === 0
        ? parsed.data.status
        : ("pending" as const);

    return {
      user_id: user.id,
      plan_id: parsed.data.planId,
      category_id: effectiveCategoryId,
      account_id: effectiveAccountId,
      credit_card_id: effectiveCreditCardId,
      payment_method: dbPaymentMethod,
      recurrence_id: recurrenceId,
      // Assinaturas não exibem nem gravam numeração de parcela (ex.: 1/12)
      installment_number:
        !isSubscriptionSeries && occurrences > 1 ? idx + 1 : null,
      installment_total:
        !isSubscriptionSeries && occurrences > 1 ? occurrences : null,
      statement_month: statementMonth,
      type: parsed.data.type,
      description: parsed.data.description,
      amount_cents: parsed.data.amountCents,
      date: occurrenceDate,
      status: rowStatus,
      is_mandatory: parsed.data.isMandatory,
      is_clt_payroll_loan:
        parsed.data.type === "expense" ? parsed.data.isCltPayrollLoan : false,
      payroll_loan_q1_cents:
        parsed.data.type === "expense" && parsed.data.isCltPayrollLoan
          ? parsed.data.payrollLoanQ1Cents
          : 0,
      payroll_loan_q2_cents:
        parsed.data.type === "expense" && parsed.data.isCltPayrollLoan
          ? parsed.data.payrollLoanQ2Cents
          : 0,
      notes: idx === 0 ? finalNotesFirst : finalNotesSubsequent,
    };
  });

  const { data: insertedRows, error } = await supabase
    .from("transactions")
    .insert(rowsToInsert)
    .select("*");

  if (error || !insertedRows) {
    return { ok: false, message: "Não foi possível salvar o lançamento." };
  }

  await supabase.from("audit_history").insert(
    insertedRows.map((row) => ({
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

  revalidateTransactionRoutes();
  return {
    ok: true,
    message:
      isSubscriptionSeries
        ? `Assinatura salva (${occurrences} meses previstos).`
        : occurrences > 1
          ? `${occurrences} lançamentos recorrentes criados.`
          : "Lançamento salvo com sucesso.",
  };
}

export async function toggleTransactionStatusAction(
  planId: string,
  transactionId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: beforeRow } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", transactionId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!beforeRow) return { ok: false, message: "Lançamento não encontrado." };

  const nextStatus = beforeRow.status === "paid" ? "pending" : "paid";
  const { data: updated, error } = await supabase
    .from("transactions")
    .update({ status: nextStatus })
    .eq("id", transactionId)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (error || !updated) {
    return { ok: false, message: "Erro ao alterar status." };
  }

  await supabase
    .from("audit_history")
    .delete()
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .not("undone_at", "is", null);

  await supabase.from("audit_history").insert({
    user_id: user.id,
    plan_id: planId,
    batch_id: crypto.randomUUID(),
    action_type: "update",
    entity_type: "transaction",
    entity_id: updated.id,
    before_state: toJsonSnapshot(beforeRow),
    after_state: toJsonSnapshot(updated),
  });

  revalidateTransactionRoutes();
  return {
    ok: true,
    message: nextStatus === "paid" ? "Marcado como pago." : "Marcado como pendente.",
  };
}

export async function toggleTransactionMandatoryAction(
  planId: string,
  transactionId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: beforeRow } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", transactionId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!beforeRow) return { ok: false, message: "Lançamento não encontrado." };

  const nextMandatory = !beforeRow.is_mandatory;
  const { data: updated, error } = await supabase
    .from("transactions")
    .update({ is_mandatory: nextMandatory })
    .eq("id", transactionId)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (error || !updated) {
    return { ok: false, message: "Erro ao alterar marcação." };
  }

  await supabase
    .from("audit_history")
    .delete()
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .not("undone_at", "is", null);

  await supabase.from("audit_history").insert({
    user_id: user.id,
    plan_id: planId,
    batch_id: crypto.randomUUID(),
    action_type: "update",
    entity_type: "transaction",
    entity_id: updated.id,
    before_state: toJsonSnapshot(beforeRow),
    after_state: toJsonSnapshot(updated),
  });

  revalidateTransactionRoutes();
  return {
    ok: true,
    message: nextMandatory
      ? "Marcado como obrigatório."
      : "Removido de obrigatórios.",
  };
}

export async function softDeleteTransactionAction(
  planId: string,
  transactionId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: beforeRow } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", transactionId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!beforeRow) return { ok: false, message: "Lançamento não encontrado." };

  const { data: updated, error } = await supabase
    .from("transactions")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", transactionId)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (error || !updated) {
    return { ok: false, message: "Erro ao mover para a lixeira." };
  }

  await supabase
    .from("audit_history")
    .delete()
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .not("undone_at", "is", null);

  await supabase.from("audit_history").insert({
    user_id: user.id,
    plan_id: planId,
    batch_id: crypto.randomUUID(),
    action_type: "soft_delete",
    entity_type: "transaction",
    entity_id: updated.id,
    before_state: toJsonSnapshot(beforeRow),
    after_state: toJsonSnapshot(updated),
  });

  revalidateTransactionRoutes();
  return { ok: true, message: "Lançamento enviado para a lixeira." };
}

export async function restoreTransactionAction(
  planId: string,
  transactionId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("transactions")
    .update({ deleted_at: null })
    .eq("id", transactionId)
    .eq("plan_id", planId)
    .eq("user_id", user.id);

  if (error) return { ok: false, message: "Erro ao restaurar lançamento." };
  revalidateTransactionRoutes();
  return { ok: true, message: "Lançamento restaurado da lixeira." };
}

export async function permanentDeleteTransactionAction(
  planId: string,
  transactionId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("transactions")
    .delete()
    .eq("id", transactionId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .not("deleted_at", "is", null);

  if (error) return { ok: false, message: "Erro ao excluir permanentemente." };
  revalidateTransactionRoutes();
  return { ok: true, message: "Lançamento excluído permanentemente." };
}

export async function emptyTrashAction(planId: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("transactions")
    .delete()
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .not("deleted_at", "is", null);

  if (error) return { ok: false, message: "Erro ao esvaziar a lixeira." };
  revalidateTransactionRoutes();
  return { ok: true, message: "Lixeira esvaziada." };
}

export async function bulkUpdateTransactionsAction(input: {
  planId: string;
  ids: string[];
  operation:
    | "mark_paid"
    | "mark_pending"
    | "mark_mandatory"
    | "unmark_mandatory"
    | "set_category"
    | "soft_delete";
  categoryId?: string | null;
}): Promise<ActionResult> {
  const parsed = bulkTransactionUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Ação em massa inválida.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: beforeRows } = await supabase
    .from("transactions")
    .select("*")
    .eq("plan_id", parsed.data.planId)
    .eq("user_id", user.id)
    .in("id", parsed.data.ids);

  if (!beforeRows || beforeRows.length === 0) {
    return { ok: false, message: "Nenhum lançamento selecionado encontrado." };
  }

  const patch: Partial<TransactionRow> = {};
  switch (parsed.data.operation) {
    case "mark_paid":
      patch.status = "paid";
      break;
    case "mark_pending":
      patch.status = "pending";
      break;
    case "mark_mandatory":
      patch.is_mandatory = true;
      break;
    case "unmark_mandatory":
      patch.is_mandatory = false;
      break;
    case "set_category":
      patch.category_id = parsed.data.categoryId ?? null;
      break;
    case "soft_delete":
      patch.deleted_at = new Date().toISOString();
      break;
  }

  const { data: afterRows, error } = await supabase
    .from("transactions")
    .update(patch)
    .eq("plan_id", parsed.data.planId)
    .eq("user_id", user.id)
    .in("id", parsed.data.ids)
    .select("*");

  if (error || !afterRows) {
    return { ok: false, message: "Erro ao aplicar edição em massa." };
  }

  await supabase
    .from("audit_history")
    .delete()
    .eq("plan_id", parsed.data.planId)
    .eq("user_id", user.id)
    .not("undone_at", "is", null);

  const batchId = crypto.randomUUID();
  const afterMap = new Map(afterRows.map((r) => [r.id, r]));

  await supabase.from("audit_history").insert(
    beforeRows.map((before) => ({
      user_id: user.id,
      plan_id: parsed.data.planId,
      batch_id: batchId,
      action_type:
        parsed.data.operation === "soft_delete"
          ? ("bulk_delete" as const)
          : ("bulk_update" as const),
      entity_type: "transaction" as const,
      entity_id: before.id,
      before_state: toJsonSnapshot(before),
      after_state: afterMap.has(before.id)
        ? toJsonSnapshot(afterMap.get(before.id)!)
        : null,
    })),
  );

  revalidateTransactionRoutes();
  return {
    ok: true,
    message: `Ação aplicada em ${afterRows.length} lançamento(s).`,
  };
}

export async function undoLastTransactionAction(
  planId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: latest } = await supabase
    .from("audit_history")
    .select("batch_id")
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .is("undone_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!latest) {
    return { ok: false, message: "Nenhuma ação recente para desfazer." };
  }

  const { data: entries } = await supabase
    .from("audit_history")
    .select("*")
    .eq("batch_id", latest.batch_id)
    .eq("user_id", user.id);

  if (!entries || entries.length === 0) {
    return { ok: false, message: "Histórico não encontrado." };
  }

  for (const entry of entries) {
    if (entry.action_type === "create") {
      await supabase
        .from("transactions")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", entry.entity_id)
        .eq("user_id", user.id);
    } else if (entry.before_state && typeof entry.before_state === "object" && !Array.isArray(entry.before_state)) {
      const prev = entry.before_state as Record<string, unknown>;
      await supabase
        .from("transactions")
        .update({
          type: prev.type as TransactionRow["type"],
          description: String(prev.description ?? ""),
          amount_cents: Number(prev.amount_cents ?? 0),
          date: String(prev.date ?? ""),
          status: prev.status as TransactionRow["status"],
          is_mandatory: Boolean(prev.is_mandatory),
          category_id: (prev.category_id as string | null) ?? null,
          credit_card_id: (prev.credit_card_id as string | null) ?? null,
          statement_month: (prev.statement_month as string | null) ?? null,
          notes: String(prev.notes ?? ""),
          deleted_at: (prev.deleted_at as string | null) ?? null,
        })
        .eq("id", entry.entity_id)
        .eq("user_id", user.id);
    }
  }

  await supabase
    .from("audit_history")
    .update({ undone_at: new Date().toISOString() })
    .eq("batch_id", latest.batch_id)
    .eq("user_id", user.id);

  revalidateTransactionRoutes();
  return { ok: true, message: "Última alteração desfeita." };
}

export async function redoLastTransactionAction(
  planId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: latestUndone } = await supabase
    .from("audit_history")
    .select("batch_id")
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .not("undone_at", "is", null)
    .order("undone_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!latestUndone) {
    return { ok: false, message: "Nenhuma ação para refazer." };
  }

  const { data: entries } = await supabase
    .from("audit_history")
    .select("*")
    .eq("batch_id", latestUndone.batch_id)
    .eq("user_id", user.id);

  if (!entries || entries.length === 0) {
    return { ok: false, message: "Histórico não encontrado." };
  }

  for (const entry of entries) {
    if (entry.after_state && typeof entry.after_state === "object" && !Array.isArray(entry.after_state)) {
      const next = entry.after_state as Record<string, unknown>;
      await supabase
        .from("transactions")
        .update({
          type: next.type as TransactionRow["type"],
          description: String(next.description ?? ""),
          amount_cents: Number(next.amount_cents ?? 0),
          date: String(next.date ?? ""),
          status: next.status as TransactionRow["status"],
          is_mandatory: Boolean(next.is_mandatory),
          category_id: (next.category_id as string | null) ?? null,
          credit_card_id: (next.credit_card_id as string | null) ?? null,
          statement_month: (next.statement_month as string | null) ?? null,
          notes: String(next.notes ?? ""),
          deleted_at: (next.deleted_at as string | null) ?? null,
        })
        .eq("id", entry.entity_id)
        .eq("user_id", user.id);
    }
  }

  await supabase
    .from("audit_history")
    .update({ undone_at: null })
    .eq("batch_id", latestUndone.batch_id)
    .eq("user_id", user.id);

  revalidateTransactionRoutes();
  return { ok: true, message: "Alteração refeita." };
}
