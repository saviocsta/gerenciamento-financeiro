"use client";

import { useEffect, useState } from "react";
import { Bell, Fingerprint } from "lucide-react";
import {
  cancelAllScheduledReminders,
  getAndroidBiometricStatus,
  isAndroidNativeApp,
  requestReminderPermission,
  setAndroidBiometricEnabled,
} from "@/lib/native/android-bridge";
import {
  DEFAULT_REMINDER_PREFERENCES,
  loadReminderPreferences,
  saveReminderPreferences,
  type ReminderPreferences,
} from "@/lib/reminders/scheduler";

const LEAD_DAY_OPTIONS = [
  { value: 0, label: "No dia do vencimento" },
  { value: 1, label: "1 dia antes" },
  { value: 2, label: "2 dias antes" },
  { value: 3, label: "3 dias antes" },
  { value: 7, label: "7 dias antes" },
];

export function DevicePreferencesCard() {
  const [isAndroid, setIsAndroid] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricNeedsApkUpdate, setBiometricNeedsApkUpdate] = useState(false);
  const [prefs, setPrefs] = useState<ReminderPreferences>(
    DEFAULT_REMINDER_PREFERENCES,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const android = isAndroidNativeApp();

    async function refreshStatus() {
      if (!active) return;
      setIsAndroid(android);
      setPrefs(loadReminderPreferences());
      if (android) {
        const st = await getAndroidBiometricStatus();
        if (!active) return;
        setBiometricAvailable(st.available);
        setBiometricEnabled(st.enabled);
        setBiometricNeedsApkUpdate(Boolean(st.pluginMissing));
      }
    }

    void refreshStatus();

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshStatus();
      }
    };
    window.addEventListener("focus", onVisibility);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.removeEventListener("focus", onVisibility);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  async function handleToggleReminders() {
    setStatusMessage(null);
    if (!prefs.enabled) {
      // Pede permissão SOMENTE quando o usuário ativa os lembretes
      const granted = await requestReminderPermission();
      if (!granted) {
        setStatusMessage(
          "Permissão de notificação não concedida. Ative nas configurações do aparelho para receber lembretes.",
        );
        return;
      }
      const next = { ...prefs, enabled: true };
      setPrefs(next);
      saveReminderPreferences(next);
      setStatusMessage(
        "Lembretes ativados! Avisos são cancelados automaticamente quando a conta ou fatura é marcada como paga.",
      );
      return;
    }

    const next = { ...prefs, enabled: false };
    setPrefs(next);
    saveReminderPreferences(next);
    await cancelAllScheduledReminders();
    setStatusMessage("Lembretes desativados neste aparelho.");
  }

  function handleUpdateReminderField(patch: Partial<ReminderPreferences>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveReminderPreferences(next);
    setStatusMessage("Preferência de lembretes salva.");
  }

  async function handleToggleBiometric() {
    const next = !biometricEnabled;
    const saved = await setAndroidBiometricEnabled(next);
    setBiometricEnabled(saved);
    setStatusMessage(
      saved
        ? "Biometria ativada: o aplicativo pedirá sua digital ou desbloqueio ao abrir."
        : "Bloqueio por biometria desativado.",
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {/* Lembretes de contas e faturas (#14) */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-[var(--fg)]">
              Lembretes de contas e faturas
            </h3>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.enabled}
            onClick={handleToggleReminders}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              prefs.enabled ? "bg-[var(--accent)]" : "bg-[var(--border)]"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                prefs.enabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-muted)]">
          Receba aviso antes do vencimento de contas e faturas. O lembrete é
          cancelado automaticamente ao marcar como paga.
        </p>

        {prefs.enabled && (
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--fg-muted)]">
                Antecedência
              </label>
              <select
                value={prefs.leadDays}
                onChange={(e) =>
                  handleUpdateReminderField({
                    leadDays: Number(e.target.value),
                  })
                }
                className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--fg)]"
              >
                {LEAD_DAY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--fg-muted)]">
                Horário
              </label>
              <input
                type="time"
                value={prefs.timeHHMM}
                onChange={(e) =>
                  handleUpdateReminderField({ timeHHMM: e.target.value })
                }
                className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--fg)]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Biometria ao abrir o app (#11) */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Fingerprint
              className="h-4 w-4 text-[var(--accent)]"
              aria-hidden="true"
            />
            <h3 className="text-sm font-bold text-[var(--fg)]">
              Biometria ao abrir o app
            </h3>
          </div>
          {isAndroid && biometricAvailable && (
            <button
              type="button"
              role="switch"
              aria-checked={biometricEnabled}
              onClick={handleToggleBiometric}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                biometricEnabled ? "bg-[var(--accent)]" : "bg-[var(--border)]"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  biometricEnabled ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          )}
        </div>

        <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-muted)]">
          {isAndroid
            ? biometricNeedsApkUpdate
              ? "Atualize para o APK mais recente do Meu Bolso para ativar o bloqueio por digital ou bloqueio de tela."
              : biometricAvailable
                ? "Exige impressão digital, rosto ou senha do celular sempre que você abrir ou voltar para o Meu Bolso."
                : "Configure impressão digital ou bloqueio de tela (PIN, padrão ou senha) nas configurações do Android para ativar esta proteção."
            : "Disponível no aplicativo Android (APK). Ative por lá para proteger suas finanças com digital ou bloqueio de tela."}
        </p>
      </div>

      {statusMessage && (
        <p className="sm:col-span-2 text-xs font-medium text-[var(--accent)]">
          {statusMessage}
        </p>
      )}
    </div>
  );
}
