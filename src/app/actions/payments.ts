"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/actions/auth";
import {
  calculateCltNetSalary,
  computeSalaryAdjustmentItem,
  parseCltLoansJson,
  type CltLoanItem,
  type CompanyDiscountItem,
  type SalaryAdjustmentItem,
} from "@/lib/finance/clt-salary";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import { addYearMonths } from "@/lib/finance/forecast";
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

export interface PayScheduleActionResult extends ActionResult {
  scheduleId?: string;
}

export async function createPayScheduleAction(
  _prevState: PayScheduleActionResult | null,
  formData: FormData,
): Promise<PayScheduleActionResult> {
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
    salaryAdjustmentsRaw: formData.get("salaryAdjustmentsRaw") ?? "[]",
    cltLoanTotalCents: formData.get("cltLoanTotal") ?? "0",
    cltLoanQ1Cents: formData.get("cltLoanQ1") ?? "0",
    cltLoanQ2Cents: formData.get("cltLoanQ2") ?? "0",
    cltLoanEndMonth: formData.get("cltLoanEndMonth") ?? "",
    referenceMonth: formData.get("referenceMonth") ?? "",
    q1AdvanceMode: formData.get("q1AdvanceMode") ?? "percent",
    q1AdvancePct: formData.get("q1AdvancePct") ?? "40",
    q1AdvanceFixedCents: formData.get("q1AdvanceFixed") ?? "",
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

  const isFixedQ1Mode =
    parsed.data.frequency === "biweekly" &&
    parsed.data.q1AdvanceMode === "fixed";

  if (isFixedQ1Mode && parsed.data.q1AdvanceFixedCents === null) {
    return {
      ok: false,
      fieldErrors: {
        q1AdvanceFixedCents: "Informe o valor exato da 1ª quinzena.",
      },
      message: "Informe o valor exato do adiantamento na 1ª quinzena.",
    };
  }

  const effectiveQ1AdvanceFixedCents = isFixedQ1Mode
    ? parsed.data.q1AdvanceFixedCents
    : null;

  const useCltCalc =
    parsed.data.isClt ||
    companyDiscounts.length > 0 ||
    hasAnyLoan ||
    parsed.data.grossAmountCents !== null ||
    parsed.data.frequency === "biweekly";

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
        q1AdvanceFixedCents: effectiveQ1AdvanceFixedCents,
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

  const salaryAdjustments: SalaryAdjustmentItem[] = [];
  try {
    const rawAdj = JSON.parse(parsed.data.salaryAdjustmentsRaw);
    if (Array.isArray(rawAdj)) {
      for (let idx = 0; idx < rawAdj.length && salaryAdjustments.length < 30; idx += 1) {
        const item = rawAdj[idx];
        if (!item || typeof item !== "object") continue;
        const obj = item as Record<string, unknown>;
        const effectiveMonth =
          typeof obj.effectiveMonth === "string" &&
          /^\d{4}-\d{2}$/.test(obj.effectiveMonth.trim())
            ? obj.effectiveMonth.trim()
            : null;
        const adjGrossCents =
          typeof obj.grossSalaryCents === "number" &&
          Number.isSafeInteger(obj.grossSalaryCents) &&
          obj.grossSalaryCents > 0
            ? obj.grossSalaryCents
            : 0;
        if (!effectiveMonth || adjGrossCents <= 0) continue;
        salaryAdjustments.push(
          computeSalaryAdjustmentItem({
            id:
              typeof obj.id === "string" && obj.id.trim()
                ? obj.id.trim()
                : `adj-${idx + 1}`,
            label:
              typeof obj.label === "string" && obj.label.trim()
                ? obj.label.trim()
                : "Aumento de salário",
            effectiveMonth,
            grossSalaryCents: adjGrossCents,
            isClt: parsed.data.isClt,
            dependentsCount: parsed.data.dependentsCount,
            companyDiscounts,
            frequency: parsed.data.frequency,
            q1AdvancePct: parsed.data.q1AdvancePct,
            q1AdvanceFixedCents: effectiveQ1AdvanceFixedCents,
          }),
        );
      }
      salaryAdjustments.sort((a, b) =>
        a.effectiveMonth.localeCompare(b.effectiveMonth),
      );
    }
  } catch {
    // ignora JSON inválido
  }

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
      salary_adjustments: salaryAdjustments as unknown as Json,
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
        scheduleId: parsed.data.scheduleId,
        message: `Salário "${parsed.data.name}" atualizado com sucesso.`,
      };
    }

    const { data: inserted, error } = await supabase
      .from("pay_schedules")
      .insert({
        user_id: user.id,
        plan_id: parsed.data.planId,
        ...payload,
        is_active: true,
      })
      .select("id")
      .single();

    if (error) {
      return { ok: false, message: "Não foi possível salvar a regra de salário." };
    }

    revalidatePaymentRoutes();
    return {
      ok: true,
      scheduleId: inserted?.id,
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
    skipNextMonthSalary: formData.get("skipNextMonthSalary") === "on",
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

    let extraNotice = "";
    if (
      parsed.data.eventType === "vacation" &&
      parsed.data.skipNextMonthSalary
    ) {
      const nextMonth = addYearMonths(parsed.data.referenceMonth, 1);
      const refBr = parsed.data.referenceMonth.split("-").reverse().join("/");
      const nextBr = nextMonth.split("-").reverse().join("/");

      // Evita duplicar "no_salary" se já houver um para o mesmo mês e regra
      let existingQuery = supabase
        .from("pay_events")
        .select("id")
        .eq("user_id", user.id)
        .eq("plan_id", parsed.data.planId)
        .eq("reference_month", nextMonth)
        .eq("event_type", "no_salary");

      if (parsed.data.payScheduleId) {
        existingQuery = existingQuery.eq(
          "pay_schedule_id",
          parsed.data.payScheduleId,
        );
      } else {
        existingQuery = existingQuery.is("pay_schedule_id", null);
      }

      const { data: existingNoSalary } = await existingQuery.limit(1);

      if (!existingNoSalary || existingNoSalary.length === 0) {
        await supabase.from("pay_events").insert({
          user_id: user.id,
          plan_id: parsed.data.planId,
          pay_schedule_id: parsed.data.payScheduleId ?? null,
          reference_month: nextMonth,
          event_type: "no_salary",
          label: `Sem salário (férias recebidas em ${refBr})`,
          scheduled_date: `${nextMonth}-01`,
          adjusted_date: `${nextMonth}-01`,
          amount_cents: 0,
          status: "expected",
          notes: `Gerado automaticamente pela regra de férias ("${parsed.data.label}").`,
        });
      }
      extraNotice = ` O salário de ${nextBr} foi zerado automaticamente (regra de férias).`;
    }

    revalidatePaymentRoutes();
    return {
      ok: true,
      message: `Evento "${parsed.data.label}" registrado.${extraNotice}`,
    };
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
