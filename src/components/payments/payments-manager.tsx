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
import { useActionState, useMemo, useState, useTransition } from "react";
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
import {
  calculateCltNetSalary,
  type CompanyDiscountItem,
} from "@/lib/finance/clt-salary";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { addYearMonths } from "@/lib/finance/forecast";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/finance/money";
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

  // Estado da calculadora CLT (Salário Bruto -> Descontos -> Líquido)
  const [grossInput, setGrossInput] = useState("3.500,00");
  const [isClt, setIsClt] = useState(true);
  const [dependentsCount, setDependentsCount] = useState(0);
  const [companyDiscounts, setCompanyDiscounts] = useState<CompanyDiscountItem[]>(
    [],
  );
  const [newDiscountLabel, setNewDiscountLabel] = useState("");
  const [newDiscountAmount, setNewDiscountAmount] = useState("");
  const [hasCltLoan, setHasCltLoan] = useState(false);
  const [cltLoanTotalInput, setCltLoanTotalInput] = useState("");
  const [cltLoanQ1Input, setCltLoanQ1Input] = useState("");
  const [cltLoanQ2Input, setCltLoanQ2Input] = useState("");
  const [cltLoanEndMonth, setCltLoanEndMonth] = useState("");
  const [cltLoanInstallmentsHelper, setCltLoanInstallmentsHelper] = useState("");
  const [q1AdvancePct, setQ1AdvancePct] = useState(40);

  const safeParseCents = (raw: string): number => {
    if (!raw.trim()) return 0;
    try {
      return Math.max(0, parseBrlToCents(raw));
    } catch {
      return 0;
    }
  };

  const cltPreview = useMemo(() => {
    const grossCents = safeParseCents(grossInput);
    return calculateCltNetSalary({
      grossSalaryCents: grossCents,
      isClt,
      dependentsCount,
      companyDiscounts,
      hasCltLoan,
      cltLoanTotalCents: safeParseCents(cltLoanTotalInput),
      frequency,
      cltLoanQ1Cents: safeParseCents(cltLoanQ1Input),
      cltLoanQ2Cents: safeParseCents(cltLoanQ2Input),
      q1AdvancePct,
    });
  }, [
    grossInput,
    isClt,
    dependentsCount,
    companyDiscounts,
    hasCltLoan,
    cltLoanTotalInput,
    frequency,
    cltLoanQ1Input,
    cltLoanQ2Input,
    q1AdvancePct,
  ]);

  function addCompanyDiscount(label: string, amountCents: number) {
    if (!label.trim() || amountCents <= 0) return;
    setCompanyDiscounts((prev) => [
      ...prev,
      { label: label.trim().slice(0, 80), amountCents },
    ]);
  }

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
            Cadastrar salário mensal (Bruto → Líquido CLT)
          </h2>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            Informe seu salário bruto, descontos CLT obrigatórios, descontos
            opcionais da empresa e eventual empréstimo consignado. O valor
            líquido entra automaticamente no seu saldo todo mês.
          </p>

          <form action={scheduleAction} className="mt-4 space-y-4">
            <input type="hidden" name="planId" value={planId} />
            <input
              type="hidden"
              name="defaultAmount"
              value={(cltPreview.netMonthlyCents / 100)
                .toFixed(2)
                .replace(".", ",")}
            />
            <input
              type="hidden"
              name="companyDiscountsRaw"
              value={JSON.stringify(companyDiscounts)}
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                name="name"
                label="Nome da renda"
                defaultValue="Salário CLT"
                placeholder="Ex.: Salário CLT, Pró-labore"
                required
                error={scheduleState?.fieldErrors?.name}
              />
              <Input
                name="grossAmount"
                label="Salário bruto mensal (R$)"
                value={grossInput}
                onChange={(e) => setGrossInput(e.target.value)}
                placeholder="3.500,00"
                required
                error={scheduleState?.fieldErrors?.defaultAmountCents}
              />
            </div>

            {/* DESCONTOS OBRIGATÓRIOS CLT */}
            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[var(--fg)]">
                  <input
                    type="checkbox"
                    name="isClt"
                    checked={isClt}
                    onChange={(e) => setIsClt(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  <span>Calcular descontos obrigatórios CLT (INSS + IRRF)</span>
                </label>

                {isClt && (
                  <label className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
                    Dependentes:
                    <input
                      type="number"
                      name="dependentsCount"
                      min={0}
                      max={20}
                      value={dependentsCount}
                      onChange={(e) =>
                        setDependentsCount(
                          Math.max(0, Math.min(20, Number(e.target.value) || 0)),
                        )
                      }
                      className="h-8 w-14 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-center text-xs text-[var(--fg)]"
                    />
                  </label>
                )}
              </div>

              {/* DESCONTOS OPCIONAIS DA EMPRESA */}
              <div className="border-t border-[var(--border)] pt-3">
                <p className="text-xs font-semibold text-[var(--fg)]">
                  A empresa desconta mais alguma coisa? (opcional)
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                  Ex.: Vale-Transporte, Plano de Saúde, Vale-Refeição, Convênio
                  Farmácia, Odontológico.
                </p>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const vt6 = Math.round(cltPreview.grossSalaryCents * 0.06);
                      if (vt6 > 0) addCompanyDiscount("Vale-Transporte (6%)", vt6);
                    }}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--fg)] hover:border-[var(--accent)]"
                  >
                    + Vale-Transporte (6%)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewDiscountLabel("Plano de Saúde");
                      setNewDiscountAmount("150,00");
                    }}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--fg)] hover:border-[var(--accent)]"
                  >
                    + Plano de Saúde
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewDiscountLabel("Vale-Refeição / Alimentação");
                      setNewDiscountAmount("50,00");
                    }}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--fg)] hover:border-[var(--accent)]"
                  >
                    + Vale-Refeição
                  </button>
                </div>

                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={newDiscountLabel}
                    onChange={(e) => setNewDiscountLabel(e.target.value)}
                    placeholder="Nome do desconto (ex.: Plano de Saúde)"
                    className="min-h-9 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--fg)]"
                  />
                  <input
                    type="text"
                    value={newDiscountAmount}
                    onChange={(e) => setNewDiscountAmount(e.target.value)}
                    placeholder="Valor (ex.: 120,00)"
                    className="min-h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs tabular-nums text-[var(--fg)] sm:w-28"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const cents = safeParseCents(newDiscountAmount);
                      if (newDiscountLabel.trim() && cents > 0) {
                        addCompanyDiscount(newDiscountLabel, cents);
                        setNewDiscountLabel("");
                        setNewDiscountAmount("");
                      }
                    }}
                    className="min-h-9 px-3 text-xs"
                  >
                    Adicionar
                  </Button>
                </div>

                {companyDiscounts.length > 0 && (
                  <ul className="mt-2.5 space-y-1.5">
                    {companyDiscounts.map((item, idx) => (
                      <li
                        key={`${item.label}-${idx}`}
                        className="flex items-center justify-between rounded-lg bg-[var(--surface)] px-3 py-1.5 text-xs"
                      >
                        <span className="text-[var(--fg)]">{item.label}</span>
                        <span className="flex items-center gap-2">
                          <span className="font-semibold tabular-nums text-[var(--danger)]">
                            -{formatCentsToBrl(item.amountCents)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remover ${item.label}`}
                            onClick={() =>
                              setCompanyDiscounts((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            className="text-[var(--fg-muted)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* EMPRÉSTIMO CONSIGNADO CLT */}
              <div className="border-t border-[var(--border)] pt-3">
                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[var(--fg)]">
                  <input
                    type="checkbox"
                    name="hasCltLoan"
                    checked={hasCltLoan}
                    onChange={(e) => setHasCltLoan(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  <span>
                    Tenho empréstimo CLT já descontado direto no salário
                  </span>
                </label>

                {hasCltLoan && (
                  <div className="mt-3 space-y-2.5">
                    {frequency === "biweekly" ? (
                      <>
                        <p className="text-[11px] text-[var(--fg-muted)]">
                          Como você recebe por quinzena, informe quanto é
                          descontado na 1ª quinzena e quanto na 2ª quinzena:
                        </p>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <Input
                            name="cltLoanQ1"
                            label="Desconto na 1ª quinzena (R$)"
                            value={cltLoanQ1Input}
                            onChange={(e) => setCltLoanQ1Input(e.target.value)}
                            placeholder="0,00"
                          />
                          <Input
                            name="cltLoanQ2"
                            label="Desconto na 2ª quinzena (R$)"
                            value={cltLoanQ2Input}
                            onChange={(e) => setCltLoanQ2Input(e.target.value)}
                            placeholder="193,00"
                          />
                        </div>
                      </>
                    ) : (
                      <Input
                        name="cltLoanTotal"
                        label="Valor descontado por mês no salário (R$)"
                        value={cltLoanTotalInput}
                        onChange={(e) => setCltLoanTotalInput(e.target.value)}
                        placeholder="193,00"
                      />
                    )}

                    <div className="grid gap-2.5 border-t border-[var(--border)] pt-2.5 sm:grid-cols-2">
                      <Input
                        name="cltLoanEndMonth"
                        type="month"
                        label="Até qual mês/ano o empréstimo acaba?"
                        value={cltLoanEndMonth}
                        onChange={(e) => {
                          setCltLoanEndMonth(e.target.value);
                          setCltLoanInstallmentsHelper("");
                        }}
                      />
                      <Input
                        name="cltLoanInstallmentsHelper"
                        type="number"
                        min={1}
                        max={120}
                        label="Ou quantas parcelas faltam?"
                        value={cltLoanInstallmentsHelper}
                        placeholder="Ex.: 18"
                        onChange={(e) => {
                          const raw = e.target.value;
                          setCltLoanInstallmentsHelper(raw);
                          const n = Number(raw);
                          if (Number.isInteger(n) && n >= 1 && n <= 120) {
                            setCltLoanEndMonth(
                              addYearMonths(todayIso.slice(0, 7), n - 1),
                            );
                          }
                        }}
                      />
                    </div>
                    <p className="text-[11px] text-[var(--fg-muted)]">
                      Após o mês final informado, o desconto do empréstimo para
                      automaticamente nas previsões e nos próximos meses.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* RESUMO AO VIVO DO SALÁRIO LÍQUIDO */}
            <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 p-4 text-xs">
              <p className="font-bold uppercase tracking-wider text-[var(--accent)]">
                Demonstrativo automático do salário líquido
              </p>
              <div className="mt-2.5 space-y-1 tabular-nums">
                <div className="flex justify-between text-[var(--fg)]">
                  <span>Salário bruto</span>
                  <span className="font-semibold">
                    {formatCentsToBrl(cltPreview.grossSalaryCents)}
                  </span>
                </div>
                {isClt && (
                  <>
                    <div className="flex justify-between text-[var(--fg-muted)]">
                      <span>(-) INSS progressivo CLT</span>
                      <span className="text-[var(--danger)]">
                        -{formatCentsToBrl(cltPreview.inssCents)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[var(--fg-muted)]">
                      <span>
                        (-) IRRF CLT
                        {cltPreview.irrfCents === 0
                          ? " (isento)"
                          : cltPreview.irrfUsedSimplified
                            ? " (desconto simplificado)"
                            : ""}
                      </span>
                      <span className="text-[var(--danger)]">
                        -{formatCentsToBrl(cltPreview.irrfCents)}
                      </span>
                    </div>
                  </>
                )}
                {cltPreview.companyDiscountsTotalCents > 0 && (
                  <div className="flex justify-between text-[var(--fg-muted)]">
                    <span>(-) Outros descontos da empresa</span>
                    <span className="text-[var(--danger)]">
                      -{formatCentsToBrl(cltPreview.companyDiscountsTotalCents)}
                    </span>
                  </div>
                )}
                {cltPreview.cltLoanTotalCents > 0 && (
                  <div className="flex justify-between text-[var(--fg-muted)]">
                    <span>(-) Empréstimo CLT em folha</span>
                    <span className="text-[var(--danger)]">
                      -{formatCentsToBrl(cltPreview.cltLoanTotalCents)}
                    </span>
                  </div>
                )}
                <div className="mt-2 flex items-baseline justify-between border-t border-[var(--accent)]/30 pt-2 text-sm font-extrabold text-[var(--fg)]">
                  <span>Salário líquido disponível/mês</span>
                  <span className="text-base text-[var(--success)]">
                    {formatCentsToBrl(cltPreview.netMonthlyCents)}
                  </span>
                </div>
                {hasCltLoan &&
                  cltPreview.cltLoanTotalCents > 0 &&
                  cltLoanEndMonth && (
                    <p className="mt-1.5 rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-[11px] text-[var(--fg)]">
                      Após <strong>{cltLoanEndMonth.split("-").reverse().join("/")}</strong>{" "}
                      (fim do empréstimo), seu líquido sobe automaticamente para{" "}
                      <strong className="text-[var(--success)]">
                        {formatCentsToBrl(
                          cltPreview.netMonthlyCents +
                            cltPreview.cltLoanTotalCents,
                        )}
                      </strong>
                      /mês.
                    </p>
                  )}
                {frequency === "biweekly" &&
                  cltPreview.q1NetCents !== null &&
                  cltPreview.q2NetCents !== null && (
                    <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[var(--accent)]/20 pt-2 text-[11px]">
                      <div className="rounded-lg bg-[var(--surface)] px-2.5 py-1.5">
                        <span className="block text-[var(--fg-muted)]">
                          1ª quinzena líquida
                        </span>
                        <strong className="text-xs text-[var(--success)]">
                          {formatCentsToBrl(cltPreview.q1NetCents)}
                        </strong>
                      </div>
                      <div className="rounded-lg bg-[var(--surface)] px-2.5 py-1.5">
                        <span className="block text-[var(--fg-muted)]">
                          2ª quinzena líquida
                        </span>
                        <strong className="text-xs text-[var(--success)]">
                          {formatCentsToBrl(cltPreview.q2NetCents)}
                        </strong>
                      </div>
                    </div>
                  )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="pay-frequency"
                  className="block text-sm font-medium text-[var(--fg)]"
                >
                  Como você recebe?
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
                  <option value="monthly">Mensal (1x por mês)</option>
                  <option value="biweekly">Quinzenal (1ª e 2ª quinzena)</option>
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

            {frequency === "biweekly" && (
              <div className="space-y-1.5">
                <label
                  htmlFor="q1-advance-pct"
                  className="block text-xs font-medium text-[var(--fg-muted)]"
                >
                  Percentual do adiantamento na 1ª quinzena (padrão CLT: 40% do
                  bruto)
                </label>
                <select
                  id="q1-advance-pct"
                  name="q1AdvancePct"
                  value={q1AdvancePct}
                  onChange={(e) => setQ1AdvancePct(Number(e.target.value))}
                  className="block min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)]"
                >
                  <option value={40}>40% na 1ª quinzena / restante na 2ª</option>
                  <option value={50}>50% na 1ª quinzena / restante na 2ª</option>
                  <option value={30}>30% na 1ª quinzena / restante na 2ª</option>
                </select>
              </div>
            )}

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
                          Líquido: {formatCentsToBrl(sched.default_amount_cents)}
                        </p>
                        {sched.gross_amount_cents !== null && (
                          <p className="mt-0.5 text-[11px] tabular-nums text-[var(--fg-muted)]">
                            Bruto: {formatCentsToBrl(sched.gross_amount_cents)}
                            {sched.inss_cents > 0
                              ? ` · INSS -${formatCentsToBrl(sched.inss_cents)}`
                              : ""}
                            {sched.irrf_cents > 0
                              ? ` · IRRF -${formatCentsToBrl(sched.irrf_cents)}`
                              : ""}
                            {sched.clt_loan_total_cents > 0
                              ? ` · Empréstimo CLT -${formatCentsToBrl(sched.clt_loan_total_cents)}${sched.clt_loan_end_month ? ` (até ${sched.clt_loan_end_month.split("-").reverse().join("/")})` : ""}`
                              : ""}
                          </p>
                        )}
                        {sched.frequency === "biweekly" &&
                          sched.q1_net_cents !== null &&
                          sched.q2_net_cents !== null && (
                            <p className="mt-0.5 text-[11px] font-medium tabular-nums text-[var(--fg)]">
                              1ª quinzena: {formatCentsToBrl(sched.q1_net_cents)} ·
                              2ª quinzena: {formatCentsToBrl(sched.q2_net_cents)}
                            </p>
                          )}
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
