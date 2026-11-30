"use client";

import {
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CircleDashed,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { useActionState, useMemo, useRef, useState, useTransition } from "react";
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
  type PayScheduleActionResult,
} from "@/app/actions/payments";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/ui/custom-select";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { MonthPicker } from "@/components/ui/month-picker";
import {
  generatePayDatesForMonth,
  getBrazilianNationalHolidays,
  type HolidayEntry,
} from "@/lib/finance/business-days";
import {
  calculateCltNetSalary,
  computeSalaryAdjustmentItem,
  isCltLoanActiveInMonth,
  parseCltLoansJson,
  parseSalaryAdjustmentsJson,
  type CltLoanItem,
  type CompanyDiscountItem,
  type SalaryAdjustmentItem,
} from "@/lib/finance/clt-salary";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { addYearMonths } from "@/lib/finance/forecast";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/finance/money";
import {
  resolveScheduleAmountsForMonth,
  type PayCycleSummary,
} from "@/lib/finance/pay-cycles";
import { mapPayScheduleRowToResolved } from "@/lib/supabase/pay-schedule-mapper";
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

interface CltLoanDraft {
  id: string;
  label: string;
  totalInput: string;
  q1Input: string;
  q2Input: string;
  startMonth: string;
  endMonth: string;
  installmentsHelper: string;
}

interface SalaryAdjustmentDraft {
  id: string;
  label: string;
  effectiveMonth: string;
  grossInput: string;
}

function centsToInputStr(cents: number): string {
  if (!cents || cents <= 0) return "";
  const reais = Math.floor(cents / 100);
  const centavos = String(cents % 100).padStart(2, "0");
  return `${reais.toLocaleString("pt-BR")},${centavos}`;
}

function formatYmBr(ym: string): string {
  const [year, month] = ym.split("-");
  if (!year || !month) return ym;
  return `${month}/${year}`;
}

function makeEmptyLoanDraft(index: number): CltLoanDraft {
  return {
    id: `loan-${Date.now()}-${index}`,
    label: `Empréstimo CLT ${index}`,
    totalInput: "",
    q1Input: "",
    q2Input: "",
    startMonth: "",
    endMonth: "",
    installmentsHelper: "",
  };
}

function makeEmptySalaryAdjustmentDraft(
  index: number,
  defaultNextMonth: string,
): SalaryAdjustmentDraft {
  return {
    id: `adj-${Date.now()}-${index}`,
    label: index === 1 ? "Aumento salarial" : `Alteração salarial ${index}`,
    effectiveMonth: defaultNextMonth,
    grossInput: "",
  };
}

