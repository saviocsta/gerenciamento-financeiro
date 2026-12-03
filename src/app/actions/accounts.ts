"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/actions/auth";
import {
  computeAccountBalance,
  computeBalanceAdjustment,
} from "@/lib/finance/accounts";
import {
  CARD_CREDIT_TAG,
  computeStatementMonth,
  formatStatementMonthPt,
  getStatementDates,
  isIncludedInManualStatementTx,
  isManualCardStatementTx,
  MANUAL_STATEMENT_TAG,
  resolveTransactionStatementMonth,
} from "@/lib/finance/credit-cards";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/finance/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  accountSchema,
  adjustAccountBalanceSchema,
  manualCardStatementSchema,
  payCardStatementSchema,
  transferBetweenAccountsSchema,
} from "@/lib/validators/etapa3";

function revalidatePhase2Routes() {
  revalidatePath("/inicio");
  revalidatePath("/categorias");
  revalidatePath("/lancamentos");
  revalidatePath("/pagamentos");
  revalidatePath("/planejar");
  revalidatePath("/relatorios");
}

export async function saveAccountAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const rawAccountId = String(formData.get("accountId") ?? "").trim();
  const parsed = accountSchema.safeParse({
    planId: formData.get("planId"),
    accountId: rawAccountId || undefined,
    name: formData.get("name"),
    color: formData.get("color") ?? "#0F766E",
    initialBalanceCents: formData.get("initialBalance") ?? "0",
    balanceDate: formData.get("balanceDate"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors, message: "Revise os dados da conta." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  if (parsed.data.accountId) {
    const { error } = await supabase
      .from("accounts")
      .update({
        name: parsed.data.name,
        color: parsed.data.color,
        initial_balance_cents: parsed.data.initialBalanceCents,
        balance_date: parsed.data.balanceDate,
      })
      .eq("id", parsed.data.accountId)
      .eq("plan_id", parsed.data.planId)
      .eq("user_id", user.id);

    if (error) {
      return { ok: false, message: "Não foi possível atualizar a conta." };
    }
    revalidatePhase2Routes();
    return { ok: true, message: `Conta "${parsed.data.name}" atualizada.` };
  }

  const { count } = await supabase
    .from("accounts")
    .select("id", { count: "exact", head: true })
    .eq("plan_id", parsed.data.planId);

  const { error } = await supabase.from("accounts").insert({
    user_id: user.id,
    plan_id: parsed.data.planId,
    name: parsed.data.name,
    color: parsed.data.color,
    initial_balance_cents: parsed.data.initialBalanceCents,
    balance_date: parsed.data.balanceDate,
    is_active: true,
    sort_order: count ?? 0,
  });

  if (error) {
    return { ok: false, message: "Não foi possível cadastrar a conta." };
  }

  revalidatePhase2Routes();
  return { ok: true, message: `Conta "${parsed.data.name}" cadastrada.` };
}

export async function deleteAccountAction(
  planId: string,
  accountId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("accounts")
    .delete()
    .eq("id", accountId)
    .eq("plan_id", planId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, message: "Não foi possível remover a conta." };
  }

  revalidatePhase2Routes();
  return { ok: true, message: "Conta removida." };
}

export async function adjustAccountBalanceAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = adjustAccountBalanceSchema.safeParse({
    planId: formData.get("planId"),
    accountId: formData.get("accountId"),
    desiredBalanceCents: formData.get("desiredBalance") ?? "0",
    date: formData.get("date"),
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados do ajuste.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const [{ data: acc }, { data: txs }] = await Promise.all([
    supabase
      .from("accounts")
      .select("*")
      .eq("id", parsed.data.accountId)
      .eq("plan_id", parsed.data.planId)
      .eq("user_id", user.id)
      .single(),
    supabase
      .from("transactions")
      .select("id, account_id, credit_card_id, type, amount_cents, date, status, transfer_group_id, statement_payment_id")
      .eq("plan_id", parsed.data.planId)
      .eq("account_id", parsed.data.accountId)
      .is("deleted_at", null),
  ]);

  if (!acc) {
    return { ok: false, message: "Conta não encontrada." };
  }

  const summary = computeAccountBalance(
    {
      id: acc.id,
      name: acc.name,
      color: acc.color,
      initialBalanceCents: Number(acc.initial_balance_cents),
      balanceDate: acc.balance_date,
      isActive: acc.is_active,
    },
    (txs ?? []).map((t) => ({
      id: t.id,
      accountId: t.account_id,
      creditCardId: t.credit_card_id,
      type: t.type,
      amountCents: Number(t.amount_cents),
      date: t.date,
      status: t.status,
      transferGroupId: t.transfer_group_id,
      statementPaymentId: t.statement_payment_id,
    })),
  );

  const adj = computeBalanceAdjustment(
    summary.currentBalanceCents,
    parsed.data.desiredBalanceCents,
  );

  if (adj.deltaCents === 0) {
    return { ok: true, message: "O saldo da conta já está igual ao valor informado." };
  }

  const effectiveDate =
    parsed.data.date < acc.balance_date ? acc.balance_date : parsed.data.date;

  const { error } = await supabase.from("transactions").insert({
    user_id: user.id,
    plan_id: parsed.data.planId,
    account_id: acc.id,
    payment_method: "other",
    type: adj.type,
    description: `Ajuste de saldo · ${acc.name}`,
    amount_cents: adj.amountCents,
    date: effectiveDate,
    status: "paid",
    is_mandatory: false,
    notes:
      parsed.data.notes ||
      `Saldo ajustado de ${formatCentsToBrl(summary.currentBalanceCents)} para ${formatCentsToBrl(parsed.data.desiredBalanceCents)}.`,
  });

  if (error) {
    return { ok: false, message: "Não foi possível registrar o ajuste de saldo." };
  }

  revalidatePhase2Routes();
  return {
    ok: true,
    message: `Saldo de "${acc.name}" ajustado para ${formatCentsToBrl(parsed.data.desiredBalanceCents)}.`,
  };
}

export async function transferBetweenAccountsAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = transferBetweenAccountsSchema.safeParse({
    planId: formData.get("planId"),
    fromAccountId: formData.get("fromAccountId"),
    toAccountId: formData.get("toAccountId"),
    amountCents: formData.get("amount") ?? "0",
    date: formData.get("date"),
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revise os dados da transferência.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: accounts } = await supabase
    .from("accounts")
    .select("id, name")
    .eq("plan_id", parsed.data.planId)
    .eq("user_id", user.id)
    .in("id", [parsed.data.fromAccountId, parsed.data.toAccountId]);

  if (!accounts || accounts.length !== 2) {
    return { ok: false, message: "Contas de origem e destino não encontradas." };
  }

  const fromAcc = accounts.find((a) => a.id === parsed.data.fromAccountId)!;
  const toAcc = accounts.find((a) => a.id === parsed.data.toAccountId)!;
  const transferGroupId = randomUUID();

  const { error } = await supabase.from("transactions").insert([
    {
      user_id: user.id,
      plan_id: parsed.data.planId,
      account_id: fromAcc.id,
      payment_method: "transfer",
      transfer_group_id: transferGroupId,
      type: "expense",
      description: `Transferência para ${toAcc.name}`,
      amount_cents: parsed.data.amountCents,
      date: parsed.data.date,
      status: "paid",
      is_mandatory: false,
      notes: parsed.data.notes,
    },
    {
      user_id: user.id,
      plan_id: parsed.data.planId,
      account_id: toAcc.id,
      payment_method: "transfer",
      transfer_group_id: transferGroupId,
      type: "income",
      description: `Transferência de ${fromAcc.name}`,
      amount_cents: parsed.data.amountCents,
      date: parsed.data.date,
      status: "paid",
      is_mandatory: false,
      notes: parsed.data.notes,
    },
  ]);

  if (error) {
    return { ok: false, message: "Não foi possível registrar a transferência." };
  }

  revalidatePhase2Routes();
  return {
    ok: true,
    message: `Transferência de ${formatCentsToBrl(parsed.data.amountCents)} de ${fromAcc.name} para ${toAcc.name} concluída (sem contar como gasto ou entrada).`,
  };
}

export async function linkLegacyTransactionsToAccountAction(
  planId: string,
  accountId: string,
  transactionIds: string[],
): Promise<ActionResult> {
  if (transactionIds.length === 0) {
    return { ok: false, message: "Selecione ao menos um lançamento para vincular." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: acc } = await supabase
    .from("accounts")
    .select("id, name")
    .eq("id", accountId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .single();

  if (!acc) return { ok: false, message: "Conta não encontrada." };

  const { error } = await supabase
    .from("transactions")
    .update({ account_id: acc.id })
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .in("id", transactionIds);

  if (error) {
    return { ok: false, message: "Não foi possível vincular os lançamentos." };
  }

  revalidatePhase2Routes();
  return {
    ok: true,
    message: `${transactionIds.length} lançamento(s) vinculado(s) à conta "${acc.name}".`,
  };
}

export async function payCardStatementAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = payCardStatementSchema.safeParse({
    planId: formData.get("planId"),
    cardId: formData.get("cardId"),
    statementMonth: formData.get("statementMonth"),
    paidAmountCents: formData.get("paidAmount") ?? "0",
    accountId: formData.get("accountId") ?? "",
    paidAt: formData.get("paidAt"),
    isFullPayment: formData.get("isFullPayment") === "true",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Revise os dados do pagamento da fatura.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: card } = await supabase
    .from("credit_cards")
    .select("id, name, closing_day, due_day")
    .eq("id", parsed.data.cardId)
    .eq("plan_id", parsed.data.planId)
    .eq("user_id", user.id)
    .single();

  if (!card) return { ok: false, message: "Cartão não encontrado." };

  // Verifica se já existe registro da fatura para acumular pagamentos parciais
  const { data: existingStmt } = await supabase
    .from("credit_card_statements")
    .select("*")
    .eq("credit_card_id", card.id)
    .eq("statement_month", parsed.data.statementMonth)
    .eq("user_id", user.id)
    .maybeSingle();

  const previousPaid = Number(existingStmt?.paid_amount_cents ?? 0);
  const newTotalPaid = previousPaid + parsed.data.paidAmountCents;

  // Busca compras e faturas manuais da competência para marcar como pagas quando quitada (liberando limite)
  const { data: cardTxs } = await supabase
    .from("transactions")
    .select("id, amount_cents, date, statement_month, status, statement_payment_id, notes")
    .eq("plan_id", parsed.data.planId)
    .eq("credit_card_id", card.id)
    .eq("type", "expense")
    .is("deleted_at", null);

  const statementTxIds: string[] = [];
  let statementTotal = 0;
  for (const tx of cardTxs ?? []) {
    if (tx.statement_payment_id) continue;
    const ym = resolveTransactionStatementMonth(
      { statementMonth: tx.statement_month, date: tx.date, notes: tx.notes },
      { closingDay: card.closing_day, dueDay: card.due_day },
    );
    if (ym === parsed.data.statementMonth) {
      statementTxIds.push(tx.id);
      if (!isIncludedInManualStatementTx({ notes: tx.notes })) {
        statementTotal += Number(tx.amount_cents);
      }
    }
  }

  const isFullyPaid =
    parsed.data.isFullPayment ||
    (statementTotal > 0 && newTotalPaid >= statementTotal);
  const finalStatus = isFullyPaid ? "paid" : "open";

  let statementId = existingStmt?.id ?? null;

  if (existingStmt) {
    const { error: updErr } = await supabase
      .from("credit_card_statements")
      .update({
        status: finalStatus,
        paid_amount_cents: newTotalPaid,
        paid_at: parsed.data.paidAt,
        paid_account_id: parsed.data.accountId,
        notes: parsed.data.notes,
      })
      .eq("id", existingStmt.id)
      .eq("user_id", user.id);

    if (updErr) {
      return { ok: false, message: "Não foi possível atualizar a fatura." };
    }
  } else {
    const { data: inserted, error: insErr } = await supabase
      .from("credit_card_statements")
      .insert({
        user_id: user.id,
        plan_id: parsed.data.planId,
        credit_card_id: card.id,
        statement_month: parsed.data.statementMonth,
        status: finalStatus,
        paid_amount_cents: newTotalPaid,
        paid_at: parsed.data.paidAt,
        paid_account_id: parsed.data.accountId,
        notes: parsed.data.notes,
      })
      .select("id")
      .single();

    if (insErr || !inserted) {
      return { ok: false, message: "Não foi possível registrar o pagamento da fatura." };
    }
    statementId = inserted.id;
  }

  // Se quitou totalmente a fatura, marca as compras dessa fatura como pagas (libera o limite)
  if (isFullyPaid && statementTxIds.length > 0) {
    await supabase
      .from("transactions")
      .update({ status: "paid" })
      .eq("plan_id", parsed.data.planId)
      .eq("user_id", user.id)
      .in("id", statementTxIds);
  }

  // Se o usuário escolheu uma conta bancária, debita dela via lançamento vinculado a statement_payment_id
  // (esse lançamento desconta da conta bancária mas é ignorado nos totais globais para NÃO duplicar despesas)
  if (parsed.data.accountId && statementId) {
    await supabase.from("transactions").insert({
      user_id: user.id,
      plan_id: parsed.data.planId,
      account_id: parsed.data.accountId,
      credit_card_id: card.id,
      statement_month: parsed.data.statementMonth,
      statement_payment_id: statementId,
      payment_method: "debit",
      type: "expense",
      description: `Pagamento fatura ${card.name} (${formatStatementMonthPt(parsed.data.statementMonth)})`,
      amount_cents: parsed.data.paidAmountCents,
      date: parsed.data.paidAt,
      status: "paid",
      is_mandatory: false,
      notes:
        parsed.data.notes ||
        "Pagamento de fatura registrado sem duplicar despesas do mês.",
    });
  }

  revalidatePhase2Routes();
  const monthLabel = formatStatementMonthPt(parsed.data.statementMonth);
  return {
    ok: true,
    message: isFullyPaid
      ? `Fatura de ${monthLabel} de "${card.name}" marcada como paga (${formatCentsToBrl(parsed.data.paidAmountCents)}).`
      : `Pagamento parcial de ${formatCentsToBrl(parsed.data.paidAmountCents)} registrado na fatura de ${monthLabel} de "${card.name}".`,
  };
}

/**
 * Informa manualmente o valor de uma fatura futura/atual de cartão pedindo apenas:
 * cartão, mês de vencimento (YYYY-MM) e valor.
 * Calcula a data de vencimento automaticamente pelos dados do cartão e nunca reclassifica pelo fechamento.
 */
export async function saveManualCardStatementAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = manualCardStatementSchema.safeParse({
    planId: formData.get("planId"),
    cardId: formData.get("cardId"),
    statementMonth: formData.get("statementMonth"),
    amountCents: formData.get("amount") ?? "0",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revise os dados da fatura informada.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: card } = await supabase
    .from("credit_cards")
    .select("id, name, closing_day, due_day")
    .eq("id", parsed.data.cardId)
    .eq("plan_id", parsed.data.planId)
    .eq("user_id", user.id)
    .single();

  if (!card) return { ok: false, message: "Cartão não encontrado." };

  const { dueDateIso } = getStatementDates(
    parsed.data.statementMonth,
    card.closing_day,
    card.due_day,
  );
  const monthLabel = formatStatementMonthPt(parsed.data.statementMonth);
  const fullNotes = parsed.data.notes
    ? `${MANUAL_STATEMENT_TAG} ${parsed.data.notes}`
    : MANUAL_STATEMENT_TAG;

  // Verifica se já existe uma fatura manual nesta competência para atualizar sem duplicar
  const { data: existingList } = await supabase
    .from("transactions")
    .select("id, notes")
    .eq("plan_id", parsed.data.planId)
    .eq("credit_card_id", card.id)
    .eq("statement_month", parsed.data.statementMonth)
    .eq("type", "expense")
    .is("deleted_at", null)
    .is("statement_payment_id", null);

  const existingManual = (existingList ?? []).find((t) =>
    isManualCardStatementTx({ notes: t.notes }),
  );

  if (existingManual) {
    const { error } = await supabase
      .from("transactions")
      .update({
        amount_cents: parsed.data.amountCents,
        date: dueDateIso,
        statement_month: parsed.data.statementMonth,
        description: `Fatura ${card.name} (${monthLabel})`,
        notes: fullNotes,
      })
      .eq("id", existingManual.id)
      .eq("user_id", user.id);

    if (error) {
      return { ok: false, message: "Não foi possível atualizar a fatura." };
    }

    revalidatePhase2Routes();
    return {
      ok: true,
      message: `Fatura de ${monthLabel} (${card.name}) atualizada para ${formatCentsToBrl(parsed.data.amountCents)}.`,
    };
  }

  const { error } = await supabase.from("transactions").insert({
    user_id: user.id,
    plan_id: parsed.data.planId,
    credit_card_id: card.id,
    account_id: null,
    payment_method: "credit",
    statement_month: parsed.data.statementMonth,
    type: "expense",
    description: `Fatura ${card.name} (${monthLabel})`,
    amount_cents: parsed.data.amountCents,
    date: dueDateIso,
    status: "pending",
    is_mandatory: true,
    notes: fullNotes,
  });

  if (error) {
    return { ok: false, message: "Não foi possível informar a fatura." };
  }

  revalidatePhase2Routes();
  return {
    ok: true,
    message: `Fatura de ${monthLabel} (${card.name}) registrada com vencimento em ${dueDateIso.split("-").reverse().join("/")}.`,
  };
}

/**
 * Registra um estorno, reembolso ou cashback direto na fatura de um cartão.
 * Abate o valor da fatura selecionada e libera limite sem virar renda extra na conta bancária.
 */
export async function saveCardCreditAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const planId = String(formData.get("planId") ?? "").trim();
  const cardId = String(formData.get("cardId") ?? "").trim();
  const statementMonth = String(formData.get("statementMonth") ?? "").trim();
  const rawDesc = String(formData.get("description") ?? "").trim();
  const rawAmount = String(formData.get("amount") ?? "").trim();

  if (!planId || !cardId || !/^\d{4}-\d{2}$/.test(statementMonth)) {
    return { ok: false, message: "Dados da fatura inválidos." };
  }

  let amountCents = 0;
  try {
    amountCents = parseBrlToCents(rawAmount);
  } catch {
    amountCents = 0;
  }
  if (amountCents <= 0) {
    return { ok: false, message: "Informe um valor maior que zero." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: card } = await supabase
    .from("credit_cards")
    .select("id, name")
    .eq("id", cardId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .single();

  if (!card) return { ok: false, message: "Cartão não encontrado." };

  const description = (rawDesc || "Estorno na fatura").slice(0, 140);
  const { error } = await supabase.from("transactions").insert({
    user_id: user.id,
    plan_id: planId,
    credit_card_id: card.id,
    account_id: null,
    payment_method: "credit",
    statement_month: statementMonth,
    type: "income",
    description,
    amount_cents: amountCents,
    date: todayIsoInSaoPaulo(),
    status: "paid",
    is_mandatory: false,
    notes: CARD_CREDIT_TAG,
  });

  if (error) {
    return { ok: false, message: "Não foi possível registrar o estorno." };
  }

  revalidatePhase2Routes();
  const monthLabel = formatStatementMonthPt(statementMonth);
  return {
    ok: true,
    message: `Crédito de ${formatCentsToBrl(amountCents)} aplicado na fatura de ${monthLabel} (${card.name}).`,
  };
}

export async function linkLegacyTransactionsToCardAction(
  planId: string,
  cardId: string,
  transactionIds: string[],
): Promise<ActionResult> {
  if (transactionIds.length === 0) {
    return { ok: false, message: "Selecione ao menos um gasto para vincular." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { data: card } = await supabase
    .from("credit_cards")
    .select("id, name, closing_day, due_day")
    .eq("id", cardId)
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .single();

  if (!card) return { ok: false, message: "Cartão não encontrado." };

  const { data: txs } = await supabase
    .from("transactions")
    .select("id, date, notes")
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .in("id", transactionIds);

  if (!txs || txs.length === 0) {
    return { ok: false, message: "Lançamentos não encontrados." };
  }

  await Promise.all(
    txs.map((tx) =>
      supabase
        .from("transactions")
        .update({
          credit_card_id: card.id,
          account_id: null,
          payment_method: "credit",
          statement_month: isManualCardStatementTx({ notes: tx.notes })
            ? tx.date.slice(0, 7)
            : computeStatementMonth(tx.date, card.closing_day, card.due_day),
        })
        .eq("id", tx.id)
        .eq("user_id", user.id),
    ),
  );

  revalidatePhase2Routes();
  return {
    ok: true,
    message: `${txs.length} gasto(s) vinculado(s) ao cartão "${card.name}".`,
  };
}

export async function completeFirstUseOnboardingAction(): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("profiles")
    .update({ onboarding_completed: true })
    .eq("id", user.id);

  if (error) {
    return { ok: false, message: "Não foi possível salvar a preferência." };
  }

  revalidatePath("/inicio");
  return { ok: true };
}
