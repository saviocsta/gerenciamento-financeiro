/**
 * Motor determinístico de agendamento de lembretes locais de contas e faturas.
 *
 * Regras:
 * - Antecedência configurável (0..7 dias antes do vencimento) e horário (HH:MM em America/Sao_Paulo).
 * - Contas com status "paid" e faturas com status "paid" são automaticamente excluídas
 *   (cancelando o aviso assim que marcadas como pagas).
 */

import { addDaysIso } from "@/lib/finance/business-days";
import { formatCentsToBrl, type Cents } from "@/lib/finance/money";

export interface ReminderPreferences {
  enabled: boolean;
  leadDays: number; // 0 = no dia, 1 = 1 dia antes, etc.
  timeHHMM: string; // ex.: "09:00"
}

export const DEFAULT_REMINDER_PREFERENCES: ReminderPreferences = {
  enabled: false,
  leadDays: 1,
  timeHHMM: "09:00",
};

export const REMINDERS_STORAGE_KEY = "meubolso:reminders:v1";

export interface BillReminderInput {
  id: string;
  description: string;
  amountCents: Cents;
  dueDateIso: string; // YYYY-MM-DD
  status: "paid" | "pending";
}

export interface CardStatementReminderInput {
  cardId: string;
  cardName: string;
  statementMonth: string; // YYYY-MM
  dueDateIso: string; // YYYY-MM-DD
  pendingCents: Cents;
  statementStatus: "open" | "closed" | "paid" | "overdue";
}

export interface ScheduledReminderItem {
  id: number;
  sourceKey: string;
  title: string;
  body: string;
  dueDateIso: string;
  triggerAtMs: number;
  route: string;
}

function hashToPositiveInt32(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Garante faixa segura 10_000..2_000_000_000 para AlarmManager requestCode
  return 10000 + (Math.abs(hash) % 1990000000);
}

/**
 * Converte data civil (YYYY-MM-DD) + horário (HH:MM) no fuso America/Sao_Paulo (-03:00)
 * para timestamp Unix em milissegundos.
 */
export function toSaoPauloTimestampMs(dateIso: string, timeHHMM: string): number {
  const safeTime = /^\d{2}:\d{2}$/.test(timeHHMM) ? timeHHMM : "09:00";
  const parsed = Date.parse(`${dateIso}T${safeTime}:00-03:00`);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function buildScheduledReminders(params: {
  bills: readonly BillReminderInput[];
  cardStatements: readonly CardStatementReminderInput[];
  preferences: ReminderPreferences;
  nowMs: number;
  hideValues?: boolean;
}): ScheduledReminderItem[] {
  const { bills, cardStatements, preferences, nowMs, hideValues = false } = params;
  if (!preferences.enabled) return [];

  const safeLeadDays = Math.max(0, Math.min(15, Math.floor(preferences.leadDays)));
  const items: ScheduledReminderItem[] = [];

  for (const bill of bills) {
    // Cancela automaticamente se já foi marcada como paga
    if (bill.status === "paid" || bill.amountCents <= 0) continue;

    const triggerDateIso = addDaysIso(bill.dueDateIso, -safeLeadDays);
    const triggerAtMs = toSaoPauloTimestampMs(triggerDateIso, preferences.timeHHMM);
    if (triggerAtMs <= nowMs) continue;

    const whenLabel =
      safeLeadDays === 0
        ? "vence hoje"
        : safeLeadDays === 1
          ? "vence amanhã"
          : `vence em ${safeLeadDays} dias`;

    const amountLabel = hideValues
      ? "Valor oculto"
      : formatCentsToBrl(bill.amountCents);
    const sourceKey = `bill:${bill.id}:${bill.dueDateIso}`;
    items.push({
      id: hashToPositiveInt32(sourceKey),
      sourceKey,
      title: `Conta a pagar: ${bill.description}`,
      body: `${amountLabel} — ${whenLabel}.`,
      dueDateIso: bill.dueDateIso,
      triggerAtMs,
      route: "/lancamentos",
    });
  }

  for (const stmt of cardStatements) {
    // Cancela automaticamente se a fatura já está paga ou zerada
    if (stmt.statementStatus === "paid" || stmt.pendingCents <= 0) continue;

    const triggerDateIso = addDaysIso(stmt.dueDateIso, -safeLeadDays);
    const triggerAtMs = toSaoPauloTimestampMs(triggerDateIso, preferences.timeHHMM);
    if (triggerAtMs <= nowMs) continue;

    const whenLabel =
      safeLeadDays === 0
        ? "vence hoje"
        : safeLeadDays === 1
          ? "vence amanhã"
          : `vence em ${safeLeadDays} dias`;

    const amountLabel = hideValues
      ? "Valor oculto"
      : formatCentsToBrl(stmt.pendingCents);
    const sourceKey = `card:${stmt.cardId}:${stmt.statementMonth}`;
    items.push({
      id: hashToPositiveInt32(sourceKey),
      sourceKey,
      title: `Fatura ${stmt.cardName}`,
      body: `${amountLabel} — ${whenLabel}.`,
      dueDateIso: stmt.dueDateIso,
      triggerAtMs,
      route: "/categorias?aba=cartoes",
    });
  }

  // Ordena por disparo mais próximo e limita a 40 agendamentos ativos
  return items.sort((a, b) => a.triggerAtMs - b.triggerAtMs).slice(0, 40);
}

export function loadReminderPreferences(): ReminderPreferences {
  if (typeof window === "undefined") return DEFAULT_REMINDER_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(REMINDERS_STORAGE_KEY);
    if (!raw) return DEFAULT_REMINDER_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<ReminderPreferences>;
    return {
      enabled: Boolean(parsed.enabled),
      leadDays:
        typeof parsed.leadDays === "number" && Number.isFinite(parsed.leadDays)
          ? Math.max(0, Math.min(15, Math.floor(parsed.leadDays)))
          : DEFAULT_REMINDER_PREFERENCES.leadDays,
      timeHHMM:
        typeof parsed.timeHHMM === "string" && /^\d{2}:\d{2}$/.test(parsed.timeHHMM)
          ? parsed.timeHHMM
          : DEFAULT_REMINDER_PREFERENCES.timeHHMM,
    };
  } catch {
    return DEFAULT_REMINDER_PREFERENCES;
  }
}

export function saveReminderPreferences(prefs: ReminderPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}