export function PaymentsManager({
  planId,
  todayIso,
  cycleSummary,
  schedules,
  payEvents,
  holidays,
}: PaymentsManagerProps) {
  const currentMonthYm = todayIso.slice(0, 7);
  const scheduleFormRef = useRef<HTMLElement | null>(null);

  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(
    null,
  );
  const [scheduleName, setScheduleName] = useState("Salário CLT");
  const [frequency, setFrequency] =
    useState<PayScheduleRow["frequency"]>("monthly");
  const [ruleType, setRuleType] =
    useState<PayScheduleRow["rule_type"]>("nth_business_day");
  const [dayValue, setDayValue] = useState("5");
  const [secondDayValue, setSecondDayValue] = useState("20");
  const [customDaysRaw, setCustomDaysRaw] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(todayIso);
  const [countSaturday, setCountSaturday] = useState(false);
  const [anticipateNonBusinessDay, setAnticipateNonBusinessDay] =
    useState(true);
  const [postponeIfSaturday, setPostponeIfSaturday] = useState(false);
  const [eventType, setEventType] =
    useState<PayEventRow["event_type"]>("extra");
  const [eventAdjustedDate, setEventAdjustedDate] = useState(todayIso);
  const [eventPayScheduleId, setEventPayScheduleId] = useState("");
  const [skipNextMonthSalary, setSkipNextMonthSalary] = useState(true);
  const [holidayDate, setHolidayDate] = useState(todayIso);
  const [holidayScope, setHolidayScope] = useState("municipal");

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
  const [cltLoanDrafts, setCltLoanDrafts] = useState<CltLoanDraft[]>([]);
  const [salaryAdjustmentDrafts, setSalaryAdjustmentDrafts] = useState<
    SalaryAdjustmentDraft[]
  >([]);
  const [q1AdvanceMode, setQ1AdvanceMode] = useState<"percent" | "fixed">(
    "percent",
  );
  const [q1AdvancePct, setQ1AdvancePct] = useState(40);
  const [q1AdvanceFixedInput, setQ1AdvanceFixedInput] = useState("");

  const safeParseCents = (raw: string): number => {
    if (!raw.trim()) return 0;
    try {
      return Math.max(0, parseBrlToCents(raw));
    } catch {
      return 0;
    }
  };

  const effectiveQ1AdvanceFixedCents = useMemo<number | null>(() => {
    if (frequency !== "biweekly" || q1AdvanceMode !== "fixed") return null;
    if (!q1AdvanceFixedInput.trim()) return null;
    try {
      return Math.max(0, parseBrlToCents(q1AdvanceFixedInput));
    } catch {
      return null;
    }
  }, [frequency, q1AdvanceMode, q1AdvanceFixedInput]);

  const normalizedCltLoans = useMemo<CltLoanItem[]>(() => {
    if (!hasCltLoan) return [];
    const items: CltLoanItem[] = [];
    for (let idx = 0; idx < cltLoanDrafts.length; idx += 1) {
      const draft = cltLoanDrafts[idx]!;
      const q1 = frequency === "biweekly" ? safeParseCents(draft.q1Input) : 0;
      const q2 = frequency === "biweekly" ? safeParseCents(draft.q2Input) : 0;
      const total =
        frequency === "biweekly" ? q1 + q2 : safeParseCents(draft.totalInput);
      if (total <= 0) continue;
      items.push({
        id: draft.id,
        label: draft.label.trim() || `Empréstimo CLT ${idx + 1}`,
        totalCents: total,
        q1Cents: q1,
        q2Cents: q2,
        startMonth: /^\d{4}-\d{2}$/.test(draft.startMonth)
          ? draft.startMonth
          : null,
        endMonth: /^\d{4}-\d{2}$/.test(draft.endMonth) ? draft.endMonth : null,
      });
    }
    return items;
  }, [hasCltLoan, cltLoanDrafts, frequency]);

  const normalizedSalaryAdjustments = useMemo<SalaryAdjustmentItem[]>(() => {
    const items: SalaryAdjustmentItem[] = [];
    for (let idx = 0; idx < salaryAdjustmentDrafts.length; idx += 1) {
      const draft = salaryAdjustmentDrafts[idx]!;
      const adjGross = safeParseCents(draft.grossInput);
      if (!/^\d{4}-\d{2}$/.test(draft.effectiveMonth) || adjGross <= 0) {
        continue;
      }
      items.push(
        computeSalaryAdjustmentItem({
          id: draft.id,
          label: draft.label.trim() || "Aumento salarial",
          effectiveMonth: draft.effectiveMonth,
          grossSalaryCents: adjGross,
          isClt,
          dependentsCount,
          companyDiscounts,
          frequency,
          q1AdvancePct,
          q1AdvanceFixedCents: effectiveQ1AdvanceFixedCents,
        }),
      );
    }
    return items.sort((a, b) =>
      a.effectiveMonth.localeCompare(b.effectiveMonth),
    );
  }, [
    salaryAdjustmentDrafts,
    isClt,
    dependentsCount,
    companyDiscounts,
    frequency,
    q1AdvancePct,
    effectiveQ1AdvanceFixedCents,
  ]);

  const cltPreview = useMemo(() => {
    const grossCents = safeParseCents(grossInput);
    return calculateCltNetSalary({
      grossSalaryCents: grossCents,
      isClt,
      dependentsCount,
      companyDiscounts,
      hasCltLoan: hasCltLoan && normalizedCltLoans.length > 0,
      cltLoans: normalizedCltLoans,
      referenceMonth: currentMonthYm,
      frequency,
      q1AdvancePct,
      q1AdvanceFixedCents: effectiveQ1AdvanceFixedCents,
    });
  }, [
    grossInput,
    isClt,
    dependentsCount,
    companyDiscounts,
    hasCltLoan,
    normalizedCltLoans,
    currentMonthYm,
    frequency,
    q1AdvancePct,
    effectiveQ1AdvanceFixedCents,
  ]);

  const futureLoanMilestones = useMemo(() => {
    if (!hasCltLoan || normalizedCltLoans.length === 0) return [];
    const futureStarts = Array.from(
      new Set(
        normalizedCltLoans
          .map((l) => l.startMonth)
          .filter((m): m is string => Boolean(m && m > currentMonthYm)),
      ),
    ).sort();
    const grossCents = safeParseCents(grossInput);
    return futureStarts.map((ym) => {
      const calc = calculateCltNetSalary({
        grossSalaryCents: grossCents,
        isClt,
        dependentsCount,
        companyDiscounts,
        hasCltLoan: true,
        cltLoans: normalizedCltLoans,
        referenceMonth: ym,
        frequency,
        q1AdvancePct,
        q1AdvanceFixedCents: effectiveQ1AdvanceFixedCents,
      });
      const startingLoans = normalizedCltLoans.filter((l) => l.startMonth === ym);
      return {
        month: ym,
        netMonthlyCents: calc.netMonthlyCents,
        cltLoanTotalCents: calc.cltLoanTotalCents,
        startingNames: startingLoans.map((l) => l.label).join(", "),
      };
    });
  }, [
    hasCltLoan,
    normalizedCltLoans,
    currentMonthYm,
    grossInput,
    isClt,
    dependentsCount,
    companyDiscounts,
    frequency,
    q1AdvancePct,
    effectiveQ1AdvanceFixedCents,
  ]);

  const allLoansEndMonth = useMemo(() => {
    if (!hasCltLoan || normalizedCltLoans.length === 0) return null;
    if (!normalizedCltLoans.every((l) => Boolean(l.endMonth))) return null;
    return (
      normalizedCltLoans
        .map((l) => l.endMonth as string)
        .sort()
        .at(-1) ?? null
    );
  }, [hasCltLoan, normalizedCltLoans]);

  function resetScheduleForm() {
    setEditingScheduleId(null);
    setScheduleName("Salário CLT");
    setGrossInput("3.500,00");
    setIsClt(true);
    setDependentsCount(0);
    setCompanyDiscounts([]);
    setNewDiscountLabel("");
    setNewDiscountAmount("");
    setHasCltLoan(false);
    setCltLoanDrafts([]);
    setSalaryAdjustmentDrafts([]);
    setFrequency("monthly");
    setRuleType("nth_business_day");
    setQ1AdvanceMode("percent");
    setQ1AdvancePct(40);
    setQ1AdvanceFixedInput("");
    setDayValue("5");
    setSecondDayValue("20");
    setCustomDaysRaw("");
    setEffectiveFrom(todayIso);
    setCountSaturday(false);
    setAnticipateNonBusinessDay(true);
    setPostponeIfSaturday(false);
  }

  function startEditingSchedule(sched: PayScheduleRow) {
    setEditingScheduleId(sched.id);
    setScheduleName(sched.name);
    setGrossInput(
      centsToInputStr(sched.gross_amount_cents ?? sched.default_amount_cents) ||
        "0,00",
    );
    setIsClt(Boolean(sched.is_clt));
    setDependentsCount(Number(sched.dependents_count ?? 0));

    const parsedDiscounts: CompanyDiscountItem[] = Array.isArray(
      sched.company_discounts,
    )
      ? sched.company_discounts
          .filter(
            (item): item is { label: string; amountCents: number } =>
              Boolean(item) &&
              typeof item === "object" &&
              typeof (item as Record<string, unknown>).label === "string" &&
              typeof (item as Record<string, unknown>).amountCents === "number",
          )
          .map((item) => ({
            label: item.label,
            amountCents: item.amountCents,
          }))
      : [];
    setCompanyDiscounts(parsedDiscounts);

    const parsedLoans = parseCltLoansJson(sched.clt_loans, {
      hasCltLoan: sched.has_clt_loan,
      cltLoanTotalCents: sched.clt_loan_total_cents,
      cltLoanQ1Cents: sched.clt_loan_q1_cents,
      cltLoanQ2Cents: sched.clt_loan_q2_cents,
      cltLoanEndMonth: sched.clt_loan_end_month,
      scheduleId: sched.id,
    });

    setHasCltLoan(parsedLoans.length > 0);
    setCltLoanDrafts(
      parsedLoans.map((l) => ({
        id: l.id,
        label: l.label,
        totalInput: centsToInputStr(l.totalCents),
        q1Input: centsToInputStr(l.q1Cents),
        q2Input: centsToInputStr(
          l.q2Cents > 0 ? l.q2Cents : l.q1Cents === 0 ? l.totalCents : 0,
        ),
        startMonth: l.startMonth ?? "",
        endMonth: l.endMonth ?? "",
        installmentsHelper: "",
      })),
    );

    const parsedAdjustments = parseSalaryAdjustmentsJson(
      sched.salary_adjustments,
    );
    setSalaryAdjustmentDrafts(
      parsedAdjustments.map((adj) => ({
        id: adj.id,
        label: adj.label,
        effectiveMonth: adj.effectiveMonth,
        grossInput: centsToInputStr(adj.grossSalaryCents),
      })),
    );

    setFrequency(sched.frequency);
    setRuleType(sched.rule_type);
    setDayValue(String(sched.day_value));
    setSecondDayValue(
      sched.second_day_value ? String(sched.second_day_value) : "20",
    );
    setCustomDaysRaw((sched.custom_days ?? []).join(", "));
    setEffectiveFrom(sched.effective_from || todayIso);
    setCountSaturday(Boolean(sched.count_saturday));
    setAnticipateNonBusinessDay(Boolean(sched.anticipate_non_business_day));
    setPostponeIfSaturday(Boolean(sched.postpone_if_saturday));

    if (sched.frequency === "biweekly" && sched.q1_net_cents !== null) {
      const approxBaseQ1 = Math.max(
        0,
        sched.q1_net_cents + (sched.clt_loan_q1_cents ?? 0),
      );
      const grossRef = sched.gross_amount_cents ?? sched.default_amount_cents;
      const matchedPct =
        grossRef > 0
          ? ([40, 50, 30] as const).find(
              (p) => Math.abs(Math.round((grossRef * p) / 100) - approxBaseQ1) <= 1,
            )
          : undefined;

      if (matchedPct !== undefined) {
        setQ1AdvanceMode("percent");
        setQ1AdvancePct(matchedPct);
        setQ1AdvanceFixedInput(centsToInputStr(approxBaseQ1));
      } else {
        setQ1AdvanceMode("fixed");
        setQ1AdvancePct(40);
        setQ1AdvanceFixedInput(
          approxBaseQ1 === 0 ? "0,00" : centsToInputStr(approxBaseQ1),
        );
      }
    } else {
      setQ1AdvanceMode("percent");
      setQ1AdvancePct(40);
      setQ1AdvanceFixedInput("");
    }

    scheduleFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleFrequencyChange(nextFreq: PayScheduleRow["frequency"]) {
    setCltLoanDrafts((prev) =>
      prev.map((draft) => {
        if (nextFreq === "biweekly") {
          const q1 = safeParseCents(draft.q1Input);
          const q2 = safeParseCents(draft.q2Input);
          const total = safeParseCents(draft.totalInput);
          if (q1 === 0 && q2 === 0 && total > 0) {
            return { ...draft, q2Input: centsToInputStr(total) };
          }
          return draft;
        }
        const total = safeParseCents(draft.totalInput);
        const biweeklySum =
          safeParseCents(draft.q1Input) + safeParseCents(draft.q2Input);
        if (total === 0 && biweeklySum > 0) {
          return { ...draft, totalInput: centsToInputStr(biweeklySum) };
        }
        return draft;
      }),
    );
    setFrequency(nextFreq);
  }

  function addLoanDraft() {
    setHasCltLoan(true);
    setCltLoanDrafts((prev) => [...prev, makeEmptyLoanDraft(prev.length + 1)]);
  }

  function updateLoanDraft(id: string, patch: Partial<CltLoanDraft>) {
    setCltLoanDrafts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  function removeLoanDraft(id: string) {
    setCltLoanDrafts((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (next.length === 0) setHasCltLoan(false);
      return next;
    });
  }

  function addSalaryAdjustmentDraft() {
    setSalaryAdjustmentDrafts((prev) => [
      ...prev,
      makeEmptySalaryAdjustmentDraft(
        prev.length + 1,
        addYearMonths(currentMonthYm, 1),
      ),
    ]);
  }

  function updateSalaryAdjustmentDraft(
    id: string,
    patch: Partial<SalaryAdjustmentDraft>,
  ) {
    setSalaryAdjustmentDrafts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  function removeSalaryAdjustmentDraft(id: string) {
    setSalaryAdjustmentDrafts((prev) => prev.filter((item) => item.id !== id));
  }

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
    PayScheduleActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await createPayScheduleAction(prev, fd);
    if (res.message) {
      setNotice({ variant: res.ok ? "success" : "error", text: res.message });
    }
    if (res.ok) {
      if (editingScheduleId) {
        resetScheduleForm();
      } else if (res.scheduleId) {
        // Evita duplicar o salário se o usuário continuar ajustando (ex.: adicionando um 2º empréstimo) e salvar novamente
        setEditingScheduleId(res.scheduleId);
      }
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
        <section
          ref={scheduleFormRef}
          className={`rounded-2xl border bg-[var(--surface)] p-6 shadow-xs ${
            editingScheduleId
              ? "border-2 border-[var(--accent)]"
              : "border-[var(--border)]"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--fg)]">
                {editingScheduleId
                  ? `Editando salário: ${scheduleName}`
                  : "Cadastrar salário mensal (Bruto → Líquido CLT)"}
              </h2>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">
                {editingScheduleId
                  ? "Atualize valores, descontos ou adicione/edite seus empréstimos CLT abaixo e clique em salvar."
                  : "Informe seu salário bruto, descontos CLT obrigatórios, descontos opcionais da empresa e eventuais empréstimos consignados. O valor líquido entra automaticamente no seu saldo todo mês."}
              </p>
            </div>
            {editingScheduleId && (
              <button
                type="button"
                onClick={resetScheduleForm}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-semibold text-[var(--fg-muted)] hover:text-[var(--fg)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Cancelar edição
              </button>
            )}
          </div>

          <form action={scheduleAction} className="mt-4 space-y-4">
            <input type="hidden" name="planId" value={planId} />
            <input
              type="hidden"
              name="scheduleId"
              value={editingScheduleId ?? ""}
            />
            <input
              type="hidden"
              name="referenceMonth"
              value={currentMonthYm}
            />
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
            <input
              type="hidden"
              name="cltLoansRaw"
              value={JSON.stringify(normalizedCltLoans)}
            />
            <input
              type="hidden"
              name="salaryAdjustmentsRaw"
              value={JSON.stringify(normalizedSalaryAdjustments)}
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                name="name"
                label="Nome da renda"
                value={scheduleName}
                onChange={(e) => setScheduleName(e.target.value)}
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

              {/* EMPRÉSTIMOS CONSIGNADOS CLT (MÚLTIPLOS, COM INÍCIO E FIM) */}
              <div className="border-t border-[var(--border)] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[var(--fg)]">
                    <input
                      type="checkbox"
                      name="hasCltLoan"
                      checked={hasCltLoan}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setHasCltLoan(checked);
                        if (checked && cltLoanDrafts.length === 0) {
                          setCltLoanDrafts([makeEmptyLoanDraft(1)]);
                        }
                      }}
                      className="h-4 w-4 rounded accent-[var(--accent)]"
                    />
                    <span>
                      Tenho empréstimo(s) CLT descontado(s) direto no salário
                    </span>
                  </label>

                  {hasCltLoan && (
                    <button
                      type="button"
                      onClick={addLoanDraft}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--accent)]/50 bg-[var(--accent)]/10 px-2.5 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/20"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Adicionar empréstimo
                    </button>
                  )}
                </div>

                {hasCltLoan && (
                  <div className="mt-3 space-y-3">
                    {cltLoanDrafts.map((loan, idx) => {
                      const startInvalidEnd = Boolean(
                        loan.startMonth &&
                          loan.endMonth &&
                          loan.endMonth < loan.startMonth,
                      );
                      const isFuture = Boolean(
                        loan.startMonth && loan.startMonth > currentMonthYm,
                      );
                      const isEnded = Boolean(
                        loan.endMonth && loan.endMonth < currentMonthYm,
                      );
                      const q1Cents = safeParseCents(loan.q1Input);
                      const q2Cents = safeParseCents(loan.q2Input);
                      const biweeklyTotal = q1Cents + q2Cents;

                      return (
                        <div
                          key={loan.id}
                          className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-bold text-[var(--fg)]">
                                Empréstimo #{idx + 1}
                              </span>
                              {isFuture ? (
                                <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                                  Começa em {formatYmBr(loan.startMonth)}
                                </span>
                              ) : isEnded ? (
                                <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fg-muted)]">
                                  Encerrado em {formatYmBr(loan.endMonth)}
                                </span>
                              ) : (
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  Ativo neste mês
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => removeLoanDraft(loan.id)}
                              aria-label={`Remover empréstimo ${loan.label || idx + 1}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <Input
                            id={`loan-${loan.id}-label`}
                            label="Nome do empréstimo"
                            value={loan.label}
                            onChange={(e) =>
                              updateLoanDraft(loan.id, {
                                label: e.target.value,
                              })
                            }
                            placeholder={`Ex.: Empréstimo ${idx + 1}, Consignado Banco X`}
                          />

                          {frequency === "biweekly" ? (
                            <div className="space-y-2">
                              <p className="text-[11px] text-[var(--fg-muted)]">
                                Informe quanto este empréstimo desconta na 1ª e
                                na 2ª quinzena
                                {biweeklyTotal > 0
                                  ? ` (total: ${formatCentsToBrl(biweeklyTotal)}/mês)`
                                  : ""}
                                :
                              </p>
                              <div className="grid gap-2.5 sm:grid-cols-2">
                                <Input
                                  id={`loan-${loan.id}-q1`}
                                  label="Desconto na 1ª quinzena (R$)"
                                  inputMode="decimal"
                                  value={loan.q1Input}
                                  onChange={(e) =>
                                    updateLoanDraft(loan.id, {
                                      q1Input: e.target.value,
                                    })
                                  }
                                  placeholder="0,00"
                                />
                                <Input
                                  id={`loan-${loan.id}-q2`}
                                  label="Desconto na 2ª quinzena (R$)"
                                  inputMode="decimal"
                                  value={loan.q2Input}
                                  onChange={(e) =>
                                    updateLoanDraft(loan.id, {
                                      q2Input: e.target.value,
                                    })
                                  }
                                  placeholder="193,00"
                                />
                              </div>
                            </div>
                          ) : (
                            <Input
                              id={`loan-${loan.id}-total`}
                              label="Valor descontado por mês no salário (R$)"
                              inputMode="decimal"
                              value={loan.totalInput}
                              onChange={(e) =>
                                updateLoanDraft(loan.id, {
                                  totalInput: e.target.value,
                                })
                              }
                              placeholder="193,00"
                            />
                          )}

                          <div className="grid gap-2.5 border-t border-[var(--border)] pt-2.5 sm:grid-cols-2">
                            <MonthPicker
                              label="Começa a cobrar em (opcional)"
                              value={loan.startMonth}
                              referenceTodayYm={currentMonthYm}
                              placeholder="Já cobra neste mês"
                              onChange={(nextStart) => {
                                const n = Number(loan.installmentsHelper);
                                const patch: Partial<CltLoanDraft> = {
                                  startMonth: nextStart,
                                };
                                if (
                                  loan.installmentsHelper &&
                                  Number.isInteger(n) &&
                                  n >= 1 &&
                                  n <= 420
                                ) {
                                  patch.endMonth = addYearMonths(
                                    nextStart || currentMonthYm,
                                    n - 1,
                                  );
                                }
                                updateLoanDraft(loan.id, patch);
                              }}
                              hint="Deixe vazio se já cobra agora."
                            />
                            <MonthPicker
                              label="Termina em qual mês? (opcional)"
                              value={loan.endMonth}
                              referenceTodayYm={currentMonthYm}
                              placeholder="Sem prazo final"
                              align="right"
                              onChange={(nextEnd) =>
                                updateLoanDraft(loan.id, {
                                  endMonth: nextEnd,
                                  installmentsHelper: "",
                                })
                              }
                              hint="Após este mês o desconto para sozinho."
                            />
                          </div>

                          <Input
                            id={`loan-${loan.id}-installments`}
                            type="text"
                            inputMode="numeric"
                            label="Ou informe quantas parcelas tem (calcula o mês final)"
                            value={loan.installmentsHelper}
                            placeholder="Ex.: 12 (calcula a partir do mês de início)"
                            onChange={(e) => {
                              const raw = e.target.value.replace(/\D/g, "").slice(0, 3);
                              const n = Number(raw);
                              const patch: Partial<CltLoanDraft> = {
                                installmentsHelper: raw,
                              };
                              if (raw && Number.isInteger(n) && n >= 1 && n <= 420) {
                                patch.endMonth = addYearMonths(
                                  loan.startMonth || currentMonthYm,
                                  n - 1,
                                );
                              }
                              updateLoanDraft(loan.id, patch);
                            }}
                          />

                          {startInvalidEnd && (
                            <p className="text-[11px] font-semibold text-[var(--danger)]">
                              Atenção: o mês final está anterior ao mês de
                              início.
                            </p>
                          )}
                        </div>
                      );
                    })}

                    <Button
                      type="button"
                      variant="outline"
                      fullWidth
                      onClick={addLoanDraft}
                      className="min-h-9 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Adicionar outro empréstimo CLT
                    </Button>

                    <p className="text-[11px] text-[var(--fg-muted)]">
                      Cada empréstimo só é descontado nos meses entre o seu mês
                      de início e o seu mês final — em meses anteriores (ex.:
                      antes de janeiro) ou após acabar, o salário líquido é
                      ajustado automaticamente.
                    </p>
                  </div>
                )}
              </div>

              {/* AUMENTO OU ALTERAÇÃO DE SALÁRIO A PARTIR DE CERTO MÊS */}
              <div className="border-t border-[var(--border)] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--fg)]">
                      <TrendingUp
                        className="h-3.5 w-3.5 text-[var(--accent)]"
                        aria-hidden="true"
                      />
                      Aumento ou alteração de salário a partir de certo mês (opcional)
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                      Ex.: aumento anual, dissídio ou promoção — vale do mês
                      escolhido em diante, recalculando INSS e IRRF automaticamente.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addSalaryAdjustmentDraft}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--accent)]/50 bg-[var(--accent)]/10 px-2.5 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/20"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Adicionar aumento
                  </button>
                </div>

                {salaryAdjustmentDrafts.length > 0 && (
                  <div className="mt-3 space-y-2.5">
                    {salaryAdjustmentDrafts.map((adj, idx) => {
                      const adjGrossCents = safeParseCents(adj.grossInput);
                      const previewItem =
                        adjGrossCents > 0 && /^\d{4}-\d{2}$/.test(adj.effectiveMonth)
                          ? computeSalaryAdjustmentItem({
                              id: adj.id,
                              label: adj.label,
                              effectiveMonth: adj.effectiveMonth,
                              grossSalaryCents: adjGrossCents,
                              isClt,
                              dependentsCount,
                              companyDiscounts,
                              frequency,
                              q1AdvancePct,
                              q1AdvanceFixedCents: effectiveQ1AdvanceFixedCents,
                            })
                          : null;

                      return (
                        <div
                          key={adj.id}
                          className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                              Alteração #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeSalaryAdjustmentDraft(adj.id)}
                              aria-label={`Remover alteração ${adj.label || idx + 1}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <Input
                            label="Motivo / descrição"
                            value={adj.label}
                            onChange={(e) =>
                              updateSalaryAdjustmentDraft(adj.id, {
                                label: e.target.value,
                              })
                            }
                            placeholder="Ex.: Aumento anual, Promoção, Dissídio"
                          />

                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <MonthPicker
                              label="A partir de qual mês?"
                              value={adj.effectiveMonth}
                              referenceTodayYm={currentMonthYm}
                              allowClear={false}
                              onChange={(nextYm) =>
                                updateSalaryAdjustmentDraft(adj.id, {
                                  effectiveMonth: nextYm,
                                })
                              }
                            />
                            <Input
                              label={
                                isClt
                                  ? "Novo salário bruto (R$)"
                                  : "Novo salário mensal (R$)"
                              }
                              value={adj.grossInput}
                              onChange={(e) =>
                                updateSalaryAdjustmentDraft(adj.id, {
                                  grossInput: e.target.value,
                                })
                              }
                              placeholder="4.200,00"
                            />
                          </div>

                          {previewItem && (
                            <p className="rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-[var(--fg)] tabular-nums">
                              A partir de{" "}
                              <strong>{formatYmBr(previewItem.effectiveMonth)}</strong>
                              : líquido base (antes de empréstimos) passa para{" "}
                              <strong className="text-[var(--success)]">
                                {formatCentsToBrl(previewItem.netBeforeLoansCents)}
                              </strong>
                              /mês.
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* RESUMO AO VIVO DO SALÁRIO LÍQUIDO */}
            <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 p-4 text-xs">
              <p className="font-bold uppercase tracking-wider text-[var(--accent)]">
                Demonstrativo automático ({formatYmBr(currentMonthYm)})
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
                    <span>
                      (-) Empréstimo(s) CLT ativos em {formatYmBr(currentMonthYm)}
                    </span>
                    <span className="text-[var(--danger)]">
                      -{formatCentsToBrl(cltPreview.cltLoanTotalCents)}
                    </span>
                  </div>
                )}
                <div className="mt-2 flex items-baseline justify-between border-t border-[var(--accent)]/30 pt-2 text-sm font-extrabold text-[var(--fg)]">
                  <span>Salário líquido neste mês</span>
                  <span className="text-base text-[var(--success)]">
                    {formatCentsToBrl(cltPreview.netMonthlyCents)}
                  </span>
                </div>

                {futureLoanMilestones.length > 0 && (
                  <div className="mt-2 space-y-1 rounded-lg bg-[var(--surface)] px-2.5 py-2 text-[11px] text-[var(--fg)]">
                    <p className="font-semibold text-[var(--accent)]">
                      Empréstimos agendados para próximos meses:
                    </p>
                    {futureLoanMilestones.map((m) => (
                      <p key={m.month}>
                        A partir de <strong>{formatYmBr(m.month)}</strong> (
                        {m.startingNames}): líquido ajustado para{" "}
                        <strong className="text-[var(--fg)]">
                          {formatCentsToBrl(m.netMonthlyCents)}
                        </strong>
                        /mês (empréstimos: -{formatCentsToBrl(m.cltLoanTotalCents)}
                        ).
                      </p>
                    ))}
                  </div>
                )}

                {allLoansEndMonth && (
                  <p className="mt-1.5 rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-[11px] text-[var(--fg)]">
                    Após <strong>{formatYmBr(allLoansEndMonth)}</strong> (fim de
                    todos os empréstimos), seu líquido sobe automaticamente para{" "}
                    <strong className="text-[var(--success)]">
                      {formatCentsToBrl(cltPreview.netBeforeLoansCents)}
                    </strong>
                    /mês.
                  </p>
                )}

                {normalizedSalaryAdjustments.length > 0 && (
                  <div className="mt-2 space-y-1 rounded-lg bg-[var(--surface)] px-2.5 py-2 text-[11px] text-[var(--fg)]">
                    <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                      Aumentos / alterações de salário agendados:
                    </p>
                    {normalizedSalaryAdjustments.map((adj) => (
                      <p key={adj.id}>
                        A partir de <strong>{formatYmBr(adj.effectiveMonth)}</strong>{" "}
                        ({adj.label}): bruto{" "}
                        <strong>{formatCentsToBrl(adj.grossSalaryCents)}</strong> →
                        líquido base{" "}
                        <strong className="text-[var(--success)]">
                          {formatCentsToBrl(adj.netBeforeLoansCents)}
                        </strong>
                        /mês.
                      </p>
                    ))}
                  </div>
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
              <CustomSelect
                id="pay-frequency"
                name="frequency"
                label="Como você recebe?"
                value={frequency}
                onChange={(val) =>
                  handleFrequencyChange(val as PayScheduleRow["frequency"])
                }
                options={[
                  { value: "monthly", label: "Mensal (1x por mês)" },
                  { value: "biweekly", label: "Quinzenal (1ª e 2ª quinzena)" },
                  { value: "weekly", label: "Semanal" },
                  { value: "custom", label: "Personalizado" },
                ]}
              />

              <CustomSelect
                id="pay-rule-type"
                name="ruleType"
                label="Regra de data"
                value={ruleType}
                onChange={(val) =>
                  setRuleType(val as PayScheduleRow["rule_type"])
                }
                options={[
                  { value: "nth_business_day", label: "N-ésimo dia útil" },
                  { value: "fixed_day", label: "Dia fixo do mês" },
                  { value: "custom_dates", label: "Datas personalizadas" },
                ]}
              />
            </div>

            {frequency === "biweekly" && (
              <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                <input
                  type="hidden"
                  name="q1AdvanceMode"
                  value={q1AdvanceMode}
                />
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-xs font-semibold text-[var(--fg)]">
                    Adiantamento na 1ª quinzena
                  </span>
                  <div
                    role="group"
                    aria-label="Tipo de cálculo da 1ª quinzena"
                    className="grid grid-cols-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setQ1AdvanceMode("percent")}
                      aria-pressed={q1AdvanceMode === "percent"}
                      className={`min-h-8 rounded-lg px-2.5 font-semibold transition-colors ${
                        q1AdvanceMode === "percent"
                          ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
                          : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      Porcentagem (%)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQ1AdvanceMode("fixed");
                        if (!q1AdvanceFixedInput.trim()) {
                          const grossCents = safeParseCents(grossInput);
                          const currentBaseQ1 = Math.round(
                            (grossCents * q1AdvancePct) / 100,
                          );
                          if (currentBaseQ1 > 0) {
                            setQ1AdvanceFixedInput(
                              centsToInputStr(currentBaseQ1),
                            );
                          }
                        }
                      }}
                      aria-pressed={q1AdvanceMode === "fixed"}
                      className={`min-h-8 rounded-lg px-2.5 font-semibold transition-colors ${
                        q1AdvanceMode === "fixed"
                          ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
                          : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      Valor exato (R$)
                    </button>
                  </div>
                </div>

                {q1AdvanceMode === "percent" ? (
                  <CustomSelect
                    id="q1-advance-pct"
                    name="q1AdvancePct"
                    label="Percentual do adiantamento (padrão CLT: 40%)"
                    value={String(q1AdvancePct)}
                    onChange={(val) => setQ1AdvancePct(Number(val))}
                    options={[
                      {
                        value: "40",
                        label: "40% na 1ª quinzena / restante na 2ª",
                      },
                      {
                        value: "50",
                        label: "50% na 1ª quinzena / restante na 2ª",
                      },
                      {
                        value: "30",
                        label: "30% na 1ª quinzena / restante na 2ª",
                      },
                    ]}
                  />
                ) : (
                  <div className="space-y-1.5">
                    <input
                      type="hidden"
                      name="q1AdvancePct"
                      value={String(q1AdvancePct)}
                    />
                    <Input
                      id="q1-advance-fixed"
                      name="q1AdvanceFixed"
                      label="Valor exato da 1ª quinzena (R$)"
                      value={q1AdvanceFixedInput}
                      onChange={(e) => setQ1AdvanceFixedInput(e.target.value)}
                      placeholder="Ex.: 700,00"
                      inputMode="decimal"
                      required
                      error={scheduleState?.fieldErrors?.q1AdvanceFixedCents}
                    />
                    {effectiveQ1AdvanceFixedCents !== null &&
                      cltPreview.q1NetCents !== null &&
                      cltPreview.q2NetCents !== null && (
                        <p className="text-[11px] tabular-nums text-[var(--fg-muted)]">
                          {cltPreview.cltLoanQ1Cents > 0 ? (
                            <>
                              Base de{" "}
                              <strong className="text-[var(--fg)]">
                                {formatCentsToBrl(effectiveQ1AdvanceFixedCents)}
                              </strong>{" "}
                              menos{" "}
                              <strong className="text-[var(--danger)]">
                                {formatCentsToBrl(cltPreview.cltLoanQ1Cents)}
                              </strong>{" "}
                              de empréstimo na 1ª quinzena →{" "}
                              <strong className="text-[var(--success)]">
                                {formatCentsToBrl(cltPreview.q1NetCents)}
                              </strong>{" "}
                              na 1ª e{" "}
                              <strong className="text-[var(--success)]">
                                {formatCentsToBrl(cltPreview.q2NetCents)}
                              </strong>{" "}
                              na 2ª.
                            </>
                          ) : (
                            <>
                              1ª quinzena:{" "}
                              <strong className="text-[var(--success)]">
                                {formatCentsToBrl(cltPreview.q1NetCents)}
                              </strong>{" "}
                              · 2ª quinzena (restante):{" "}
                              <strong className="text-[var(--success)]">
                                {formatCentsToBrl(cltPreview.q2NetCents)}
                              </strong>
                              .
                            </>
                          )}
                        </p>
                      )}
                    {effectiveQ1AdvanceFixedCents !== null &&
                      effectiveQ1AdvanceFixedCents - cltPreview.cltLoanQ1Cents >
                        cltPreview.netMonthlyCents && (
                        <p className="text-[11px] font-medium text-amber-600 dark:text-amber-300">
                          Valor acima do líquido mensal (
                          {formatCentsToBrl(cltPreview.netMonthlyCents)}); a 1ª
                          quinzena será limitada ao líquido total e a 2ª ficará
                          em R$ 0,00.
                        </p>
                      )}
                  </div>
                )}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                name="dayValue"
                type="number"
                min={1}
                max={31}
                value={dayValue}
                onChange={(e) => setDayValue(e.target.value)}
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
                  value={secondDayValue}
                  onChange={(e) => setSecondDayValue(e.target.value)}
                  label="Segundo dia (quinzenal)"
                />
              ) : frequency === "custom" ? (
                <Input
                  name="customDaysRaw"
                  value={customDaysRaw}
                  onChange={(e) => setCustomDaysRaw(e.target.value)}
                  label="Dias do mês (separados por vírgula)"
                  placeholder="5, 15, 25"
                />
              ) : (
                <DatePicker
                  name="effectiveFrom"
                  value={effectiveFrom}
                  onChange={setEffectiveFrom}
                  label="Válido a partir de"
                  required
                />
              )}
            </div>

            {(frequency === "biweekly" || frequency === "custom") && (
              <DatePicker
                name="effectiveFrom"
                value={effectiveFrom}
                onChange={setEffectiveFrom}
                label="Válido a partir de"
                required
              />
            )}

            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  name="countSaturday"
                  checked={countSaturday}
                  onChange={(e) => setCountSaturday(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>Contar sábado como dia útil</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  name="anticipateNonBusinessDay"
                  checked={anticipateNonBusinessDay}
                  onChange={(e) =>
                    setAnticipateNonBusinessDay(e.target.checked)
                  }
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>Antecipar se cair em feriado ou fim de semana</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  name="postponeIfSaturday"
                  checked={postponeIfSaturday}
                  onChange={(e) => setPostponeIfSaturday(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>Adiar para o próximo dia útil se cair no sábado</span>
              </label>
            </div>

            {scheduleState?.message && (
              <Alert variant={scheduleState.ok ? "success" : "error"}>
                {scheduleState.message}
              </Alert>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              {editingScheduleId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetScheduleForm}
                  className="sm:w-auto"
                >
                  Cancelar
                </Button>
              )}
              <Button type="submit" fullWidth loading={isSavingSchedule}>
                {editingScheduleId ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Salvar alterações do salário
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Salvar regra de pagamento
                  </>
                )}
              </Button>
            </div>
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
                const resolvedSchedule = mapPayScheduleRowToResolved(sched);
                const resolvedCurrent = resolveScheduleAmountsForMonth(
                  resolvedSchedule,
                  currentMonthYm,
                );
                const schedLoans = resolvedSchedule.cltLoans ?? [];
                const schedAdjustments =
                  resolvedSchedule.salaryAdjustments ?? [];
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
                    className={`rounded-xl border p-4 ${
                      editingScheduleId === sched.id
                        ? "border-2 border-[var(--accent)] bg-[var(--accent)]/5"
                        : "border-[var(--border)] bg-[var(--bg)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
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
                          Líquido ({formatYmBr(currentMonthYm)}):{" "}
                          {formatCentsToBrl(resolvedCurrent.monthlyNetCents)}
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
                            {resolvedCurrent.activeLoanTotalCents > 0
                              ? ` · Empréstimos ativos -${formatCentsToBrl(resolvedCurrent.activeLoanTotalCents)}`
                              : ""}
                          </p>
                        )}
                        {sched.frequency === "biweekly" &&
                          resolvedCurrent.q1NetCents !== null &&
                          resolvedCurrent.q2NetCents !== null && (
                            <p className="mt-0.5 text-[11px] font-medium tabular-nums text-[var(--fg)]">
                              1ª quinzena:{" "}
                              {formatCentsToBrl(resolvedCurrent.q1NetCents)} · 2ª
                              quinzena:{" "}
                              {formatCentsToBrl(resolvedCurrent.q2NetCents)}
                            </p>
                          )}

                        {schedLoans.length > 0 && (
                          <div className="mt-2 space-y-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 text-[11px]">
                            <p className="font-semibold text-[var(--fg)]">
                              Empréstimos CLT em folha ({schedLoans.length}):
                            </p>
                            {schedLoans.map((loan) => {
                              const activeNow = isCltLoanActiveInMonth(
                                loan,
                                currentMonthYm,
                              );
                              const startsFuture = Boolean(
                                loan.startMonth &&
                                  loan.startMonth > currentMonthYm,
                              );
                              const endedPast = Boolean(
                                loan.endMonth && loan.endMonth < currentMonthYm,
                              );
                              const periodText =
                                loan.startMonth && loan.endMonth
                                  ? `${formatYmBr(loan.startMonth)} até ${formatYmBr(loan.endMonth)}`
                                  : loan.startMonth
                                    ? `a partir de ${formatYmBr(loan.startMonth)}`
                                    : loan.endMonth
                                      ? `até ${formatYmBr(loan.endMonth)}`
                                      : "sem prazo final";
                              return (
                                <div
                                  key={loan.id}
                                  className="flex flex-wrap items-center justify-between gap-1.5"
                                >
                                  <span className="flex flex-wrap items-center gap-1.5 text-[var(--fg)]">
                                    <span className="font-medium">
                                      {loan.label}
                                    </span>
                                    <span className="text-[var(--fg-muted)]">
                                      ({periodText})
                                    </span>
                                    {startsFuture ? (
                                      <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                                        Agendado
                                      </span>
                                    ) : endedPast ? (
                                      <span className="rounded-full bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--fg-muted)]">
                                        Encerrado
                                      </span>
                                    ) : activeNow ? (
                                      <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                        Ativo
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="font-semibold tabular-nums text-[var(--danger)]">
                                    -{formatCentsToBrl(loan.totalCents)}/mês
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {schedAdjustments.length > 0 && (
                          <div className="mt-2 space-y-1 rounded-lg border border-emerald-500/30 bg-emerald-500/8 p-2.5 text-[11px]">
                            <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                              Aumentos / alterações programadas ({schedAdjustments.length}):
                            </p>
                            {schedAdjustments.map((adj) => {
                              const isActiveAdj =
                                adj.effectiveMonth <= currentMonthYm;
                              return (
                                <div
                                  key={adj.id}
                                  className="flex flex-wrap items-center justify-between gap-1.5"
                                >
                                  <span className="flex flex-wrap items-center gap-1.5 text-[var(--fg)]">
                                    <span className="font-medium">
                                      {adj.label}
                                    </span>
                                    <span className="text-[var(--fg-muted)]">
                                      (a partir de {formatYmBr(adj.effectiveMonth)})
                                    </span>
                                    <span
                                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                        isActiveAdj
                                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                          : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                      }`}
                                    >
                                      {isActiveAdj ? "Em vigor" : "Agendado"}
                                    </span>
                                  </span>
                                  <span className="font-semibold tabular-nums text-[var(--success)]">
                                    Líq. base {formatCentsToBrl(adj.netBeforeLoansCents)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <p className="mt-1.5 text-xs text-[var(--fg-muted)]">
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
                          aria-label={`Editar regra ${sched.name}`}
                          title="Editar salário e empréstimos"
                          onClick={() => startEditingSchedule(sched)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--accent)] hover:bg-[var(--surface-muted)]"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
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
                          onClick={() => {
                            if (editingScheduleId === sched.id) {
                              resetScheduleForm();
                            }
                            runAction(() => deletePayScheduleAction(sched.id));
                          }}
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
              <CustomSelect
                id="event-type"
                name="eventType"
                label="Tipo de evento"
                value={eventType}
                onChange={(val) => {
                  const nextType = val as PayEventRow["event_type"];
                  setEventType(nextType);
                  if (nextType === "vacation") {
                    setSkipNextMonthSalary(true);
                  }
                }}
                options={[
                  { value: "extra", label: "Renda extra" },
                  { value: "thirteenth", label: "13º salário" },
                  { value: "vacation", label: "Férias" },
                  { value: "fgts_birthday", label: "Saque-aniversário" },
                  { value: "salary", label: "Ajuste de salário no mês" },
                  { value: "no_salary", label: "Mês sem salário" },
                ]}
              />

              <Input
                name="label"
                label="Descrição"
                placeholder={
                  eventType === "vacation"
                    ? "Ex.: Férias anuais"
                    : "Ex.: 1ª parcela do 13º, Freelance"
                }
                required
              />
            </div>

            {schedules.length > 0 &&
              (eventType === "salary" ||
                eventType === "no_salary" ||
                eventType === "vacation") && (
                <CustomSelect
                  id="event-schedule-id"
                  name="payScheduleId"
                  label="Regra de salário afetada (opcional)"
                  value={eventPayScheduleId}
                  onChange={setEventPayScheduleId}
                  options={[
                    { value: "", label: "Todas as regras do mês" },
                    ...schedules.map((s) => ({
                      value: s.id,
                      label: s.name,
                    })),
                  ]}
                />
              )}

            <div className="grid gap-3 sm:grid-cols-2">
              <DatePicker
                name="adjustedDate"
                value={eventAdjustedDate}
                onChange={setEventAdjustedDate}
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

            {eventType === "vacation" && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs">
                <label className="flex cursor-pointer items-start gap-2.5 font-semibold text-[var(--fg)]">
                  <input
                    type="checkbox"
                    name="skipNextMonthSalary"
                    checked={skipNextMonthSalary}
                    onChange={(e) => setSkipNextMonthSalary(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  <span>
                    Não receber salário no mês seguinte (regra CLT de férias)
                  </span>
                </label>
                {skipNextMonthSalary && /^\d{4}-\d{2}-\d{2}$/.test(eventAdjustedDate) && (
                  <p className="mt-1.5 pl-6 text-[11px] text-[var(--fg-muted)]">
                    Recebendo férias em{" "}
                    <strong className="text-[var(--fg)]">
                      {formatYmBr(eventAdjustedDate.slice(0, 7))}
                    </strong>
                    , o salário de{" "}
                    <strong className="text-[var(--fg)]">
                      {formatYmBr(addYearMonths(eventAdjustedDate.slice(0, 7), 1))}
                    </strong>{" "}
                    será zerado automaticamente em todo o app (você pode excluir
                    o aviso depois caso tire férias parciais).
                  </p>
                )}
              </div>
            )}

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
                <DatePicker
                  name="date"
                  value={holidayDate}
                  onChange={setHolidayDate}
                  label="Data"
                  required
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CustomSelect
                  name="scope"
                  ariaLabel="Abrangência do feriado"
                  size="sm"
                  value={holidayScope}
                  onChange={setHolidayScope}
                  className="w-40"
                  options={[
                    { value: "municipal", label: "Municipal" },
                    { value: "state", label: "Estadual" },
                    { value: "custom", label: "Personalizado" },
                  ]}
                />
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
