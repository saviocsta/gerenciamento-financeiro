/**
 * Utilitários de data e hora sempre no fuso padrão America/Sao_Paulo.
 */

export const DEFAULT_TIMEZONE = "America/Sao_Paulo";

const isoDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: DEFAULT_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const brDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: DEFAULT_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const brDateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: DEFAULT_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * Retorna a data civil atual (YYYY-MM-DD) no fuso America/Sao_Paulo.
 */
export function todayIsoInSaoPaulo(now: Date = new Date()): string {
  return isoDateFormatter.format(now);
}

/**
 * Formata um timestamp ISO ou Date para data pt-BR em America/Sao_Paulo.
 */
export function formatDateTimeSaoPaulo(date: Date | string): string {
  const parsed = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Data inválida: ${String(date)}`);
  }
  return brDateTimeFormatter.format(parsed);
}

/**
 * Formata uma data civil YYYY-MM-DD para dd/MM/yyyy sem sofrer deslocamento de fuso.
 */
export function formatIsoDateBr(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    throw new Error(`Data ISO inválida (esperado YYYY-MM-DD): ${isoDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return brDateFormatter.format(utcNoon);
}
