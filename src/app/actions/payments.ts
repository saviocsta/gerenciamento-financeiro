"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/actions/auth";
import {
  calculateCltNetSalary,
  parseCltLoansJson,
  type CltLoanItem,
  type CompanyDiscountItem,
} from "@/lib/finance/clt-salary";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import {
  holidaySchema,
  payEventSchema,
  payScheduleSchema,
} from "@/lib/validators/etapa3";

function revalidatePaymentRoutes() {
  revalidatePath("/inicio");
  revalidatePath("/pagamentos");
  revalidatePath("/lancamentos");
  revalidatePath("/planejar");
  revalidatePath("/relatorios");
}

export async function createPayScheduleAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = payScheduleSchema.safeParse({
    planId: formData.get("planId"),
    scheduleId: formData.get("scheduleId") ?? "",
    name: formData.get("name"),
    frequency: formData.get("frequency"),
    ruleType: formData.get("ruleType"),
    dayValue: formData.get("dayValue"),
    secondDayValue: formData.get("secondDayValue"),
    customDaysRaw: formData.get("customDaysRaw") ?? "",
    countSaturday: formData.get("countSaturday") === "on",
    anticipateNonBusinessDay: formData.get("anticipateNonBusinessDay") === "on",
    postponeIfSaturday: formData.get("postponeIfSaturday") === "on",
    defaultAmountCents: formData.get("defaultAmount") ?? "0",
    grossAmountCents: formData.get("grossAmount") ?? "",
    isClt: formData.get("isClt") === "on",
    dependentsCount: formData.get("dependentsCount") ?? "0",
    companyDiscountsRaw: formData.get("companyDiscountsRaw") ?? "[]",
    hasCltLoan: formData.get("hasCltLoan") === "on",
    cltLoansRaw: formData.get("cltLoansRaw") ?? "[]",
    cltLoanTotalCents: formData.get("cltLoanTotal") ?? "0",
    cltLoanQ1Cents: formData.get("cltLoanQ1") ?? "0",
    cltLoanQ2Cents: formData.get("cltLoanQ2") ?? "0",
    cltLoanEndMonth: formData.get("cltLoanEndMonth") ?? "",
    referenceMonth: formData.get("referenceMonth") ?? "",
    q1AdvancePct: formData.get("q1AdvancePct") ?? "40",
    effectiveFrom: formData.get("effectiveFrom"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors, message: "Revise os dados do salário." };
  }

  const customDays = parsed.data.customDaysRaw
    .split(/[,;\s]+/)
    .map((v) => Number(v))
    .filter((v) => Number.isInteger(v) && v >= 1 && v <= 31);

  let companyDiscounts: CompanyDiscountItem[] = [];
  try {
    const rawArr = JSON.parse(parsed.data.companyDiscountsRaw);
    if (Array.isArray(rawArr)) {
      companyDiscounts = rawArr
        .filter(
          (item): item is { label: string; amountCents: number } =>
            Boolean(item) &&
            typeof item.label === "string" &&
            item.label.trim().length > 0 &&
            typeof item.amountCents === "number" &&
            Number.isSafeInteger(item.amountCents) &&
            item.amountCents > 0,
        )
        .slice(0, 20)
        .map((item) => ({
          label: item.label.trim().slice(0, 80),
          amountCents: item.amountCents,
        }));
    }
  } catch {
    companyDiscounts = [];
  }

  let cltLoans: CltLoanItem[] = [];
  if (parsed.data.hasCltLoan) {
    try {
      const rawLoans = JSON.parse(parsed.data.cltLoansRaw);
      cltLoans = parseCltLoansJson(rawLoans, {
        hasCltLoan: parsed.data.hasCltLoan,
        cltLoanTotalCents: parsed.data.cltLoanTotalCents,
        cltLoanQ1Cents: parsed.data.cltLoanQ1Cents,
        cltLoanQ2Cents: parsed.data.cltLoanQ2Cents,
        cltLoanEndMonth: parsed.data.cltLoanEndMonth,
      });
    } catch {
      cltLoans = parseCltLoansJson([], {
        hasCltLoan: parsed.data.hasCltLoan,
        cltLoanTotalCents: parsed.data.cltLoanTotalCents,
        cltLoanQ1Cents: parsed.data.cltLoanQ1Cents,
        cltLoanQ2Cents: parsed.data.cltLoanQ2Cents,
        cltLoanEndMonth: parsed.data.cltLoanEndMonth,
      });
    }
  }

  for (const loan of cltLoans) {
    if (loan.startMonth && loan.endMonth && loan.endMonth < loan.startMonth) {
      return {
        ok: false,
        message: `No empréstimo "${loan.label}", o mês final não pode ser anterior ao mês de início.`,
      };
    }
  }

  const effectiveRefMonth =
    parsed.data.referenceMonth ?? todayIsoInSaoPaulo().slice(0, 7);

  const grossCents =
    parsed.data.grossAmountCents !== null && parsed.data.grossAmountCents > 0
      ? parsed.data.grossAmountCents
      : parsed.data.defaultAmountCents;

  const hasAnyLoan = cltLoans.length > 0;

  const useCltCalc =
    parsed.data.isClt ||
    companyDiscounts.length > 0 ||
    hasAnyLoan ||
    parsed.data.grossAmountCents !== null;

  const breakdown = useCltCalc
    ? calculateCltNetSalary({
        grossSalaryCents: grossCents,
        isClt: parsed.data.isClt,
        dependentsCount: parsed.data.dependentsCount,
        companyDiscounts,
        hasCltLoan: hasAnyLoan,
        cltLoans,
        referenceMonth: effectiveRefMonth,
        frequency: parsed.data.frequency,
        q1AdvancePct: parsed.data.q1AdvancePct,
      })
    : null;

  const finalNetAmountCents = breakdown
    ? breakdown.netMonthlyCents
    : parsed.data.defaultAmountCents;

  const summaryEndMonth =
    cltLoans.length === 1
      ? cltLoans[0]!.endMonth
      : cltLoans.length > 1 && cltLoans.every((l) => Boolean(l.endMonth))
        ? cltLoans
            .map((l) => l.endMonth as string)
            .sort()
            .at(-1) ?? null
        : null;

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false, message: "Sessão expirada." };

    const payload = {
      name: parsed.data.name,
      frequency: parsed.data.frequency,
      rule_type: parsed.data.ruleType,
      day_value: parsed.data.dayValue,
      second_day_value: parsed.data.secondDayValue,
      custom_days: customDays,
      count_saturday: parsed.data.countSaturday,
      anticipate_non_business_day: parsed.data.anticipateNonBusinessDay,
      postpone_if_saturday: parsed.data.postponeIfSaturday,
      default_amount_cents: finalNetAmountCents,
      gross_amount_cents: breakdown ? breakdown.grossSalaryCents : null,
      is_clt: parsed.data.isClt,
      dependents_count: parsed.data.dependentsCount,
      inss_cents: breakdown ? breakdown.inssCents : 0,
      irrf_cents: breakdown ? breakdown.irrfCents : 0,
      company_discounts: companyDiscounts as unknown as Json,
      has_clt_loan: hasAnyLoan,
      clt_loans: cltLoans as unknown as Json,
      clt_loan_total_cents: breakdown ? breakdown.cltLoanTotalCents : 0,
      clt_loan_q1_cents: breakdown ? breakdown.cltLoanQ1Cents : 0,
      clt_loan_q2_cents: breakdown ? breakdown.cltLoanQ2Cents : 0,
      clt_loan_end_month: summaryEndMonth,
      q1_net_cents: breakdown ? breakdown.q1NetCents : null,
      q2_net_cents: breakdown ? breakdown.q2NetCents : null,
      effective_from: parsed.data.effectiveFrom,
    };

    if (parsed.data.scheduleId) {
      const { error } = await supabase
        .from("pay_schedules")
        .update(payload)
        .eq("id", parsed.data.scheduleId)
        .eq("user_id", user.id)
        .eq("plan_id", parsed.data.planId);

      if (error) {
        return { ok: false, message: "Não foi possível atualizar a regra de salário." };
      }

      revalidatePaymentRoutes();
      return {
        ok: true,
        message: `Salário "${parsed.data.name}" atualizado com sucesso.`,
      };
    }

    const { error } = await supabase.from("pay_schedules").insert({
      user_id: user.id,
      plan_id: parsed.data.planId,
      ...payload,
      is_active: true,
    });

    if (error) {
      return { ok: false, message: "Não foi possível salvar a regra de salário." };
    }

    revalidatePaymentRoutes();
    return {
      ok: true,
      message: `Salário "${parsed.data.name}" salvo com valor líquido calculado.`,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Erro ao salvar regra.",
    };
  }
}

