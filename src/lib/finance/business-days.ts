/**
 * Motor de calendário brasileiro, feriados nacionais/locais e regras de dias úteis.
 * Trabalha estritamente com datas civis ISO (YYYY-MM-DD) sem deslocamento de fuso.
 */

export interface HolidayEntry {
  date: string; // YYYY-MM-DD
  name: string;
  scope: "national" | "state" | "municipal" | "custom";
  isRecurringAnnual?: boolean;
}

export interface BusinessDayOptions {
  countSaturday?: boolean;
  holidays?: ReadonlySet<string>;
}

export interface FixedDayOptions extends BusinessDayOptions {
  anticipateNonBusinessDay?: boolean;
  postponeIfSaturday?: boolean;
}

export interface PayScheduleRule {
  frequency: "monthly" | "biweekly" | "weekly" | "custom";
  ruleType: "fixed_day" | "nth_business_day" | "custom_dates";
  dayValue: number;
  secondDayValue?: number | null;
  customDays?: readonly number[];
  countSaturday?: boolean;
  anticipateNonBusinessDay?: boolean;
  postponeIfSaturday?: boolean;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string | null;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatPartsToIso(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseIsoParts(isoDate: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    throw new Error(`Data ISO inválida: ${isoDate}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function dayOfWeekUtc(isoDate: string): number {
  const { year, month, day } = parseIsoParts(isoDate);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay(); // 0=Dom .. 6=Sáb
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const { year, month, day } = parseIsoParts(isoDate);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatPartsToIso(
    dt.getUTCFullYear(),
    dt.getUTCMonth() + 1,
    dt.getUTCDate(),
  );
}

export function diffDaysIso(startIso: string, endIso: string): number {
  const a = parseIsoParts(startIso);
  const b = parseIsoParts(endIso);
  const msA = Date.UTC(a.year, a.month - 1, a.day, 12, 0, 0);
  const msB = Date.UTC(b.year, b.month - 1, b.day, 12, 0, 0);
  return Math.round((msB - msA) / 86_400_000);
}

/**
 * Calcula a data da Páscoa (algoritmo anônimo gregoriano Meeus/Jones/Butcher).
 */
export function getEasterSundayIso(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return formatPartsToIso(year, month, day);
}

/**
 * Retorna os feriados nacionais brasileiros oficiais (fixos + móveis) para o ano informado.
 */
export function getBrazilianNationalHolidays(year: number): HolidayEntry[] {
  const easter = getEasterSundayIso(year);
  const carnivalMonday = addDaysIso(easter, -48);
  const carnivalTuesday = addDaysIso(easter, -47);
  const goodFriday = addDaysIso(easter, -2);
  const corpusChristi = addDaysIso(easter, 60);

  return [
    { date: `${year}-01-01`, name: "Confraternização Universal", scope: "national", isRecurringAnnual: true },
    { date: carnivalMonday, name: "Carnaval (segunda-feira)", scope: "national" },
    { date: carnivalTuesday, name: "Carnaval (terça-feira)", scope: "national" },
    { date: goodFriday, name: "Sexta-Feira Santa", scope: "national" },
    { date: `${year}-04-21`, name: "Tiradentes", scope: "national", isRecurringAnnual: true },
    { date: `${year}-05-01`, name: "Dia do Trabalho", scope: "national", isRecurringAnnual: true },
    { date: corpusChristi, name: "Corpus Christi", scope: "national" },
    { date: `${year}-09-07`, name: "Independência do Brasil", scope: "national", isRecurringAnnual: true },
    { date: `${year}-10-12`, name: "Nossa Senhora Aparecida", scope: "national", isRecurringAnnual: true },
    { date: `${year}-11-02`, name: "Finados", scope: "national", isRecurringAnnual: true },
    { date: `${year}-11-15`, name: "Proclamação da República", scope: "national", isRecurringAnnual: true },
    { date: `${year}-11-20`, name: "Dia da Consciência Negra", scope: "national", isRecurringAnnual: true },
    { date: `${year}-12-25`, name: "Natal", scope: "national", isRecurringAnnual: true },
  ];
}

/**
 * Monta um conjunto (Set) de datas YYYY-MM-DD de feriados nacionais + locais para os anos solicitados.
 */
export function buildHolidaySet(
  years: readonly number[],
  customHolidays: readonly HolidayEntry[] = [],
): Set<string> {
  const set = new Set<string>();

  for (const year of years) {
    for (const h of getBrazilianNationalHolidays(year)) {
      set.add(h.date);
    }
    for (const custom of customHolidays) {
      if (custom.isRecurringAnnual) {
        const { month, day } = parseIsoParts(custom.date);
        const clampedDay = Math.min(day, daysInMonth(year, month));
        set.add(formatPartsToIso(year, month, clampedDay));
      } else {
        set.add(custom.date);
      }
    }
  }

  return set;
}

export function isBusinessDay(
  isoDate: string,
  options: BusinessDayOptions = {},
): boolean {
  const { countSaturday = false, holidays } = options;
  const dow = dayOfWeekUtc(isoDate);

  if (dow === 0) return false; // Domingo nunca é dia útil
  if (dow === 6 && !countSaturday) return false;
  if (holidays?.has(isoDate)) return false;
  return true;
}

export function previousBusinessDay(
  isoDate: string,
  options: BusinessDayOptions = {},
): string {
  let cursor = isoDate;
  for (let guard = 0; guard < 31; guard += 1) {
    if (isBusinessDay(cursor, options)) {
      return cursor;
    }
    cursor = addDaysIso(cursor, -1);
  }
  return cursor;
}

export function nextBusinessDay(
  isoDate: string,
  options: BusinessDayOptions = {},
): string {
  let cursor = isoDate;
  for (let guard = 0; guard < 31; guard += 1) {
    if (isBusinessDay(cursor, options)) {
      return cursor;
    }
    cursor = addDaysIso(cursor, 1);
  }
  return cursor;
}

/**
 * Calcula o N-ésimo dia útil do mês (com ou sem sábado contando como dia útil).
 */
export function getNthBusinessDayOfMonth(
  year: number,
  month: number,
  n: number,
  options: BusinessDayOptions = {},
): string {
  if (!Number.isInteger(n) || n < 1 || n > 31) {
    throw new RangeError(`N-ésimo dia útil inválido: ${n}`);
  }

  const totalDays = daysInMonth(year, month);
  let count = 0;
  let lastBusiness = formatPartsToIso(year, month, 1);

  for (let day = 1; day <= totalDays; day += 1) {
    const iso = formatPartsToIso(year, month, day);
    if (isBusinessDay(iso, options)) {
      count += 1;
      lastBusiness = iso;
      if (count === n) {
        return iso;
      }
    }
  }

  // Se N exceder o total de dias úteis do mês, retorna o último dia útil do mês
  return lastBusiness;
}

/**
 * Resolve uma data fixa de pagamento no mês aplicando as regras de sábado e dia não útil.
 */
export function resolveFixedPayDate(
  year: number,
  month: number,
  targetDay: number,
  options: FixedDayOptions = {},
): string {
  const {
    countSaturday = false,
    anticipateNonBusinessDay = true,
    postponeIfSaturday = false,
    holidays,
  } = options;

  const clampedDay = Math.min(Math.max(1, targetDay), daysInMonth(year, month));
  const rawIso = formatPartsToIso(year, month, clampedDay);
  const dow = dayOfWeekUtc(rawIso);

  // Regra específica: adiamento se cair no sábado
  if (dow === 6 && postponeIfSaturday) {
    return nextBusinessDay(addDaysIso(rawIso, 1), {
      countSaturday: false,
      holidays,
    });
  }

  if (isBusinessDay(rawIso, { countSaturday, holidays })) {
    return rawIso;
  }

  if (anticipateNonBusinessDay) {
    return previousBusinessDay(rawIso, { countSaturday, holidays });
  }

  return nextBusinessDay(rawIso, { countSaturday, holidays });
}

/**
 * Gera todas as datas de pagamento previstas em um mês (YYYY, 1..12) para uma regra.
 */
export function generatePayDatesForMonth(
  schedule: PayScheduleRule,
  year: number,
  month: number,
  customHolidays: readonly HolidayEntry[] = [],
): { scheduledDate: string; adjustedDate: string }[] {
  const monthStart = formatPartsToIso(year, month, 1);
  const monthEnd = formatPartsToIso(year, month, daysInMonth(year, month));

  if (schedule.effectiveFrom > monthEnd) {
    return [];
  }
  if (schedule.effectiveTo && schedule.effectiveTo < monthStart) {
    return [];
  }

  const holidaySet = buildHolidaySet([year - 1, year, year + 1], customHolidays);
  const fixedOptions: FixedDayOptions = {
    countSaturday: schedule.countSaturday ?? false,
    anticipateNonBusinessDay: schedule.anticipateNonBusinessDay ?? true,
    postponeIfSaturday: schedule.postponeIfSaturday ?? false,
    holidays: holidaySet,
  };

  const results: { scheduledDate: string; adjustedDate: string }[] = [];

  if (schedule.frequency === "weekly") {
    let cursor = schedule.effectiveFrom;
    if (cursor < monthStart) {
      const diff = diffDaysIso(cursor, monthStart);
      const weeksToSkip = Math.ceil(diff / 7);
      cursor = addDaysIso(cursor, weeksToSkip * 7);
    }
    while (cursor <= monthEnd) {
      if (!schedule.effectiveTo || cursor <= schedule.effectiveTo) {
        const parts = parseIsoParts(cursor);
        const adjusted = resolveFixedPayDate(
          parts.year,
          parts.month,
          parts.day,
          fixedOptions,
        );
        results.push({ scheduledDate: cursor, adjustedDate: adjusted });
      }
      cursor = addDaysIso(cursor, 7);
    }
    return results;
  }

  if (schedule.frequency === "biweekly") {
    const days = [
      schedule.dayValue,
      schedule.secondDayValue ?? Math.min(30, schedule.dayValue + 15),
    ].sort((a, b) => a - b);

    for (const targetDay of days) {
      const clamped = Math.min(targetDay, daysInMonth(year, month));
      const scheduled = formatPartsToIso(year, month, clamped);
      if (
        scheduled >= schedule.effectiveFrom &&
        (!schedule.effectiveTo || scheduled <= schedule.effectiveTo)
      ) {
        const adjusted =
          schedule.ruleType === "nth_business_day"
            ? getNthBusinessDayOfMonth(year, month, targetDay, {
                countSaturday: fixedOptions.countSaturday,
                holidays: holidaySet,
              })
            : resolveFixedPayDate(year, month, targetDay, fixedOptions);
        results.push({ scheduledDate: scheduled, adjustedDate: adjusted });
      }
    }
    return results;
  }

  if (schedule.frequency === "custom") {
    const uniqueDays = Array.from(
      new Set(
        (schedule.customDays?.length ? schedule.customDays : [schedule.dayValue])
          .filter((d) => Number.isInteger(d) && d >= 1 && d <= 31),
      ),
    ).sort((a, b) => a - b);

    for (const targetDay of uniqueDays) {
      const clamped = Math.min(targetDay, daysInMonth(year, month));
      const scheduled = formatPartsToIso(year, month, clamped);
      if (
        scheduled >= schedule.effectiveFrom &&
        (!schedule.effectiveTo || scheduled <= schedule.effectiveTo)
      ) {
        const adjusted = resolveFixedPayDate(year, month, targetDay, fixedOptions);
        results.push({ scheduledDate: scheduled, adjustedDate: adjusted });
      }
    }
    return results;
  }

  // Mensal
  if (schedule.ruleType === "nth_business_day") {
    const nthDate = getNthBusinessDayOfMonth(year, month, schedule.dayValue, {
      countSaturday: fixedOptions.countSaturday,
      holidays: holidaySet,
    });
    const finalDate =
      dayOfWeekUtc(nthDate) === 6 && fixedOptions.postponeIfSaturday
        ? nextBusinessDay(addDaysIso(nthDate, 1), {
            countSaturday: false,
            holidays: holidaySet,
          })
        : nthDate;

    if (
      finalDate >= schedule.effectiveFrom &&
      (!schedule.effectiveTo || finalDate <= schedule.effectiveTo)
    ) {
      results.push({ scheduledDate: nthDate, adjustedDate: finalDate });
    }
    return results;
  }

  const clamped = Math.min(schedule.dayValue, daysInMonth(year, month));
  const scheduled = formatPartsToIso(year, month, clamped);
  if (
    scheduled >= schedule.effectiveFrom &&
    (!schedule.effectiveTo || scheduled <= schedule.effectiveTo)
  ) {
    const adjusted = resolveFixedPayDate(year, month, schedule.dayValue, fixedOptions);
    results.push({ scheduledDate: scheduled, adjustedDate: adjusted });
  }
  return results;
}
