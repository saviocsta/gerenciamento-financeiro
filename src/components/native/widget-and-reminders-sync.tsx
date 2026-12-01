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
    void syncAndroidWidget({
      availablePerDayText: formatCentsToBrl(availablePerDayCents),
      cycleLabel,
      hidden: hideValues,
    });
  }, [availablePerDayCents, cycleLabel, hideValues]);

  // Sincroniza lembretes de contas e faturas (cancelando automaticamente o que já foi pago)
  useEffect(() => {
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
    });
    void syncScheduledReminders(items);
  }, [bills, cardStatements]);

  return null;
}
