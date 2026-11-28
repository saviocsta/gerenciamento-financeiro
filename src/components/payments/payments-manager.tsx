"use client";

import {
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CircleDashed,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import type { ActionResult } from "@/app/actions/auth";
import {
  createHolidayAction,
  createPayEventAction,
  createPayScheduleAction,
  deleteHolidayAction,
  deletePayEventAction,
  deletePayScheduleAction,
  togglePayEventStatusAction,
  togglePayScheduleAction,
} from "@/app/actions/payments";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  generatePayDatesForMonth,
  getBrazilianNationalHolidays,
  type HolidayEntry,
} from "@/lib/finance/business-days";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { formatCentsToBrl } from "@/lib/finance/money";
import type { PayCycleSummary } from "@/lib/finance/pay-cycles";
import type {
  HolidayRow,
  PayEventRow,
  PayScheduleRow,
} from "@/lib/supabase/types";

interface PaymentsManagerProps {
  planId: string;
  todayIso: string;
  cycleSummary: PayCycleSummary;
  schedules: PayScheduleRow[];
  payEvents: PayEventRow[];
  holidays: HolidayRow[];
}

const FREQUENCY_LABELS: Record<PayScheduleRow["frequency"], string> = {
  monthly: "Mensal",
  biweekly: "Quinzenal",
  weekly: "Semanal",
  custom: "Personalizado",
};

const EVENT_TYPE_LABELS: Record<PayEventRow["event_type"], string> = {
  salary: "Ajuste de salário",
  thirteenth: "13º salário",
  vacation: "Férias",
  fgts_birthday: "Saque-aniversário",
  extra: "Renda extra",
  no_salary: "Mês sem salário",
};

