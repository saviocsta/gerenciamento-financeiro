"use client";

import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Pause,
  Pencil,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  useActionState,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import type { ActionResult } from "@/app/actions/auth";
import {
  createPayEventAction,
  createPayScheduleAction,
  deletePayEventAction,
  deletePayScheduleAction,
  togglePayEventStatusAction,
  togglePayScheduleAction,
  type PayScheduleActionResult,
} from "@/app/actions/payments";
import {
  AnimatedCheckIcon,
  AnimatedProgressBar,
  AnimatedSwitch,
  AnimatedTabBar,
  CollapsibleSection,
  DirectionalSlide,
  FloatingToast,
  MotionSheet,
  StaggerCard,
} from "@/components/motion/primitives";
import { MoneyValue, usePrivacy } from "@/components/privacy/privacy-provider";
import { Alert } from "@/components/ui/alert";
import { Button, type ButtonFeedbackState } from "@/components/ui/button";
import { CustomSelect } from "@/components/ui/custom-select";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { MonthPicker } from "@/components/ui/month-picker";
import {
  generatePayDatesForMonth,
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
import { addYearMonths, parseYearMonth } from "@/lib/finance/forecast";
import { parseBrlToCents } from "@/lib/finance/money";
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
  initialTab?: "summary" | "incomes" | "events";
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
  initialTab = "summary",
  cycleSummary,
  schedules,
  payEvents,
  holidays,
}: PaymentsManagerProps) {
  const { formatMoney } = usePrivacy();
  const currentMonthYm = todayIso.slice(0, 7);
  const currentYear = Number(todayIso.slice(0, 4));
  const currentMonth = Number(todayIso.slice(5, 7));

  // Abas principais e modais
  const [activeTab, setActiveTab] = useState<"summary" | "incomes" | "events">(
    initialTab,
  );
  const [tabDir, setTabDir] = useState<1 | -1 | 0>(0);
  const TAB_ORDER = ["summary", "incomes", "events"] as const;
  function selectTab(next: "summary" | "incomes" | "events") {
    const prevIdx = TAB_ORDER.indexOf(activeTab);
    const nextIdx = TAB_ORDER.indexOf(next);
    setTabDir(nextIdx > prevIdx ? 1 : nextIdx < prevIdx ? -1 : 0);
    setActiveTab(next);
  }
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const [showEventModal, setShowEventModal] = useState(false);
  const [scheduleSaveFeedback, setScheduleSaveFeedback] =
    useState<ButtonFeedbackState>("idle");
  const [eventSaveFeedback, setEventSaveFeedback] =
    useState<ButtonFeedbackState>("idle");
  const [expandedScheduleIds, setExpandedScheduleIds] = useState<
    Record<string, boolean>
  >({});

  // Estado do formulário de renda (Salário)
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

  // Estado da calculadora CLT (Salário Bruto -> Descontos -> Líquido)
  const [grossInput, setGrossInput] = useState("3.500,00");
  const [isClt, setIsClt] = useState(true);
  const [dependentsCount, setDependentsCount] = useState(0);
  const [companyDiscounts, setCompanyDiscounts] = useState<
    CompanyDiscountItem[]
  >([]);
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
  const [showHolidaySubView, setShowHolidaySubView] = useState(false);

  // Estado do formulário de evento
  const [eventType, setEventType] =
    useState<PayEventRow["event_type"]>("extra");
  const [eventAdjustedDate, setEventAdjustedDate] = useState(todayIso);
  const [eventPayScheduleId, setEventPayScheduleId] = useState("");
  const [skipNextMonthSalary, setSkipNextMonthSalary] = useState(true);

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
    setWizardStep(1);
    setShowAdvancedOptions(false);
    setShowHolidaySubView(false);
  }

  function openNewScheduleModal() {
    resetScheduleForm();
    setShowScheduleModal(true);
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

    setShowAdvancedOptions(false);
    setShowHolidaySubView(false);
    setWizardStep(1);
    setShowScheduleModal(true);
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
    setShowAdvancedOptions(true);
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
    setShowAdvancedOptions(true);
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
    setScheduleSaveFeedback("idle");
    const res = await createPayScheduleAction(prev, fd);
    if (res.message) {
      setNotice({ variant: res.ok ? "success" : "error", text: res.message });
    }
    if (res.ok) {
      setScheduleSaveFeedback("success");
      window.setTimeout(() => {
        setScheduleSaveFeedback("idle");
        setShowScheduleModal(false);
        resetScheduleForm();
        selectTab("incomes");
      }, 280);
    } else {
      setScheduleSaveFeedback("error");
      window.setTimeout(() => setScheduleSaveFeedback("idle"), 380);
    }
    return res;
  }, null);

  const [eventState, eventAction, isSavingEvent] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    setEventSaveFeedback("idle");
    const res = await createPayEventAction(prev, fd);
    if (res.message) {
      setNotice({ variant: res.ok ? "success" : "error", text: res.message });
    }
    if (res.ok) {
      setEventSaveFeedback("success");
      window.setTimeout(() => {
        setEventSaveFeedback("idle");
        setShowEventModal(false);
        selectTab("events");
      }, 280);
    } else {
      setEventSaveFeedback("error");
      window.setTimeout(() => setEventSaveFeedback("idle"), 380);
    }
    return res;
  }, null);

  const customHolidayEntries: HolidayEntry[] = useMemo(
    () =>
      holidays.map((h) => ({
        date: h.date,
        name: h.name,
        scope: h.scope,
        isRecurringAnnual: h.is_recurring_annual,
      })),
    [holidays],
  );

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

  function getNextPayDateForSchedule(sched: PayScheduleRow): string | null {
    const rule = {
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
    };
    const thisMonthDates = generatePayDatesForMonth(
      rule,
      currentYear,
      currentMonth,
      customHolidayEntries,
    );
    const upcomingThisMonth = thisMonthDates.find(
      (d) => d.adjustedDate >= todayIso,
    );
    if (upcomingThisMonth) return upcomingThisMonth.adjustedDate;

    const nextYm = parseYearMonth(addYearMonths(currentMonthYm, 1));
    const nextMonthDates = generatePayDatesForMonth(
      rule,
      nextYm.year,
      nextYm.month,
      customHolidayEntries,
    );
    return nextMonthDates[0]?.adjustedDate ?? thisMonthDates[0]?.adjustedDate ?? null;
  }

  // Resumo para os cards "Rendas do ciclo" e "Eventos" na aba Resumo
  const activeSchedulesSummary = useMemo(() => {
    const active = schedules.filter((s) => s.is_active);
    let totalMonthlyNetCents = 0;
    for (const s of active) {
      const resolved = resolveScheduleAmountsForMonth(
        mapPayScheduleRowToResolved(s),
        currentMonthYm,
      );
      totalMonthlyNetCents += resolved.monthlyNetCents;
    }
    return {
      activeCount: active.length,
      totalCount: schedules.length,
      totalMonthlyNetCents,
    };
  }, [schedules, currentMonthYm]);

  const eventsQuickSummary = useMemo(() => {
    const upcoming = payEvents
      .filter((ev) => ev.event_type !== "no_salary" && ev.status === "expected")
      .sort((a, b) => a.adjusted_date.localeCompare(b.adjusted_date));
    const nextEvent = upcoming.find((ev) => ev.adjusted_date >= todayIso) ?? upcoming[0] ?? null;
    const totalExpectedCents = upcoming.reduce(
      (sum, ev) => sum + Math.max(0, ev.amount_cents),
      0,
    );
    return {
      totalCount: payEvents.length,
      upcomingCount: upcoming.length,
      nextEvent,
      totalExpectedCents,
    };
  }, [payEvents, todayIso]);

  // Eventos "Previsto" em datas passadas não entram no saldo realizado até confirmação
  const unconfirmedPastEvents = useMemo(
    () =>
      payEvents.filter(
        (ev) =>
          ev.event_type !== "no_salary" &&
          ev.status === "expected" &&
          ev.amount_cents > 0 &&
          ev.adjusted_date < todayIso,
      ),
    [payEvents, todayIso],
  );

  // Integração com o botão "+" global na tela de Salário e Renda
  useEffect(() => {
    const onNewSalary = () => {
      resetScheduleForm();
      setShowScheduleModal(true);
    };
    const onNewEvent = () => {
      setShowEventModal(true);
    };
    const onEscape = () => {
      setShowScheduleModal(false);
      setShowEventModal(false);
    };
    window.addEventListener("meubolso:new-salary", onNewSalary);
    window.addEventListener("meubolso:new-pay-event", onNewEvent);
    window.addEventListener("meubolso:escape", onEscape);
    return () => {
      window.removeEventListener("meubolso:new-salary", onNewSalary);
      window.removeEventListener("meubolso:new-pay-event", onNewEvent);
      window.removeEventListener("meubolso:escape", onEscape);
    };
  });

  const pendingConfirmationBanner =
    unconfirmedPastEvents.length > 0 ? (
      <section
        aria-label="Confirmação de recebimento pendente"
        className="space-y-3 rounded-[20px] border-[0.5px] border-amber-400/35 bg-amber-400/10 p-4 text-[12px]"
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-[var(--fg)]">
              Você recebeu{" "}
              {unconfirmedPastEvents.length === 1
                ? "este evento previsto"
                : "estes eventos previstos"}
              ?
            </p>
            <p className="mt-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
              Eventos marcados como &ldquo;Previsto&rdquo; em datas passadas não
              entram no saldo realizado até você confirmar.
            </p>
          </div>
        </div>
        <ul className="space-y-2">
          {unconfirmedPastEvents.map((ev) => (
            <li
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-[14px] font-medium text-[var(--fg)]">
                  {ev.label}
                </p>
                <p className="text-[12px] tabular-nums text-[var(--fg-muted)]">
                  {formatIsoDateBr(ev.adjusted_date)} ·{" "}
                  <span className="font-medium text-[var(--success)]">
                    {formatMoney(ev.amount_cents)}
                  </span>
                </p>
              </div>
              <Button
                type="button"
                disabled={isMutating}
                onClick={() =>
                  runAction(() => togglePayEventStatusAction(ev.id, "received"))
                }
                className="min-h-8 px-3.5 py-1 text-[12px]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Confirmar
              </Button>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  const safeCycleTotalDays = Math.max(1, cycleSummary.totalDays);
  const cycleElapsedPct = Math.round(
    (Math.max(0, Math.min(safeCycleTotalDays, safeCycleTotalDays - cycleSummary.remainingDays)) /
      safeCycleTotalDays) *
      100,
  );

  const availablePerDayColor =
    cycleSummary.availablePerDayCents < 0
      ? "text-[var(--danger)]"
      : cycleSummary.availablePerDayCents > 0
        ? "text-[var(--success)]"
        : "text-[var(--fg)]";

  const remainingCycleColor =
    cycleSummary.remainingCents < 0
      ? "text-[var(--danger)]"
      : cycleSummary.remainingCents > 0
        ? "text-[var(--success)]"
        : "text-[var(--fg)]";

  const openingBalanceColor =
    cycleSummary.openingBalanceCents < 0
      ? "text-[var(--danger)]"
      : cycleSummary.openingBalanceCents > 0
        ? "text-[var(--success)]"
        : "text-[var(--fg)]";

  return (
    <div className="space-y-4">
      <div className="hidden items-center justify-between lg:flex">
        <h1 className="text-[16px] font-medium text-[var(--fg)]">
          Salário e Renda
        </h1>
      </div>

      <FloatingToast
        message={notice?.text ?? null}
        variant={notice?.variant ?? "success"}
        onDismiss={() => setNotice(null)}
      />

      {/* ABAS EM PÍLULA: RESUMO | RENDAS | EVENTOS */}
      <AnimatedTabBar
        layoutId="payments-main-tabs"
        ariaLabel="Seções de salário e renda"
        activeId={activeTab}
        onSelect={selectTab}
        items={[
          { id: "summary", label: "Resumo" },
          { id: "incomes", label: "Rendas" },
          { id: "events", label: "Eventos" },
        ]}
      />

      <DirectionalSlide slideKey={activeTab} direction={tabDir}>
      {/* ABA 1: RESUMO DO CICLO + RENDAS DO CICLO + ATALHO EVENTOS */}
      {activeTab === "summary" && (
        <div className="space-y-4">
          {pendingConfirmationBanner}

          {/* MESMO CARD PRINCIPAL DA TELA INÍCIO, COM PRÓXIMO PAGAMENTO NA PRIMEIRA LINHA */}
          <section
            aria-label="Ciclo atual"
            className="mb-card p-5"
          >
            {/* Primeira linha: próximo pagamento */}
            <div className="flex items-center justify-between gap-2 pb-4 border-b-[0.5px] border-[var(--border)]">
              <div className="flex min-w-0 items-center gap-2">
                <CalendarClock
                  className="h-4 w-4 shrink-0 text-[var(--accent)]"
                  aria-hidden="true"
                />
                <span className="truncate text-[14px] font-medium text-[var(--fg)] tabular-nums">
                  Próximo pagamento · {formatIsoDateBr(cycleSummary.nextPayDate)}
                </span>
              </div>
              <span className="shrink-0 rounded-full bg-[var(--active-surface)] px-2.5 py-0.5 text-[12px] font-medium tabular-nums text-[var(--accent)]">
                Faltam {cycleSummary.remainingDays}{" "}
                {cycleSummary.remainingDays === 1 ? "dia" : "dias"}
              </span>
            </div>

            {/* Valor principal em 36px */}
            <div className="mt-4">
              <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                Disponível por dia
              </p>
              <p
                className={`mt-1 text-[36px] font-medium leading-[1.08] tracking-tight tabular-nums ${availablePerDayColor}`}
              >
                <MoneyValue cents={cycleSummary.availablePerDayCents} />
              </p>
            </div>

            {/* Sobra no ciclo embaixo */}
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-[12px] font-normal text-[var(--fg-muted)]">
                Sobra no ciclo
              </span>
              <span className={`text-[14px] font-medium tabular-nums ${remainingCycleColor}`}>
                <MoneyValue cents={cycleSummary.remainingCents} />
              </span>
            </div>

            {/* Barra do ciclo com datas e dias restantes */}
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[12px] tabular-nums">
                <span className="font-normal text-[var(--fg-muted)]">
                  {formatIsoDateBr(cycleSummary.cycleStartDate)} →{" "}
                  {formatIsoDateBr(cycleSummary.nextPayDate)}
                </span>
                <span className="font-medium text-[var(--fg)]">
                  Faltam {cycleSummary.remainingDays}{" "}
                  {cycleSummary.remainingDays === 1 ? "dia" : "dias"}
                </span>
              </div>
              <AnimatedProgressBar
                percent={Math.max(4, cycleElapsedPct)}
                trackClassName="h-1.5 bg-[var(--active-surface)]"
                fillClassName="bg-[var(--accent)]"
                ariaLabel="Progresso do ciclo de pagamento"
              />
            </div>

            {/* Linha única: Saldo inicial, Entradas e Saídas */}
            <div className="mt-4 grid grid-cols-3 gap-2 border-t-[0.5px] border-[var(--border)] pt-4 sm:gap-4">
              <div className="min-w-0">
                <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                  Saldo inicial
                </p>
                <p className={`mt-1 truncate text-[14px] font-medium tabular-nums ${openingBalanceColor}`}>
                  <MoneyValue cents={cycleSummary.openingBalanceCents} />
                </p>
              </div>
              <div className="min-w-0 border-l-[0.5px] border-[var(--border)] pl-3 sm:pl-4">
                <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                  Entradas
                </p>
                <p className="mt-1 truncate text-[14px] font-medium tabular-nums text-[var(--success)]">
                  <MoneyValue cents={cycleSummary.totalInflowsCents} prefix="+" />
                </p>
              </div>
              <div className="min-w-0 border-l-[0.5px] border-[var(--border)] pl-3 sm:pl-4">
                <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                  Saídas
                </p>
                <p className="mt-1 truncate text-[14px] font-medium tabular-nums text-[var(--danger)]">
                  <MoneyValue cents={cycleSummary.totalOutflowsCents} prefix="-" />
                </p>
              </div>
            </div>
          </section>

          {/* PREENCHE ÁREA VAZIA: RENDAS DO CICLO (total e quantidade) + EVENTOS (atalho para a aba) */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => selectTab("incomes")}
              className="mb-list-card card-interactive flex w-full items-center justify-between gap-3 p-4 text-left"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[12px]"
                  style={{
                    backgroundColor: "rgba(74, 222, 154, 0.16)",
                    color: "#4ADE9A",
                  }}
                  aria-hidden="true"
                >
                  <Banknote className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-medium text-[var(--fg)]">
                    Rendas do ciclo
                  </p>
                  <p className="mt-0.5 truncate text-[12px] font-normal text-[var(--fg-muted)]">
                    {activeSchedulesSummary.activeCount === 0
                      ? "Nenhuma renda ativa"
                      : `${activeSchedulesSummary.activeCount} ${
                          activeSchedulesSummary.activeCount === 1
                            ? "renda ativa"
                            : "rendas ativas"
                        }`}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <p className="text-[16px] font-medium tabular-nums text-[var(--success)]">
                  <MoneyValue cents={activeSchedulesSummary.totalMonthlyNetCents} />
                </p>
                <p className="mt-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
                  líquido/mês
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => selectTab("events")}
              className="mb-list-card card-interactive flex w-full items-center justify-between gap-3 p-4 text-left"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[12px]"
                  style={{
                    backgroundColor: "rgba(63, 182, 160, 0.16)",
                    color: "#3FB6A0",
                  }}
                  aria-hidden="true"
                >
                  <Sparkles className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-medium text-[var(--fg)]">
                    Eventos
                  </p>
                  <p className="mt-0.5 truncate text-[12px] font-normal text-[var(--fg-muted)]">
                    {eventsQuickSummary.nextEvent
                      ? `Próximo: ${eventsQuickSummary.nextEvent.label} · ${formatIsoDateBr(eventsQuickSummary.nextEvent.adjusted_date)}`
                      : eventsQuickSummary.totalCount > 0
                        ? `${eventsQuickSummary.totalCount} ${eventsQuickSummary.totalCount === 1 ? "evento registrado" : "eventos registrados"}`
                        : "13º salário, férias e extras"}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right">
                {eventsQuickSummary.upcomingCount > 0 ? (
                  <>
                    <p className="text-[14px] font-medium tabular-nums text-[var(--success)]">
                      <MoneyValue cents={eventsQuickSummary.totalExpectedCents} prefix="+" />
                    </p>
                    <p className="mt-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
                      {eventsQuickSummary.upcomingCount}{" "}
                      {eventsQuickSummary.upcomingCount === 1 ? "previsto" : "previstos"}
                    </p>
                  </>
                ) : (
                  <span className="rounded-full bg-[var(--active-surface)] px-3 py-1 text-[12px] font-medium text-[var(--accent)]">
                    Abrir
                  </span>
                )}
              </div>
            </button>
          </div>
        </div>
      )}

      {/* ABA 2: LISTA RESUMIDA DE RENDAS (DETALHES ABREM AO TOCAR) */}
      {activeTab === "incomes" && (
        <div className="space-y-3">
          {schedules.length === 0 ? (
            <div className="mb-list-card p-8 text-center">
              <p className="text-[15px] font-medium text-[var(--fg)]">
                Nenhuma renda cadastrada ainda
              </p>
              <p className="mt-1 text-[12px] font-normal text-[var(--fg-muted)]">
                Toque no botão &ldquo;+&rdquo; ou abaixo para configurar seu salário e
                datas de recebimento.
              </p>
              <Button
                type="button"
                onClick={openNewScheduleModal}
                className="mt-4 text-[14px]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nova renda
              </Button>
            </div>
          ) : (
            <ul className="space-y-3">
              {schedules.map((sched, schedIdx) => {
                const resolvedSchedule = mapPayScheduleRowToResolved(sched);
                const resolvedCurrent = resolveScheduleAmountsForMonth(
                  resolvedSchedule,
                  currentMonthYm,
                );
                const schedLoans = resolvedSchedule.cltLoans ?? [];
                const schedAdjustments =
                  resolvedSchedule.salaryAdjustments ?? [];
                const nextPayDate = getNextPayDateForSchedule(sched);
                const isExpanded = Boolean(expandedScheduleIds[sched.id]);

                const companyDiscountsList: CompanyDiscountItem[] = Array.isArray(
                  sched.company_discounts,
                )
                  ? sched.company_discounts
                      .filter(
                        (item): item is { label: string; amountCents: number } =>
                          Boolean(item) &&
                          typeof item === "object" &&
                          typeof (item as Record<string, unknown>).label ===
                            "string" &&
                          typeof (item as Record<string, unknown>)
                            .amountCents === "number",
                      )
                      .map((item) => ({
                        label: item.label,
                        amountCents: item.amountCents,
                      }))
                  : [];

                return (
                  <li key={sched.id}>
                    <StaggerCard
                      index={schedIdx}
                      onceKey={`pay-sched:${sched.id}`}
                      className={`mb-list-card overflow-hidden ${!sched.is_active ? "opacity-60" : ""}`}
                    >
                    <div className="p-4 sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedScheduleIds((prev) => ({
                              ...prev,
                              [sched.id]: !prev[sched.id],
                            }))
                          }
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-[15px] font-medium text-[var(--fg)]">
                              {sched.name}
                            </h2>
                            <span className="rounded-full bg-[var(--active-surface)] px-2.5 py-0.5 text-[12px] font-normal text-[var(--accent)]">
                              {FREQUENCY_LABELS[sched.frequency]}
                            </span>
                            {!sched.is_active && (
                              <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
                                Pausada
                              </span>
                            )}
                          </div>

                          <p className="mt-1.5 text-[28px] font-medium leading-[1.15] tabular-nums text-[var(--success)]">
                            {formatMoney(resolvedCurrent.monthlyNetCents)}
                            <span className="ml-1.5 text-[12px] font-normal text-[var(--fg-muted)]">
                              /mês líquido
                            </span>
                          </p>

                          {sched.frequency === "biweekly" &&
                            resolvedCurrent.q1NetCents !== null &&
                            resolvedCurrent.q2NetCents !== null && (
                              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] font-normal tabular-nums text-[var(--fg)]">
                                <span className="whitespace-nowrap">
                                  <span className="text-[var(--fg-muted)]">1ª quinzena:</span>{" "}
                                  <span className="font-medium">
                                    {formatMoney(resolvedCurrent.q1NetCents)}
                                  </span>
                                </span>
                                <span className="whitespace-nowrap">
                                  <span className="text-[var(--fg-muted)]">2ª quinzena:</span>{" "}
                                  <span className="font-medium">
                                    {formatMoney(resolvedCurrent.q2NetCents)}
                                  </span>
                                </span>
                              </div>
                            )}

                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--fg-muted)]">
                            {nextPayDate && (
                              <span className="font-medium text-[var(--accent)] tabular-nums">
                                Próx. data: {formatIsoDateBr(nextPayDate)}
                              </span>
                            )}
                            <span className="font-normal text-[var(--fg-muted)]">
                              {isExpanded ? "Ocultar detalhes" : "Ver detalhes"}
                            </span>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            disabled={isMutating}
                            aria-label={`Editar regra ${sched.name}`}
                            title="Editar"
                            onClick={() => startEditingSchedule(sched)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={isMutating}
                            aria-label={
                              sched.is_active ? "Pausar regra" : "Ativar regra"
                            }
                            title={sched.is_active ? "Pausar" : "Ativar"}
                            onClick={() =>
                              runAction(() =>
                                togglePayScheduleAction(
                                  sched.id,
                                  !sched.is_active,
                                ),
                              )
                            }
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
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
                            title="Remover"
                            onClick={() => {
                              if (editingScheduleId === sched.id) {
                                resetScheduleForm();
                              }
                              runAction(() => deletePayScheduleAction(sched.id));
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--danger)] hover:bg-[var(--surface-muted)]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* DETALHES EXPANSÍVEIS COM ALTURA ANIMADA */}
                    <CollapsibleSection open={isExpanded}>
                      <div className="space-y-3 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)]/55 p-4 text-[14px] sm:p-5">
                        {sched.gross_amount_cents !== null && (
                          <div className="space-y-1.5 tabular-nums">
                            <div className="flex justify-between text-[var(--fg)]">
                              <span className="font-normal">Salário bruto</span>
                              <span className="font-medium">
                                {formatMoney(sched.gross_amount_cents)}
                              </span>
                            </div>
                            {sched.inss_cents > 0 && (
                              <div className="flex justify-between text-[12px] text-[var(--fg-muted)]">
                                <span>INSS CLT</span>
                                <span className="text-[var(--danger)]">
                                  {formatMoney(sched.inss_cents, { prefix: "-" })}
                                </span>
                              </div>
                            )}
                            {sched.irrf_cents > 0 && (
                              <div className="flex justify-between text-[12px] text-[var(--fg-muted)]">
                                <span>IRRF CLT</span>
                                <span className="text-[var(--danger)]">
                                  {formatMoney(sched.irrf_cents, { prefix: "-" })}
                                </span>
                              </div>
                            )}
                            {companyDiscountsList.map((d, idx) => (
                              <div
                                key={`${d.label}-${idx}`}
                                className="flex justify-between text-[12px] text-[var(--fg-muted)]"
                              >
                                <span>{d.label}</span>
                                <span className="text-[var(--danger)]">
                                  {formatMoney(d.amountCents, { prefix: "-" })}
                                </span>
                              </div>
                            ))}
                            {resolvedCurrent.activeLoanTotalCents > 0 && (
                              <div className="flex justify-between text-[12px] text-[var(--fg-muted)]">
                                <span>Empréstimos CLT ativos neste mês</span>
                                <span className="text-[var(--danger)]">
                                  {formatMoney(resolvedCurrent.activeLoanTotalCents, { prefix: "-" })}
                                </span>
                              </div>
                            )}
                            <div className="flex justify-between border-t-[0.5px] border-[var(--border)] pt-2 text-[14px] font-medium text-[var(--fg)]">
                              <span>Líquido neste mês</span>
                              <span className="text-[var(--success)]">
                                {formatMoney(resolvedCurrent.monthlyNetCents)}
                              </span>
                            </div>
                          </div>
                        )}

                        {schedLoans.length > 0 && (
                          <div className="space-y-2 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-3 text-[12px]">
                            <p className="font-medium text-[var(--fg)]">
                              Empréstimos CLT ({schedLoans.length})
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
                                  ? `${formatYmBr(loan.startMonth)} a ${formatYmBr(loan.endMonth)}`
                                  : loan.startMonth
                                    ? `a partir de ${formatYmBr(loan.startMonth)}`
                                    : loan.endMonth
                                      ? `até ${formatYmBr(loan.endMonth)}`
                                      : "sem prazo final";
                              return (
                                <div
                                  key={loan.id}
                                  className="flex flex-wrap items-center justify-between gap-2"
                                >
                                  <span className="text-[var(--fg)]">
                                    <span className="font-medium">{loan.label}</span>{" "}
                                    <span className="text-[var(--fg-muted)]">
                                      ({periodText})
                                    </span>{" "}
                                    {startsFuture ? (
                                      <span className="rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[11px] font-normal text-[var(--accent)]">
                                        Agendado
                                      </span>
                                    ) : endedPast ? (
                                      <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-normal text-[var(--fg-muted)]">
                                        Encerrado
                                      </span>
                                    ) : activeNow ? (
                                      <span className="rounded-full bg-[var(--success)]/15 px-2 py-0.5 text-[11px] font-normal text-[var(--success)]">
                                        Ativo
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="font-medium tabular-nums text-[var(--danger)]">
                                    {formatMoney(loan.totalCents, { prefix: "-" })}/mês
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {schedAdjustments.length > 0 && (
                          <div className="space-y-2 rounded-[16px] border-[0.5px] border-[var(--success)]/25 bg-[var(--success)]/8 p-3 text-[12px]">
                            <p className="font-medium text-[var(--success)]">
                              Aumentos programados ({schedAdjustments.length})
                            </p>
                            {schedAdjustments.map((adj) => {
                              const resolvedInAdjMonth =
                                resolveScheduleAmountsForMonth(
                                  resolvedSchedule,
                                  adj.effectiveMonth,
                                );
                              return (
                                <div
                                  key={adj.id}
                                  className="flex flex-wrap items-center justify-between gap-2"
                                >
                                  <span className="text-[var(--fg)]">
                                    <span className="font-medium">{adj.label}</span> (desde{" "}
                                    {formatYmBr(adj.effectiveMonth)} · bruto{" "}
                                    {formatMoney(adj.grossSalaryCents)})
                                  </span>
                                  <span className="font-medium tabular-nums text-[var(--success)]">
                                    {formatMoney(
                                      resolvedInAdjMonth.monthlyNetCents,
                                    )}
                                    /mês
                                    {resolvedInAdjMonth.activeLoanTotalCents >
                                      0 && (
                                      <span className="ml-1 text-[11px] font-normal text-[var(--fg-muted)]">
                                        (base{" "}
                                        {formatMoney(adj.netBeforeLoansCents)})
                                      </span>
                                    )}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <p className="text-[12px] text-[var(--fg-muted)]">
                          Regra:{" "}
                          {sched.rule_type === "nth_business_day"
                            ? `${sched.day_value}º dia útil${sched.count_saturday ? " (com sábado)" : " (sem sábado)"}`
                            : `Dia ${sched.day_value}${sched.second_day_value ? ` e ${sched.second_day_value}` : ""}`}
                          {sched.postpone_if_saturday
                            ? " · Adia se sábado"
                            : sched.anticipate_non_business_day
                              ? " · Antecipa se não útil"
                              : ""}
                        </p>
                      </div>
                    </CollapsibleSection>
                    </StaggerCard>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* ABA 3: LISTA DE EVENTOS ESPECIAIS */}
      {activeTab === "events" && (
        <div className="space-y-3">
          {pendingConfirmationBanner}
          {payEvents.length === 0 ? (
            <div className="mb-list-card p-8 text-center">
              <p className="text-[15px] font-medium text-[var(--fg)]">
                Nenhum evento registrado ainda
              </p>
              <p className="mt-1 text-[12px] font-normal text-[var(--fg-muted)]">
                Cadastre 13º salário, férias, saque-aniversário, renda extra ou
                mês sem salário.
              </p>
              <Button
                type="button"
                onClick={() => setShowEventModal(true)}
                className="mt-4 text-[14px]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Novo evento
              </Button>
            </div>
          ) : (
            <div className="mb-list-card overflow-hidden">
              <ul className="divide-y-[0.5px] divide-[var(--border)]">
                {payEvents.map((ev, evIdx) => {
                  const isPastUnconfirmed =
                    ev.event_type !== "no_salary" &&
                    ev.status === "expected" &&
                    ev.amount_cents > 0 &&
                    ev.adjusted_date < todayIso;
                  const isReceived = ev.status === "received";
                  return (
                    <li key={ev.id}>
                      <StaggerCard
                        index={evIdx}
                        onceKey={`pay-ev:${ev.id}`}
                        className={`flex items-center justify-between gap-3 px-4 py-3.5 transition-opacity ${
                          isReceived ? "opacity-55" : ""
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[12px]"
                            style={{
                              backgroundColor: isPastUnconfirmed
                                ? "rgba(251, 191, 36, 0.16)"
                                : "rgba(74, 222, 154, 0.16)",
                              color: isPastUnconfirmed ? "#FBBF24" : "#4ADE9A",
                            }}
                            aria-hidden="true"
                          >
                            <Sparkles className="h-[18px] w-[18px]" />
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`truncate text-[14px] font-medium text-[var(--fg)] ${
                                isReceived ? "line-through" : ""
                              }`}
                            >
                              {ev.label}
                            </p>
                            <p className="mt-0.5 truncate text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
                              {formatIsoDateBr(ev.adjusted_date)} ·{" "}
                              {EVENT_TYPE_LABELS[ev.event_type]}
                              {isPastUnconfirmed ? " · confirmar" : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-[14px] font-medium tabular-nums text-[var(--success)]">
                            {ev.event_type === "no_salary"
                              ? "Sem renda"
                              : formatMoney(ev.amount_cents, { prefix: "+" })}
                          </span>

                          {ev.event_type !== "no_salary" && (
                            <button
                              type="button"
                              disabled={isMutating}
                              aria-label={
                                isReceived
                                  ? `Marcar ${ev.label} como previsto`
                                  : `Marcar ${ev.label} como recebido`
                              }
                              title={isReceived ? "Recebido" : "Marcar como recebido"}
                              onClick={() =>
                                runAction(() =>
                                  togglePayEventStatusAction(
                                    ev.id,
                                    isReceived ? "expected" : "received",
                                  ),
                                )
                              }
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                                isReceived
                                  ? "text-[var(--success)]"
                                  : isPastUnconfirmed
                                    ? "text-amber-300 hover:text-[var(--success)]"
                                    : "text-[var(--fg-muted)] hover:text-[var(--success)]"
                              }`}
                            >
                              {isReceived ? (
                                <AnimatedCheckIcon checked size={18} />
                              ) : (
                                <Circle
                                  className="h-[18px] w-[18px]"
                                  strokeWidth={1.6}
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isMutating}
                            aria-label={`Excluir evento ${ev.label}`}
                            onClick={() =>
                              runAction(() => deletePayEventAction(ev.id))
                            }
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </StaggerCard>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
      </DirectionalSlide>

      {/* MODAL DE CADASTRO / EDIÇÃO DE RENDA EM 3 ETAPAS */}
      <MotionSheet
        open={showScheduleModal}
        onClose={() => {
          setShowHolidaySubView(false);
          setShowScheduleModal(false);
        }}
        ariaLabelledBy="schedule-wizard-title"
        maxWidthClass="max-w-lg"
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        <div className="shrink-0 px-4 pb-3 pt-1 sm:px-5 sm:pt-2">
          <div className="flex items-center justify-between gap-2">
            {showHolidaySubView ? (
              <button
                type="button"
                onClick={() => setShowHolidaySubView(false)}
                className="inline-flex items-center gap-1.5 text-[16px] font-medium text-[var(--fg)] transition-opacity hover:opacity-80"
              >
                <ChevronLeft className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <span id="schedule-wizard-title">Feriado e fim de semana</span>
              </button>
            ) : (
              <h2
                id="schedule-wizard-title"
                className="truncate text-[16px] font-medium text-[var(--fg)]"
              >
                {editingScheduleId
                  ? `Editar renda · ${scheduleName}`
                  : "Nova renda"}
              </h2>
            )}
            <button
              type="button"
              aria-label="Fechar cadastro"
              onClick={() => {
                setShowHolidaySubView(false);
                setShowScheduleModal(false);
              }}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* INDICADOR DE PASSOS: 3 círculos ligados por linha */}
          {!showHolidaySubView && (
            <nav
              aria-label="Etapas do cadastro de renda"
              className="mt-3.5 flex items-start justify-between px-2"
            >
              {(
                [
                  { step: 1, label: "Salário" },
                  { step: 2, label: "Descontos" },
                  { step: 3, label: "Data" },
                ] as const
              ).map((item, idx) => {
                const isDone = wizardStep > item.step;
                const isCurrent = wizardStep === item.step;
                const lineDone = wizardStep > item.step;
                return (
                  <div
                    key={item.step}
                    className={`flex items-start ${idx < 2 ? "flex-1" : "shrink-0"}`}
                  >
                    <button
                      type="button"
                      onClick={() => setWizardStep(item.step)}
                      aria-current={isCurrent ? "step" : undefined}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <span
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-medium transition-colors ${
                          isDone
                            ? "bg-[var(--accent)] text-[#0B1020]"
                            : isCurrent
                              ? "bg-[var(--fab-bg)] text-[#E8ECF4]"
                              : "border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)]"
                        }`}
                      >
                        {isDone ? (
                          <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                        ) : (
                          item.step
                        )}
                      </span>
                      <span
                        className={`text-[12px] leading-none ${
                          isCurrent || isDone
                            ? "font-medium text-[var(--fg)]"
                            : "font-normal text-[var(--fg-muted)]"
                        }`}
                      >
                        {item.label}
                      </span>
                    </button>

                    {idx < 2 && (
                      <div
                        aria-hidden="true"
                        className={`mx-2 mt-3.5 h-[1.5px] flex-1 rounded-full transition-colors ${
                          lineDone ? "bg-[var(--accent)]" : "bg-[var(--border)]"
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </nav>
          )}
        </div>

        <form
          action={scheduleAction}
          onSubmit={(e) => {
            if (wizardStep !== 3 || showHolidaySubView) {
              e.preventDefault();
            }
          }}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {/* Inputs sempre montados no form para preservar todos os valores em qualquer etapa ou subtela */}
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
          <input
            type="checkbox"
            name="isClt"
            checked={isClt}
            readOnly
            className="sr-only"
          />
          <input
            type="hidden"
            name="dependentsCount"
            value={String(dependentsCount)}
          />
          <input
            type="checkbox"
            name="hasCltLoan"
            checked={hasCltLoan}
            readOnly
            className="sr-only"
          />
          <input
            type="checkbox"
            name="countSaturday"
            checked={countSaturday}
            readOnly
            className="sr-only"
          />
          <input
            type="checkbox"
            name="anticipateNonBusinessDay"
            checked={anticipateNonBusinessDay}
            readOnly
            className="sr-only"
          />
          <input
            type="checkbox"
            name="postponeIfSaturday"
            checked={postponeIfSaturday}
            readOnly
            className="sr-only"
          />

          <div className="panel-scroll-body space-y-3.5 px-4 pb-4 pt-1 sm:px-5">
            {/* SUBTELA: FERIADO E FIM DE SEMANA */}
            {showHolidaySubView && (
              <div className="space-y-3">
                <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                  Defina como ajustar a data quando o pagamento cair em sábado, domingo ou feriado.
                </p>

                <div className="divide-y divide-[var(--border)] rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)]">
                  <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <span className="text-[14px] font-normal text-[var(--fg)]">
                      Contar sábado como dia útil
                    </span>
                    <AnimatedSwitch
                      checked={countSaturday}
                      ariaLabel="Contar sábado como dia útil"
                      activeColorClass="bg-[var(--fab-bg)]"
                      onToggle={() => setCountSaturday((prev) => !prev)}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <span className="text-[14px] font-normal text-[var(--fg)]">
                      Antecipar se cair em feriado ou fim de semana
                    </span>
                    <AnimatedSwitch
                      checked={anticipateNonBusinessDay}
                      ariaLabel="Antecipar se cair em feriado ou fim de semana"
                      activeColorClass="bg-[var(--fab-bg)]"
                      onToggle={() =>
                        setAnticipateNonBusinessDay((prev) => !prev)
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <span className="text-[14px] font-normal text-[var(--fg)]">
                      Adiar para o próximo dia útil se cair no sábado
                    </span>
                    <AnimatedSwitch
                      checked={postponeIfSaturday}
                      ariaLabel="Adiar para o próximo dia útil se cair no sábado"
                      activeColorClass="bg-[var(--fab-bg)]"
                      onToggle={() => setPostponeIfSaturday((prev) => !prev)}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ETAPA 1: SALÁRIO */}
            <div
              className={
                !showHolidaySubView && wizardStep === 1 ? "space-y-3.5" : "hidden"
              }
            >
              <Input
                name="name"
                label="Nome da renda"
                value={scheduleName}
                onChange={(e) => setScheduleName(e.target.value)}
                placeholder="Ex.: Salário CLT, Pró-labore"
                required
                error={scheduleState?.fieldErrors?.name}
              />

              {/* Salário bruto em fonte grande */}
              <div className="space-y-1">
                <label
                  htmlFor="schedule-gross-amount"
                  className="block text-[12px] font-normal leading-4 text-[var(--fg-muted)]"
                >
                  Salário bruto mensal
                </label>
                <div className="flex items-baseline justify-center gap-1.5 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 focus-within:border-[var(--accent)]">
                  <span
                    aria-hidden="true"
                    className="text-[18px] font-normal text-[var(--fg-muted)]"
                  >
                    R$
                  </span>
                  <input
                    id="schedule-gross-amount"
                    name="grossAmount"
                    inputMode="decimal"
                    value={grossInput}
                    onChange={(e) => setGrossInput(e.target.value)}
                    placeholder="3.500,00"
                    required
                    className="w-48 bg-transparent text-center text-[32px] font-medium leading-none tracking-tight tabular-nums text-[var(--fg)] placeholder:text-[var(--fg-muted)]/40 focus:outline-none"
                  />
                </div>
                {scheduleState?.fieldErrors?.defaultAmountCents && (
                  <p
                    role="alert"
                    className="anim-shake text-[12px] font-medium text-[var(--danger)]"
                  >
                    {scheduleState.fieldErrors.defaultAmountCents}
                  </p>
                )}
              </div>

              {/* Bloco Calcular descontos CLT (INSS + IRRF) com interruptor e dependentes */}
              <div className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-normal text-[var(--fg)]">
                      Calcular descontos CLT (INSS + IRRF)
                    </p>
                    {isClt && (cltPreview.inssCents > 0 || cltPreview.irrfCents > 0) && (
                      <p className="mt-0.5 text-[12px] font-normal tabular-nums text-[var(--fg-muted)]">
                        INSS {formatMoney(cltPreview.inssCents)} · IRRF{" "}
                        {formatMoney(cltPreview.irrfCents)}
                      </p>
                    )}
                  </div>
                  <AnimatedSwitch
                    checked={isClt}
                    ariaLabel="Calcular descontos CLT (INSS + IRRF)"
                    activeColorClass="bg-[var(--fab-bg)]"
                    onToggle={() => setIsClt((prev) => !prev)}
                  />
                </div>

                <CollapsibleSection open={isClt}>
                  <div className="mt-3 flex items-center justify-between gap-3 border-t-[0.5px] border-[var(--border)] pt-3">
                    <label
                      htmlFor="schedule-dependents"
                      className="text-[13px] font-normal text-[var(--fg-muted)]"
                    >
                      Dependentes (IRRF)
                    </label>
                    <input
                      id="schedule-dependents"
                      type="number"
                      min={0}
                      max={20}
                      value={dependentsCount}
                      onChange={(e) =>
                        setDependentsCount(
                          Math.max(
                            0,
                            Math.min(20, Number(e.target.value) || 0),
                          ),
                        )
                      }
                      className="h-10 w-20 rounded-[14px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2 text-center text-[14px] font-normal tabular-nums text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </CollapsibleSection>
              </div>
            </div>

            {/* ETAPA 2: DESCONTOS + OPÇÕES AVANÇADAS */}
            <div
              className={
                !showHolidaySubView && wizardStep === 2 ? "space-y-3.5" : "hidden"
              }
            >
              <div className="space-y-3">
                <p className="text-[12px] font-normal text-[var(--fg-muted)]">
                  Descontos da empresa (opcional)
                </p>

                {/* Atalhos como chips */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const vt6 = Math.round(
                        cltPreview.grossSalaryCents * 0.06,
                      );
                      if (vt6 > 0)
                        addCompanyDiscount("Vale-Transporte (6%)", vt6);
                    }}
                    className="inline-flex h-8 items-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--accent)]/60"
                  >
                    + VT (6%)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewDiscountLabel("Plano de Saúde");
                      setNewDiscountAmount("150,00");
                    }}
                    className="inline-flex h-8 items-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--accent)]/60"
                  >
                    + Plano de Saúde
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewDiscountLabel("Vale-Refeição");
                      setNewDiscountAmount("50,00");
                    }}
                    className="inline-flex h-8 items-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--accent)]/60"
                  >
                    + VR / VA
                  </button>
                </div>

                {/* Nome e valor lado a lado + botão Adicionar */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label="Nome do desconto"
                    value={newDiscountLabel}
                    onChange={(e) => setNewDiscountLabel(e.target.value)}
                    placeholder="Nome"
                    className="h-[46px] min-w-0 flex-1 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-normal text-[var(--fg)] placeholder:text-[var(--fg-muted)]/60 focus:border-[var(--accent)] focus:outline-none"
                  />
                  <input
                    type="text"
                    aria-label="Valor do desconto"
                    inputMode="decimal"
                    value={newDiscountAmount}
                    onChange={(e) => setNewDiscountAmount(e.target.value)}
                    placeholder="120,00"
                    className="h-[46px] w-[96px] shrink-0 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-normal tabular-nums text-[var(--fg)] placeholder:text-[var(--fg-muted)]/60 focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const cents = safeParseCents(newDiscountAmount);
                      if (newDiscountLabel.trim() && cents > 0) {
                        addCompanyDiscount(newDiscountLabel, cents);
                        setNewDiscountLabel("");
                        setNewDiscountAmount("");
                      }
                    }}
                    className="inline-flex h-[46px] shrink-0 items-center justify-center rounded-full bg-[var(--active-surface)] px-3.5 text-[13px] font-medium text-[var(--accent)] transition-opacity hover:brightness-110"
                  >
                    Adicionar
                  </button>
                </div>

                {companyDiscounts.length > 0 && (
                  <ul className="divide-y divide-[var(--border)] rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)]">
                    {companyDiscounts.map((item, idx) => (
                      <li
                        key={`${item.label}-${idx}`}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-[14px]"
                      >
                        <span className="truncate font-normal text-[var(--fg)]">
                          {item.label}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="font-medium tabular-nums text-[var(--danger)]">
                            {formatMoney(item.amountCents, { prefix: "-" })}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remover ${item.label}`}
                            onClick={() =>
                              setCompanyDiscounts((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* OPÇÕES AVANÇADAS (começa FECHADA) */}
              <div className="overflow-hidden rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)]">
                <button
                  type="button"
                  aria-expanded={showAdvancedOptions}
                  onClick={() => setShowAdvancedOptions((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left text-[14px] font-medium text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]/40"
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal
                      className="h-4 w-4 text-[var(--accent)]"
                      aria-hidden="true"
                    />
                    <span>Opções avançadas</span>
                    {cltLoanDrafts.length + salaryAdjustmentDrafts.length > 0 && (
                      <span className="rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] tabular-nums">
                        {cltLoanDrafts.length + salaryAdjustmentDrafts.length}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-[var(--fg-muted)] transition-transform ${
                      showAdvancedOptions ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <CollapsibleSection open={showAdvancedOptions}>
                  <div className="space-y-3.5 border-t-[0.5px] border-[var(--border)] p-3.5">
                    {/* Empréstimos CLT */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[14px] font-normal text-[var(--fg)]">
                          Empréstimos CLT na folha
                        </span>
                        <div className="flex items-center gap-2">
                          {hasCltLoan && (
                            <button
                              type="button"
                              onClick={addLoanDraft}
                              className="inline-flex h-7 items-center gap-1 rounded-full bg-[var(--active-surface)] px-2.5 text-[12px] font-medium text-[var(--accent)]"
                            >
                              <Plus className="h-3 w-3" aria-hidden="true" />
                              Adicionar
                            </button>
                          )}
                          <AnimatedSwitch
                            checked={hasCltLoan}
                            ariaLabel="Empréstimos CLT na folha"
                            activeColorClass="bg-[var(--fab-bg)]"
                            onToggle={() => {
                              const next = !hasCltLoan;
                              setHasCltLoan(next);
                              if (next && cltLoanDrafts.length === 0) {
                                setCltLoanDrafts([makeEmptyLoanDraft(1)]);
                              }
                            }}
                          />
                        </div>
                      </div>

                      {hasCltLoan &&
                        cltLoanDrafts.map((loan, idx) => (
                          <div
                            key={loan.id}
                            className="space-y-2.5 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13px] font-medium text-[var(--fg)]">
                                Empréstimo #{idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeLoanDraft(loan.id)}
                                aria-label={`Remover empréstimo ${idx + 1}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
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
                              placeholder={`Ex.: Consignado ${idx + 1}`}
                            />

                            {frequency === "biweekly" ? (
                              <div className="grid grid-cols-2 gap-2.5">
                                <Input
                                  id={`loan-${loan.id}-q1`}
                                  label="1ª quinzena (R$)"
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
                                  label="2ª quinzena (R$)"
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
                            ) : (
                              <Input
                                id={`loan-${loan.id}-total`}
                                label="Valor descontado por mês (R$)"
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

                            <div className="grid grid-cols-2 gap-2.5">
                              <MonthPicker
                                label="Começa em"
                                value={loan.startMonth}
                                referenceTodayYm={currentMonthYm}
                                placeholder="Agora"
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
                              />
                              <MonthPicker
                                label="Termina em"
                                value={loan.endMonth}
                                referenceTodayYm={currentMonthYm}
                                placeholder="Sem prazo"
                                align="right"
                                onChange={(nextEnd) =>
                                  updateLoanDraft(loan.id, {
                                    endMonth: nextEnd,
                                    installmentsHelper: "",
                                  })
                                }
                              />
                            </div>

                            <Input
                              id={`loan-${loan.id}-installments`}
                              type="text"
                              inputMode="numeric"
                              label="Ou qtd. de parcelas (calcula mês final)"
                              value={loan.installmentsHelper}
                              placeholder="Ex.: 12"
                              onChange={(e) => {
                                const raw = e.target.value
                                  .replace(/\D/g, "")
                                  .slice(0, 3);
                                const n = Number(raw);
                                const patch: Partial<CltLoanDraft> = {
                                  installmentsHelper: raw,
                                };
                                if (
                                  raw &&
                                  Number.isInteger(n) &&
                                  n >= 1 &&
                                  n <= 420
                                ) {
                                  patch.endMonth = addYearMonths(
                                    loan.startMonth || currentMonthYm,
                                    n - 1,
                                  );
                                }
                                updateLoanDraft(loan.id, patch);
                              }}
                            />
                          </div>
                        ))}
                    </div>

                    {/* Aumento salarial futuro — linha com botão "+ Adicionar" */}
                    <div className="space-y-2.5 border-t-[0.5px] border-[var(--border)] pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-[14px] font-normal text-[var(--fg)]">
                          <TrendingUp
                            className="h-4 w-4 text-[var(--accent)]"
                            aria-hidden="true"
                          />
                          Aumento salarial futuro
                        </span>
                        <button
                          type="button"
                          onClick={addSalaryAdjustmentDraft}
                          className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--active-surface)] px-3 text-[12px] font-medium text-[var(--accent)] transition-opacity hover:brightness-110"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Adicionar
                        </button>
                      </div>

                      {salaryAdjustmentDrafts.map((adj, idx) => (
                        <div
                          key={adj.id}
                          className="space-y-2.5 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-medium text-[var(--success)]">
                              Alteração #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeSalaryAdjustmentDraft(adj.id)}
                              aria-label={`Remover alteração ${idx + 1}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                          <Input
                            id={`adj-${adj.id}-label`}
                            label="Motivo"
                            value={adj.label}
                            onChange={(e) =>
                              updateSalaryAdjustmentDraft(adj.id, {
                                label: e.target.value,
                              })
                            }
                            placeholder="Ex.: Aumento anual"
                          />
                          <div className="grid grid-cols-2 gap-2.5">
                            <MonthPicker
                              label="A partir de"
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
                              id={`adj-${adj.id}-gross`}
                              label={
                                isClt ? "Novo bruto (R$)" : "Novo salário (R$)"
                              }
                              inputMode="decimal"
                              value={adj.grossInput}
                              onChange={(e) =>
                                updateSalaryAdjustmentDraft(adj.id, {
                                  grossInput: e.target.value,
                                })
                              }
                              placeholder="4.200,00"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </CollapsibleSection>
              </div>
            </div>

            {/* ETAPA 3: DATA E RECEBIMENTO */}
            <div
              className={
                !showHolidaySubView && wizardStep === 3 ? "space-y-3.5" : "hidden"
              }
            >
              {/* Como você recebe e Regra de data lado a lado */}
              <div className="grid grid-cols-2 gap-2.5">
                <CustomSelect
                  id="pay-frequency"
                  name="frequency"
                  label="Como você recebe"
                  value={frequency}
                  align="left"
                  onChange={(val) =>
                    handleFrequencyChange(val as PayScheduleRow["frequency"])
                  }
                  options={[
                    { value: "monthly", label: "Mensal (1x por mês)" },
                    { value: "biweekly", label: "Quinzenal (1ª e 2ª)" },
                    { value: "weekly", label: "Semanal" },
                    { value: "custom", label: "Personalizado" },
                  ]}
                />

                <CustomSelect
                  id="pay-rule-type"
                  name="ruleType"
                  label="Regra de data"
                  value={ruleType}
                  align="right"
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

              {/* Qual dia útil e Segundo pagamento lado a lado (segundo só se quinzenal) */}
              <div
                className={
                  frequency === "biweekly" || frequency === "custom"
                    ? "grid grid-cols-2 gap-2.5"
                    : ""
                }
              >
                <Input
                  name="dayValue"
                  type="number"
                  min={1}
                  max={31}
                  value={dayValue}
                  onChange={(e) => setDayValue(e.target.value)}
                  label={
                    ruleType === "nth_business_day"
                      ? "Qual dia útil?"
                      : "Dia principal"
                  }
                  required
                />

                {frequency === "biweekly" && (
                  <Input
                    name="secondDayValue"
                    type="number"
                    min={1}
                    max={31}
                    value={secondDayValue}
                    onChange={(e) => setSecondDayValue(e.target.value)}
                    label="Segundo pagamento"
                  />
                )}

                {frequency === "custom" && (
                  <Input
                    name="customDaysRaw"
                    value={customDaysRaw}
                    onChange={(e) => setCustomDaysRaw(e.target.value)}
                    label="Dias do mês"
                    placeholder="5, 15, 25"
                  />
                )}
              </div>

              {/* Bloco Adiantamento na 1ª quinzena */}
              {frequency === "biweekly" && (
                <div className="space-y-3 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-3.5">
                  <input
                    type="hidden"
                    name="q1AdvanceMode"
                    value={q1AdvanceMode}
                  />
                  <div className="space-y-2">
                    <span className="block text-[12px] font-normal text-[var(--fg-muted)]">
                      Adiantamento na 1ª quinzena
                    </span>
                    <div className="grid grid-cols-2 gap-1 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-1">
                      <button
                        type="button"
                        onClick={() => setQ1AdvanceMode("percent")}
                        aria-pressed={q1AdvanceMode === "percent"}
                        className={`min-h-8 rounded-full px-3 text-[12px] font-medium transition-colors ${
                          q1AdvanceMode === "percent"
                            ? "bg-[var(--segment-active)] text-[#E8ECF4]"
                            : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                        }`}
                      >
                        Porcentagem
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
                        className={`min-h-8 rounded-full px-3 text-[12px] font-medium transition-colors ${
                          q1AdvanceMode === "fixed"
                            ? "bg-[var(--segment-active)] text-[#E8ECF4]"
                            : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                        }`}
                      >
                        Valor exato
                      </button>
                    </div>
                  </div>

                  {q1AdvanceMode === "percent" ? (
                    <CustomSelect
                      id="q1-advance-pct"
                      name="q1AdvancePct"
                      label="Percentual (padrão CLT 40%)"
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
                    <>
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
                        onChange={(e) =>
                          setQ1AdvanceFixedInput(e.target.value)
                        }
                        placeholder="Ex.: 700,00"
                        inputMode="decimal"
                        error={scheduleState?.fieldErrors?.q1AdvanceFixedCents}
                      />
                    </>
                  )}
                </div>
              )}

              {/* Válido a partir de */}
              <DatePicker
                name="effectiveFrom"
                value={effectiveFrom}
                onChange={setEffectiveFrom}
                label="Válido a partir de"
                required
              />

              {/* Linha Feriado e fim de semana · Ajustar > */}
              <button
                type="button"
                onClick={() => setShowHolidaySubView(true)}
                className="flex w-full items-center justify-between gap-3 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-left transition-colors hover:border-[var(--border-strong)]"
              >
                <div className="min-w-0">
                  <p className="text-[14px] font-normal text-[var(--fg)]">
                    Feriado e fim de semana
                  </p>
                  <p className="mt-0.5 truncate text-[12px] font-normal text-[var(--fg-muted)]">
                    {[
                      anticipateNonBusinessDay && "Antecipa não útil",
                      countSaturday && "Sábado útil",
                      postponeIfSaturday && "Adia sábado",
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Sem ajustes automáticos"}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-[var(--accent)]">
                  Ajustar
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </button>
            </div>

            {scheduleState?.message && !scheduleState.ok && (
              <Alert variant="error">{scheduleState.message}</Alert>
            )}
          </div>

          {/* RODAPÉ FIXO: LÍQUIDO PREVISTO (#17303A) + BOTÕES */}
          <div className="shrink-0 space-y-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-3 sm:px-5">
            {!showHolidaySubView && (
              <div className="rounded-[20px] border-[0.5px] border-[var(--accent)]/25 bg-[var(--active-surface)] px-3.5 py-2.5 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-normal text-[var(--fg-muted)]">
                    Líquido previsto ({formatYmBr(currentMonthYm)})
                  </span>
                  <span className="text-[18px] font-medium leading-tight text-[var(--success)]">
                    {formatMoney(cltPreview.netMonthlyCents)}
                  </span>
                </div>
                {frequency === "biweekly" &&
                  cltPreview.q1NetCents !== null &&
                  cltPreview.q2NetCents !== null && (
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
                      <span className="whitespace-nowrap">
                        1ª quinzena:{" "}
                        <span className="font-medium text-[var(--fg)]">
                          {formatMoney(cltPreview.q1NetCents)}
                        </span>
                      </span>
                      <span className="whitespace-nowrap">
                        2ª quinzena:{" "}
                        <span className="font-medium text-[var(--fg)]">
                          {formatMoney(cltPreview.q2NetCents)}
                        </span>
                      </span>
                    </div>
                  )}
              </div>
            )}

            {showHolidaySubView ? (
              <Button
                type="button"
                onClick={() => setShowHolidaySubView(false)}
                className="h-11 w-full rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] hover:brightness-110"
              >
                Voltar para Data
              </Button>
            ) : (
              <div className="flex items-center gap-2.5">
                {wizardStep > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setWizardStep((prev) => (prev === 3 ? 2 : 1))
                    }
                    className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
                  >
                    Voltar
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowScheduleModal(false)}
                    className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
                  >
                    Cancelar
                  </Button>
                )}

                {wizardStep < 3 ? (
                  <Button
                    key="wizard-next-btn"
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setWizardStep((prev) => (prev === 1 ? 2 : 3));
                    }}
                    className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] hover:brightness-110"
                  >
                    <span>Próximo</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : (
                  <Button
                    key="wizard-submit-btn"
                    type="submit"
                    loading={isSavingSchedule}
                    feedbackState={scheduleSaveFeedback}
                    className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] hover:brightness-110"
                  >
                    {scheduleSaveFeedback === "success"
                      ? "Salvo"
                      : editingScheduleId
                        ? "Salvar alterações"
                        : "Salvar renda"}
                  </Button>
                )}
              </div>
            )}
          </div>
        </form>
      </MotionSheet>

      {/* MODAL DE NOVO EVENTO (13º, FÉRIAS, RENDA EXTRA...) */}
      <MotionSheet
        open={showEventModal}
        onClose={() => setShowEventModal(false)}
        ariaLabelledBy="event-modal-title"
        maxWidthClass="max-w-lg"
        panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2.5 pt-1 sm:px-5 sm:pt-2">
          <h2
            id="event-modal-title"
            className="text-[16px] font-medium text-[var(--fg)]"
          >
            Novo evento de pagamento
          </h2>
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => setShowEventModal(false)}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          action={eventAction}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="panel-scroll-body space-y-3.5 px-4 pb-4 pt-1 sm:px-5">
            <input type="hidden" name="planId" value={planId} />

            <div className="grid grid-cols-2 gap-2.5">
              <CustomSelect
                id="event-type"
                name="eventType"
                label="Tipo de evento"
                value={eventType}
                align="left"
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
                    : "Ex.: 1ª parcela do 13º"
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
                  label="Regra afetada (opcional)"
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

            <div className={eventType !== "no_salary" ? "grid grid-cols-2 gap-2.5" : ""}>
              <DatePicker
                name="adjustedDate"
                value={eventAdjustedDate}
                onChange={setEventAdjustedDate}
                label="Data do pagamento"
                align="left"
                required
              />
              {eventType !== "no_salary" && (
                <Input
                  name="amount"
                  label="Valor (R$)"
                  inputMode="decimal"
                  placeholder="1.200,00"
                  required
                />
              )}
            </div>

            <CollapsibleSection open={eventType === "vacation"}>
              <div className="flex items-center justify-between gap-3 rounded-[20px] border-[0.5px] border-[var(--warning)]/35 bg-[var(--warning)]/10 px-3.5 py-3">
                <span className="text-[13px] font-normal text-[var(--fg)]">
                  Não receber salário no mês seguinte (férias CLT)
                </span>
                <input
                  type="checkbox"
                  name="skipNextMonthSalary"
                  checked={skipNextMonthSalary}
                  readOnly
                  className="sr-only"
                />
                <AnimatedSwitch
                  checked={skipNextMonthSalary}
                  ariaLabel="Não receber salário no mês seguinte"
                  activeColorClass="bg-[var(--fab-bg)]"
                  onToggle={() => setSkipNextMonthSalary((prev) => !prev)}
                />
              </div>
            </CollapsibleSection>

            <Input
              name="notes"
              label="Observação (opcional)"
              placeholder="Detalhes do recebimento"
            />

            {eventState?.message && !eventState.ok && (
              <Alert variant="error">{eventState.message}</Alert>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-3 sm:px-5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowEventModal(false)}
              className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              loading={isSavingEvent}
              feedbackState={eventSaveFeedback}
              className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] hover:brightness-110"
            >
              {eventSaveFeedback === "success"
                ? "Evento registrado"
                : "Registrar evento"}
            </Button>
          </div>
        </form>
      </MotionSheet>
    </div>
  );
}