export async function togglePayScheduleAction(
  scheduleId: string,
  isActive: boolean,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("pay_schedules")
    .update({ is_active: isActive })
    .eq("id", scheduleId)
    .eq("user_id", user.id);

  if (error) return { ok: false, message: "Erro ao atualizar regra." };
  revalidatePaymentRoutes();
  return {
    ok: true,
    message: isActive ? "Regra ativada." : "Regra pausada.",
  };
}

export async function deletePayScheduleAction(
  scheduleId: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("pay_schedules")
    .delete()
    .eq("id", scheduleId)
    .eq("user_id", user.id);

  if (error) return { ok: false, message: "Não foi possível remover a regra." };
  revalidatePaymentRoutes();
  return { ok: true, message: "Regra de pagamento removida." };
}

export async function createPayEventAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const adjustedDate = String(formData.get("adjustedDate") ?? "");
  const referenceMonth =
    String(formData.get("referenceMonth") ?? "").trim() ||
    adjustedDate.slice(0, 7);

  const eventType = String(formData.get("eventType") ?? "extra");
  const rawScheduleId = String(formData.get("payScheduleId") ?? "").trim();

  const parsed = payEventSchema.safeParse({
    planId: formData.get("planId"),
    payScheduleId: rawScheduleId || null,
    referenceMonth,
    eventType,
    label: formData.get("label"),
    adjustedDate,
    amountCents: eventType === "no_salary" ? "0" : (formData.get("amount") ?? "0"),
    status: formData.get("status") ?? "expected",
    notes: formData.get("notes") ?? "",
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
      message: "Revise os campos do evento de pagamento.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false, message: "Sessão expirada." };

    const { error } = await supabase.from("pay_events").insert({
      user_id: user.id,
      plan_id: parsed.data.planId,
      pay_schedule_id: parsed.data.payScheduleId ?? null,
      reference_month: parsed.data.referenceMonth,
      event_type: parsed.data.eventType,
      label: parsed.data.label,
      scheduled_date: parsed.data.adjustedDate,
      adjusted_date: parsed.data.adjustedDate,
      amount_cents: parsed.data.amountCents,
      status: parsed.data.status,
      notes: parsed.data.notes,
    });

    if (error) {
      return { ok: false, message: "Não foi possível registrar o evento." };
    }

    revalidatePaymentRoutes();
    return { ok: true, message: `Evento "${parsed.data.label}" registrado.` };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Erro ao salvar evento.",
    };
  }
}

