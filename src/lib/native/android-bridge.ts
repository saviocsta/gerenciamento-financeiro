"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import type { ScheduledReminderItem } from "@/lib/reminders/scheduler";

interface MeuBolsoNativePluginContract {
  syncWidget(options: {
    availablePerDayText: string;
    cycleLabel: string;
    hidden: boolean;
  }): Promise<void>;
  clearWidget(): Promise<void>;
  getBiometricStatus(): Promise<{ available: boolean; enabled: boolean }>;
  setBiometricEnabled(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  getNotificationPermissionStatus(): Promise<{ granted: boolean }>;
  requestNotificationPermission(): Promise<{ granted: boolean }>;
  scheduleReminders(options: {
    items: ScheduledReminderItem[];
  }): Promise<{ scheduledCount: number }>;
  cancelAllReminders(): Promise<void>;
}

const MeuBolsoNative =
  registerPlugin<MeuBolsoNativePluginContract>("MeuBolsoNative");

export function isAndroidNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  } catch {
    return false;
  }
}

export async function syncAndroidWidget(options: {
  availablePerDayText: string;
  cycleLabel: string;
  hidden: boolean;
}): Promise<void> {
  if (!isAndroidNativeApp()) return;
  try {
    await MeuBolsoNative.syncWidget(options);
  } catch {
    // Silencioso em versões antigas do APK sem o plugin
  }
}

export async function clearAndroidWidget(): Promise<void> {
  if (!isAndroidNativeApp()) return;
  try {
    await MeuBolsoNative.clearWidget();
  } catch {
    // Silencioso
  }
}

export async function getAndroidBiometricStatus(): Promise<{
  available: boolean;
  enabled: boolean;
  pluginMissing?: boolean;
}> {
  if (!isAndroidNativeApp()) {
    return { available: false, enabled: false };
  }
  try {
    return await MeuBolsoNative.getBiometricStatus();
  } catch {
    return { available: false, enabled: false, pluginMissing: true };
  }
}

export async function setAndroidBiometricEnabled(
  enabled: boolean,
): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  try {
    const res = await MeuBolsoNative.setBiometricEnabled({ enabled });
    return Boolean(res.enabled);
  } catch {
    return false;
  }
}

export async function requestReminderPermission(): Promise<boolean> {
  if (isAndroidNativeApp()) {
    try {
      const res = await MeuBolsoNative.requestNotificationPermission();
      return Boolean(res.granted);
    } catch {
      return false;
    }
  }

  if (typeof window !== "undefined" && "Notification" in window) {
    if (Notification.permission === "granted") return true;
    if (Notification.permission === "denied") return false;
    try {
      const result = await Notification.requestPermission();
      return result === "granted";
    } catch {
      return false;
    }
  }
  return false;
}

export async function syncScheduledReminders(
  items: ScheduledReminderItem[],
): Promise<void> {
  if (!isAndroidNativeApp()) return;
  try {
    await MeuBolsoNative.scheduleReminders({ items });
  } catch {
    // Silencioso em APKs antigos
  }
}

export async function cancelAllScheduledReminders(): Promise<void> {
  if (!isAndroidNativeApp()) return;
  try {
    await MeuBolsoNative.cancelAllReminders();
  } catch {
    // Silencioso
  }
}
