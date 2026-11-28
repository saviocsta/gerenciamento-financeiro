"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  holidaySchema,
  payEventSchema,
  payScheduleSchema,
} from "@/lib/validators/etapa3";

function revalidatePaymentRoutes() {
  revalidatePath("/inicio");
  revalidatePath("/pagamentos");
  revalidatePath("/lancamentos");
}

export async function createPayScheduleAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = payScheduleSchema.safeParse({
    planId: formData.get("planId"),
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
    effectiveFrom: formData.get("effectiveFrom"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors, message: "Revise os dados do pagamento." };
  }

  const customDays = parsed.data.customDaysRaw
    .split(/[,;\s]+/)
    .map((v) => Number(v))
    .filter((v) => Number.isInteger(v) && v >= 1 && v <= 31);

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false, message: "Sessão expirada." };

    const { error } = await supabase.from("pay_schedules").insert({
      user_id: user.id,
      plan_id: parsed.data.planId,
      name: parsed.data.name,
      frequency: parsed.data.frequency,
      rule_type: parsed.data.ruleType,
      day_value: parsed.data.dayValue,
      second_day_value: parsed.data.secondDayValue,
      custom_days: customDays,
      count_saturday: parsed.data.countSaturday,
      anticipate_non_business_day: parsed.data.anticipateNonBusinessDay,
      postpone_if_saturday: parsed.data.postponeIfSaturday,
      default_amount_cents: parsed.data.defaultAmountCents,
      effective_from: parsed.data.effectiveFrom,
      is_active: true,
    });

    if (error) {
      return { ok: false, message: "Não foi possível salvar a regra de pagamento." };
    }

    revalidatePaymentRoutes();
    return { ok: true, message: `Regra "${parsed.data.name}" adicionada.` };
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