export function PaymentsManager({
  planId,
  todayIso,
  cycleSummary,
  schedules,
  payEvents,
  holidays,
}: PaymentsManagerProps) {
  const [frequency, setFrequency] =
    useState<PayScheduleRow["frequency"]>("monthly");
  const [ruleType, setRuleType] =
    useState<PayScheduleRow["rule_type"]>("nth_business_day");
  const [eventType, setEventType] =
    useState<PayEventRow["event_type"]>("extra");

  const [notice, setNotice] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);
  const [isMutating, startMutation] = useTransition();

  const [scheduleState, scheduleAction, isSavingSchedule] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await createPayScheduleAction(prev, fd);
    if (res.message) {
      setNotice({ variant: res.ok ? "success" : "error", text: res.message });
    }
    return res;
  }, null);

  const [, eventAction, isSavingEvent] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await createPayEventAction(prev, fd);
    if (res.message) {
      setNotice({ variant: res.ok ? "success" : "error", text: res.message });
    }
    return res;
  }, null);

  const [, holidayAction, isSavingHoliday] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await createHolidayAction(prev, fd);
    if (res.message) {
      setNotice({ variant: res.ok ? "success" : "error", text: res.message });
    }
    return res;
  }, null);

  const currentYear = Number(todayIso.slice(0, 4));
  const currentMonth = Number(todayIso.slice(5, 7));
  const nationalHolidays = getBrazilianNationalHolidays(currentYear);
  const customHolidayEntries: HolidayEntry[] = holidays.map((h) => ({
    date: h.date,
    name: h.name,
    scope: h.scope,
    isRecurringAnnual: h.is_recurring_annual,
  }));

  function runAction(fn: () => Promise<ActionResult>) {
    setNotice(null);
    startMutation(async () => {
      const result = await fn();
      if (result.message) {
        setNotice({
          variant: result.ok ? "success" : "error",
          text: result.message,
        });
      }
    });
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
          Salário mensal, datas de recebimento e rendas extras
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--fg)]">
          Salário e Renda
        </h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Cadastre aqui o salário que você ganha por mês, a data de recebimento
          (dias úteis e feriados), 13º salário, férias e rendas extras.
        </p>
      </div>

      {notice && <Alert variant={notice.variant}>{notice.text}</Alert>}

      {/* VISÃO ENTRE PAGAMENTOS */}
      <section
        aria-label="Visão entre pagamentos"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              Visão entre pagamentos (ciclo atual)
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-[var(--fg)] tabular-nums">
              {formatIsoDateBr(cycleSummary.cycleStartDate)} até{" "}
              {formatIsoDateBr(cycleSummary.cycleEndDate)}
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-muted)] px-3 py-1 text-xs font-semibold text-[var(--fg)] tabular-nums">
            <CalendarClock className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            Próximo pagamento: {formatIsoDateBr(cycleSummary.nextPayDate)} (
            {cycleSummary.remainingDays} dia
            {cycleSummary.remainingDays === 1 ? "" : "s"} restante
            {cycleSummary.remainingDays === 1 ? "" : "s"})
          </span>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl bg-[var(--bg)] p-4">
            <p className="text-xs font-medium text-[var(--fg-muted)]">
              Saldo inicial
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums text-[var(--fg)]">
              {formatCentsToBrl(cycleSummary.openingBalanceCents)}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg)] p-4">
            <p className="text-xs font-medium text-[var(--fg-muted)]">
              Entradas
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums text-[var(--success)]">
              +{formatCentsToBrl(cycleSummary.totalInflowsCents)}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg)] p-4">
            <p className="text-xs font-medium text-[var(--fg-muted)]">Saídas</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-[var(--danger)]">
              -{formatCentsToBrl(cycleSummary.totalOutflowsCents)}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg)] p-4">
            <p className="text-xs font-medium text-[var(--fg-muted)]">
              Sobra prevista
            </p>
            <p
              className={`mt-1 text-lg font-bold tabular-nums ${
                cycleSummary.remainingCents < 0
                  ? "text-[var(--danger)]"
                  : "text-[var(--fg)]"
              }`}
            >
              {formatCentsToBrl(cycleSummary.remainingCents)}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 p-4">
            <p className="text-xs font-semibold text-[var(--accent)]">
              Disponível por dia
            </p>
            <p
              className={`mt-1 text-xl font-extrabold tabular-nums ${
                cycleSummary.availablePerDayCents < 0
                  ? "text-[var(--danger)]"
                  : "text-[var(--fg)]"
              }`}
            >
              {formatCentsToBrl(cycleSummary.availablePerDayCents)}
            </p>
          </div>
        </div>
      </section>

      {/* REGRAS DE PAGAMENTO */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
          <h2 className="text-base font-bold text-[var(--fg)]">
            Nova regra de pagamento
          </h2>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            Configure salário mensal, quinzenal, semanal ou dias personalizados
            com cálculo automático de dias úteis e feriados.
          </p>

          <form action={scheduleAction} className="mt-4 space-y-4">
            <input type="hidden" name="planId" value={planId} />

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                name="name"
                label="Nome"
                placeholder="Ex.: Salário CLT, Pró-labore"
                required
                error={scheduleState?.fieldErrors?.name}
              />
              <Input
                name="defaultAmount"
                label="Valor padrão (R$)"
                placeholder="4.500,00"
                required
                error={scheduleState?.fieldErrors?.defaultAmountCents}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="pay-frequency"
                  className="block text-sm font-medium text-[var(--fg)]"
                >
                  Frequência
                </label>
                <select
                  id="pay-frequency"
                  name="frequency"
                  value={frequency}
                  onChange={(e) =>
                    setFrequency(e.target.value as PayScheduleRow["frequency"])
                  }
                  className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--fg)]"
                >
                  <option value="monthly">Mensal</option>
                  <option value="biweekly">Quinzenal</option>
                  <option value="weekly">Semanal</option>
                  <option value="custom">Personalizado</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pay-rule-type"
                  className="block text-sm font-medium text-[var(--fg)]"
                >
                  Regra de data
                </label>
                <select
                  id="pay-rule-type"
                  name="ruleType"
                  value={ruleType}
                  onChange={(e) =>
                    setRuleType(e.target.value as PayScheduleRow["rule_type"])
                  }
                  className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--fg)]"
                >
                  <option value="nth_business_day">N-ésimo dia útil</option>
                  <option value="fixed_day">Dia fixo do mês</option>
                  <option value="custom_dates">Datas personalizadas</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                name="dayValue"
                type="number"
                min={1}
                max={31}
                defaultValue={5}
                label={
                  ruleType === "nth_business_day"
                    ? "Qual dia útil? (ex.: 5)"
                    : "Dia principal (1 a 31)"
                }
                required
              />

              {frequency === "biweekly" ? (
                <Input
                  name="secondDayValue"
                  type="number"
                  min={1}
                  max={31}
                  defaultValue={20}
                  label="Segundo dia (quinzenal)"
                />
              ) : frequency === "custom" ? (
                <Input
                  name="customDaysRaw"
                  label="Dias do mês (separados por vírgula)"
                  placeholder="5, 15, 25"
                />
              ) : (
                <Input
                  name="effectiveFrom"
                  type="date"
                  defaultValue={todayIso}
                  label="Válido a partir de"
                  required
                />
              )}
            </div>

            {(frequency === "biweekly" || frequency === "custom") && (
              <Input
                name="effectiveFrom"
                type="date"
                defaultValue={todayIso}
                label="Válido a partir de"
                required
              />
            )}

            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  name="countSaturday"
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>Contar sábado como dia útil</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  name="anticipateNonBusinessDay"
                  defaultChecked
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>Antecipar se cair em feriado ou fim de semana</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  name="postponeIfSaturday"
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>Adiar para o próximo dia útil se cair no sábado</span>
              </label>
            </div>

            <Button type="submit" fullWidth loading={isSavingSchedule}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Salvar regra de pagamento
            </Button>
          </form>
        </section>

        {/* LISTA DE REGRAS CADASTRADAS */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
          <h2 className="text-base font-bold text-[var(--fg)]">
            Regras cadastradas ({schedules.length})
          </h2>

          {schedules.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--fg-muted)]">
              Nenhuma regra de salário cadastrada neste planejamento. Adicione
              ao lado para ativar o cálculo automático de ciclos.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {schedules.map((sched) => {
                const previewDates = generatePayDatesForMonth(
                  {
                    frequency: sched.frequency,
                    ruleType: sched.rule_type,
                    dayValue: sched.day_value,
                    secondDayValue: sched.second_day_value,
                    customDays: sched.custom_days,
                    countSaturday: sched.count_saturday,
                    anticipateNonBusinessDay: sched.anticipate_non_business_day,
                    postponeIfSaturday: sched.postpone_if_saturday,
                    effectiveFrom: sched.effective_from,
                    effectiveTo: sched.effective_to,
                  },
                  currentYear,
                  currentMonth,
                  customHolidayEntries,
                );

                return (
                  <li
                    key={sched.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-[var(--fg)]">
                            {sched.name}
                          </h3>
                          <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fg-muted)]">
                            {FREQUENCY_LABELS[sched.frequency]}
                          </span>
                          {!sched.is_active && (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                              Pausada
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-bold tabular-nums text-[var(--success)]">
                          {formatCentsToBrl(sched.default_amount_cents)}
                        </p>
                        <p className="mt-1 text-xs text-[var(--fg-muted)]">
                          {sched.rule_type === "nth_business_day"
                            ? `${sched.day_value}º dia útil${sched.count_saturday ? " (com sábado)" : " (sem sábado)"}`
                            : `Dia ${sched.day_value}${sched.second_day_value ? ` e ${sched.second_day_value}` : ""}`}
                          {sched.postpone_if_saturday
                            ? " · Adia se sábado"
                            : sched.anticipate_non_business_day
                              ? " · Antecipa não útil"
                              : ""}
                        </p>
                        {previewDates.length > 0 && (
                          <p className="mt-1 text-xs font-medium text-[var(--accent)] tabular-nums">
                            Neste mês:{" "}
                            {previewDates
                              .map((d) => formatIsoDateBr(d.adjustedDate))
                              .join(", ")}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isMutating}
                          aria-label={
                            sched.is_active ? "Pausar regra" : "Ativar regra"
                          }
                          onClick={() =>
                            runAction(() =>
                              togglePayScheduleAction(
                                sched.id,
                                !sched.is_active,
                              ),
                            )
                          }
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                        >
                          {sched.is_active ? (
                            <Pause className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Play className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isMutating}
                          aria-label={`Remover regra ${sched.name}`}
                          onClick={() =>
                            runAction(() => deletePayScheduleAction(sched.id))
                          }
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--danger)] hover:bg-[var(--surface-muted)]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* AJUSTES POR MÊS, 13º, FÉRIAS, SAQUE-ANIVERSÁRIO, RENDA EXTRA, MÊS SEM SALÁRIO */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--fg)]">
              Ajustes mensais e rendas especiais
            </h2>
          </div>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            Registre 13º, férias, saque-aniversário, renda extra, alteração de
            salário em um mês específico ou marque um mês sem salário.
          </p>

          <form action={eventAction} className="mt-4 space-y-4">
            <input type="hidden" name="planId" value={planId} />

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="event-type"
                  className="block text-sm font-medium text-[var(--fg)]"
                >
                  Tipo de evento
                </label>
                <select
                  id="event-type"
                  name="eventType"
                  value={eventType}
                  onChange={(e) =>
                    setEventType(e.target.value as PayEventRow["event_type"])
                  }
                  className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--fg)]"
                >
                  <option value="extra">Renda extra</option>
                  <option value="thirteenth">13º salário</option>
                  <option value="vacation">Férias</option>
                  <option value="fgts_birthday">Saque-aniversário</option>
                  <option value="salary">Ajuste de salário no mês</option>
                  <option value="no_salary">Mês sem salário</option>
                </select>
              </div>

              <Input
                name="label"
                label="Descrição"
                placeholder="Ex.: 1ª parcela do 13º, Freelance"
                required
              />
            </div>

            {schedules.length > 0 &&
              (eventType === "salary" || eventType === "no_salary") && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="event-schedule-id"
                    className="block text-sm font-medium text-[var(--fg)]"
                  >
                    Regra de salário afetada (opcional)
                  </label>
                  <select
                    id="event-schedule-id"
                    name="payScheduleId"
                    className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--fg)]"
                  >
                    <option value="">Todas as regras do mês</option>
                    {schedules.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                name="adjustedDate"
                type="date"
                defaultValue={todayIso}
                label="Data do pagamento"
                required
              />
              {eventType !== "no_salary" && (
                <Input
                  name="amount"
                  label="Valor (R$)"
                  placeholder="1.200,00"
                  required
                />
              )}
            </div>

            <Input
              name="notes"
              label="Observação (opcional)"
              placeholder="Detalhes do recebimento"
            />

            <Button type="submit" fullWidth loading={isSavingEvent}>
              Registrar evento de pagamento
            </Button>
          </form>
        </section>

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
          <h2 className="text-base font-bold text-[var(--fg)]">
            Eventos e ajustes registrados ({payEvents.length})
          </h2>

          {payEvents.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--fg-muted)]">
              Nenhum ajuste mensal ou renda extra registrado ainda.
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {payEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-bold text-[var(--fg)]">
                        {ev.label}
                      </span>
                      <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fg-muted)]">
                        {EVENT_TYPE_LABELS[ev.event_type]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs tabular-nums text-[var(--fg-muted)]">
                      {formatIsoDateBr(ev.adjusted_date)} ·{" "}
                      {ev.event_type === "no_salary"
                        ? "Sem recebimento neste mês"
                        : formatCentsToBrl(ev.amount_cents)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {ev.event_type !== "no_salary" && (
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() =>
                          runAction(() =>
                            togglePayEventStatusAction(
                              ev.id,
                              ev.status === "received"
                                ? "expected"
                                : "received",
                            ),
                          )
                        }
                        className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
                          ev.status === "received"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "border border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)]"
                        }`}
                      >
                        {ev.status === "received" ? (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <CircleDashed className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {ev.status === "received" ? "Recebido" : "Previsto"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isMutating}
                      aria-label={`Excluir evento ${ev.label}`}
                      onClick={() =>
                        runAction(() => deletePayEventAction(ev.id))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--danger)] hover:bg-[var(--surface-muted)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* FERIADOS NACIONAIS E LOCAIS */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[var(--fg)]">
            Feriados nacionais ({currentYear}) e feriados locais
          </h2>
        </div>

        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
              Cadastrar feriado estadual ou municipal
            </p>
            <form action={holidayAction} className="space-y-3">
              <input type="hidden" name="planId" value={planId} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  name="name"
                  label="Nome do feriado"
                  placeholder="Ex.: Aniversário da cidade"
                  required
                />
                <Input
                  name="date"
                  type="date"
                  defaultValue={todayIso}
                  label="Data"
                  required
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <select
                  name="scope"
                  defaultValue="municipal"
                  aria-label="Abrangência do feriado"
                  className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                >
                  <option value="municipal">Municipal</option>
                  <option value="state">Estadual</option>
                  <option value="custom">Personalizado</option>
                </select>
                <label className="flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    name="isRecurringAnnual"
                    defaultChecked
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  Repete todo ano
                </label>
                <Button type="submit" loading={isSavingHoliday}>
                  Adicionar feriado
                </Button>
              </div>
            </form>

            {holidays.length > 0 && (
              <ul className="mt-4 space-y-2">
                {holidays.map((h) => (
                  <li
                    key={h.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-xs"
                  >
                    <span>
                      <strong className="tabular-nums text-[var(--fg)]">
                        {formatIsoDateBr(h.date)}
                      </strong>{" "}
                      — {h.name}{" "}
                      {h.is_recurring_annual && (
                        <span className="text-[var(--fg-muted)]">(anual)</span>
                      )}
                    </span>
                    <button
                      type="button"
                      disabled={isMutating}
                      aria-label={`Remover feriado ${h.name}`}
                      onClick={() =>
                        runAction(() => deleteHolidayAction(h.id))
                      }
                      className="text-[var(--danger)] hover:underline"
                    >
                      Remover
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
              Feriados nacionais automáticos ({nationalHolidays.length})
            </p>
            <ul className="grid max-h-64 gap-1.5 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs sm:grid-cols-2">
              {nationalHolidays.map((h) => (
                <li key={`${h.date}-${h.name}`} className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-[var(--accent)]">
                    {formatIsoDateBr(h.date).slice(0, 5)}
                  </span>
                  <span className="truncate text-[var(--fg)]">{h.name}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
