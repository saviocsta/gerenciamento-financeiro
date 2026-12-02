"use client";

import { Check } from "lucide-react";
import { useActionState, useState } from "react";
import type { ActionResult } from "@/app/actions/auth";
import { updateProfileAction } from "@/app/actions/profile";
import { AnimatedSwitch, FloatingToast } from "@/components/motion/primitives";
import { Button, type ButtonFeedbackState } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ProfileRow } from "@/lib/supabase/types";

const PRESET_COLORS = [
  { name: "Esmeralda", hex: "#0F766E" },
  { name: "Azul Oceano", hex: "#1D4ED8" },
  { name: "Índigo", hex: "#4338CA" },
  { name: "Âmbar", hex: "#B45309" },
  { name: "Vinho", hex: "#9F1239" },
  { name: "Grafite", hex: "#334155" },
];

export function ProfileForm({
  profile,
  email,
}: {
  profile: ProfileRow | null;
  email: string;
}) {
  const [toast, setToast] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<ButtonFeedbackState>("idle");
  const [reducedMotion, setReducedMotion] = useState(
    Boolean(profile?.reduced_motion ?? false),
  );
  const [shortcutsEnabled, setShortcutsEnabled] = useState(
    Boolean(profile?.keyboard_shortcuts_enabled ?? true),
  );

  const [state, formAction, isPending] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    setSaveFeedback("idle");
    const res = await updateProfileAction(prev, fd);
    if (res.message) {
      setToast({ variant: res.ok ? "success" : "error", text: res.message });
    }
    if (res.ok) {
      setSaveFeedback("success");
      window.setTimeout(() => setSaveFeedback("idle"), 900);
    } else {
      setSaveFeedback("error");
      window.setTimeout(() => setSaveFeedback("idle"), 380);
    }
    return res;
  }, null);

  const [accentColor, setAccentColor] = useState(
    profile?.accent_color ?? "#0F766E",
  );

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <FloatingToast
        message={toast?.text ?? null}
        variant={toast?.variant ?? "success"}
        onDismiss={() => setToast(null)}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          name="fullName"
          label="Nome completo"
          defaultValue={profile?.full_name ?? ""}
          placeholder="Seu nome"
          required
          error={state?.fieldErrors?.fullName}
        />

        <Input
          name="emailReadonly"
          label="E-mail"
          value={email}
          readOnly
          disabled
          hint="O e-mail é gerenciado pela autenticação da conta."
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="theme"
            className="block text-[12px] font-medium text-[var(--fg-muted)]"
          >
            Tema da interface
          </label>
          <select
            id="theme"
            name="theme"
            defaultValue={profile?.theme ?? "system"}
            className="block h-[46px] w-full rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
          >
            <option value="system">Automático (sistema)</option>
            <option value="light">Claro</option>
            <option value="dark">Escuro</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="accentColor"
            className="block text-[12px] font-medium text-[var(--fg-muted)]"
          >
            Cor de destaque
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {PRESET_COLORS.map((preset) => {
              const selected = accentColor.toUpperCase() === preset.hex;
              return (
              <button
                key={preset.hex}
                type="button"
                aria-label={`Selecionar cor ${preset.name}`}
                aria-pressed={selected}
                onClick={() => setAccentColor(preset.hex)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border-2 text-white transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fg)]"
                style={{
                  backgroundColor: preset.hex,
                  borderColor: selected ? "var(--fg)" : "transparent",
                }}
              >
                {selected && <Check className="h-4 w-4" aria-hidden="true" />}
              </button>
              );
            })}
            <input
              id="accentColor"
              name="accentColor"
              type="text"
              value={accentColor}
              onChange={(event) => setAccentColor(event.target.value)}
              aria-label="Código hexadecimal da cor de destaque"
              className="h-[46px] w-28 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3 text-[12px] font-mono font-normal text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
            />
          </div>
          {state?.fieldErrors?.accentColor && (
            <p role="alert" className="text-[12px] font-medium text-[var(--danger)]">
              {state.fieldErrors.accentColor}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-3 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-4">
        {reducedMotion && <input type="hidden" name="reducedMotion" value="on" />}
        {shortcutsEnabled && (
          <input type="hidden" name="keyboardShortcutsEnabled" value="on" />
        )}

        <div className="flex items-start justify-between gap-3">
          <div className="text-[14px]">
            <p className="font-medium text-[var(--fg)]">Reduzir animações</p>
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Minimiza transições visuais na interface além da preferência do
              sistema operacional.
            </p>
          </div>
          <AnimatedSwitch
            checked={reducedMotion}
            onToggle={() => setReducedMotion((prev) => !prev)}
            ariaLabel="Reduzir animações"
          />
        </div>

        <div className="flex items-start justify-between gap-3 border-t-[0.5px] border-[var(--border)] pt-3">
          <div className="text-[14px]">
            <p className="font-medium text-[var(--fg)]">
              Atalhos de teclado ativados
            </p>
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Permite navegar e criar lançamentos rapidamente pelo teclado.
            </p>
          </div>
          <AnimatedSwitch
            checked={shortcutsEnabled}
            onToggle={() => setShortcutsEnabled((prev) => !prev)}
            ariaLabel="Atalhos de teclado ativados"
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button
          type="submit"
          loading={isPending}
          feedbackState={saveFeedback}
          className="rounded-full bg-[var(--fab-bg)] px-5 font-medium text-[var(--fab-fg)] hover:opacity-95"
        >
          {saveFeedback === "success" ? "Alterações salvas" : "Salvar alterações"}
        </Button>
      </div>
    </form>
  );
}
