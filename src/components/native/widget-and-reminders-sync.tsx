"use client";

import { useEffect } from "react";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { formatCentsToBrl } from "@/lib/finance/money";
import {
  cancelAllScheduledReminders,
  syncAndroidWidget,
  syncScheduledReminders,
} from "@/lib/native/android-bridge";
import {
  buildScheduledReminders,
  loadReminderPreferences,
  type BillReminderInput,
  type CardStatementReminderInput,
} from "@/lib/reminders/scheduler";

export const LAST_WIDGET_SNAPSHOT_KEY = "meu-bolso:last-widget-snapshot";
export const LAST_REMINDERS_SNAPSHOT_KEY = "meu-bolso:last-reminders-snapshot";

interface WidgetAndRemindersSyncProps {
  availablePerDayCents: number;
  cycleLabel: string;
  bills: BillReminderInput[];
  cardStatements: CardStatementReminderInput[];
}

/**
 * Mantém o widget Android ("Disponível por dia") e os lembretes locais
 * sempre sincronizados com os dados reais do planejamento e com a opção "ocultar valores".
 */
export function WidgetAndRemindersSync({
  availablePerDayCents,
  cycleLabel,
  bills,
  cardStatements,
}: WidgetAndRemindersSyncProps) {
  const { hideValues } = usePrivacy();

  // Sincroniza widget sempre que o valor ou o modo "ocultar valores" mudar
  useEffect(() => {
    const availablePerDayText = formatCentsToBrl(availablePerDayCents);
    try {
      window.localStorage.setItem(
        LAST_WIDGET_SNAPSHOT_KEY,
        JSON.stringify({ availablePerDayText, cycleLabel }),
      );
    } catch {
      // ignora
    }
    void syncAndroidWidget({
      availablePerDayText,
      cycleLabel,
      hidden: hideValues,
    });
  }, [availablePerDayCents, cycleLabel, hideValues]);

  // Sincroniza lembretes de contas e faturas (cancelando automaticamente o que já foi pago
  // e mascarando valores nas notificações quando "Ocultar valores" estiver ativo)
  useEffect(() => {
    try {
      window.localStorage.setItem(
        LAST_REMINDERS_SNAPSHOT_KEY,
        JSON.stringify({ bills, cardStatements }),
      );
    } catch {
      // ignora
    }
    const prefs = loadReminderPreferences();
    if (!prefs.enabled) {
      void cancelAllScheduledReminders();
      return;
    }
    const items = buildScheduledReminders({
      bills,
      cardStatements,
      preferences: prefs,
      nowMs: Date.now(),
      hideValues,
    });
    void syncScheduledReminders(items);
  }, [bills, cardStatements, hideValues]);

  return null;
}