export async function togglePayEventStatusAction(
  eventId: string,
  status: "expected" | "received",
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("pay_events")
    .update({ status })
    .eq("id", eventId)
    .eq("user_id", user.id);

  if (error) return { ok: false, message: "Erro ao atualizar status." };
  revalidatePaymentRoutes();
  return { ok: true, message: "Status do pagamento atualizado." };
}

export async function deletePayEventAction(eventId: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("pay_events")
    .delete()
    .eq("id", eventId)
    .eq("user_id", user.id);

  if (error) return { ok: false, message: "Erro ao excluir evento." };
  revalidatePaymentRoutes();
  return { ok: true, message: "Evento de pagamento removido." };
}

export async function createHolidayAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const rawPlanId = String(formData.get("planId") ?? "").trim();
  const parsed = holidaySchema.safeParse({
    planId: rawPlanId || null,
    date: formData.get("date"),
    name: formData.get("name"),
    scope: formData.get("scope") ?? "municipal",
    isRecurringAnnual: formData.get("isRecurringAnnual") === "on",
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados do feriado.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase.from("holidays").insert({
    user_id: user.id,
    plan_id: parsed.data.planId ?? null,
    date: parsed.data.date,
    name: parsed.data.name,
    scope: parsed.data.scope,
    is_recurring_annual: parsed.data.isRecurringAnnual,
  });

  if (error) return { ok: false, message: "Não foi possível salvar o feriado." };
  revalidatePaymentRoutes();
  return { ok: true, message: `Feriado "${parsed.data.name}" cadastrado.` };
}

export async function deleteHolidayAction(holidayId: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("holidays")
    .delete()
    .eq("id", holidayId)
    .eq("user_id", user.id);

  if (error) return { ok: false, message: "Erro ao remover feriado." };
  revalidatePaymentRoutes();
  return { ok: true, message: "Feriado removido." };
}
