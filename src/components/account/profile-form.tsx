"use client";

import { useActionState, useState } from "react";
import type { ActionResult } from "@/app/actions/auth";
import { updateProfileAction } from "@/app/actions/profile";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
  const [state, formAction, isPending] = useActionState<
    ActionResult | null,
    FormData
  >(updateProfileAction, null);

  const [accentColor, setAccentColor] = useState(
    profile?.accent_color ?? "#0F766E",
  );

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state?.ok && state.message && (
        <Alert variant="success">{state.message}</Alert>
      )}
      {state && !state.ok && state.message && (
        <Alert variant="error">{state.message}</Alert>
      )}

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
            className="block text-sm font-medium text-[var(--fg)]"
          >
            Tema da interface
          </label>
          <select
            id="theme"
            name="theme"
            defaultValue={profile?.theme ?? "system"}
            className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
          >
            <option value="system">Automático (sistema)</option>
            <option value="light">Claro</option>
            <option value="dark">Escuro</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="accentColor"
            className="block text-sm font-medium text-[var(--fg)]"
          >
            Cor de destaque
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {PRESET_COLORS.map((preset) => (
              <button
                key={preset.hex}
                type="button"
                aria-label={`Selecionar cor ${preset.name}`}
                onClick={() => setAccentColor(preset.hex)}
                className="h-9 w-9 rounded-full border-2 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fg)]"
                style={{
                  backgroundColor: preset.hex,
                  borderColor:
                    accentColor.toUpperCase() === preset.hex
                      ? "var(--fg)"
                      : "transparent",
                }}
              />
            ))}
            <input
              id="accentColor"
              name="accentColor"
              type="text"
              value={accentColor}
              onChange={(event) => setAccentColor(event.target.value)}
              aria-label="Código hexadecimal da cor de destaque"
              className="min-h-9 w-24 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-mono text-[var(--fg)]"
            />
          </div>
          {state?.fieldErrors?.accentColor && (
            <p role="alert" className="text-xs font-medium text-[var(--danger)]">
              {state.fieldErrors.accentColor}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            name="reducedMotion"
            defaultChecked={profile?.reduced_motion ?? false}
            className="mt-1 h-4 w-4 rounded accent-[var(--accent)]"
          />
          <span className="text-sm">
            <span className="font-medium text-[var(--fg)]">
              Reduzir animações
            </span>
            <span className="block text-xs text-[var(--fg-muted)]">
              Minimiza transições visuais na interface além da preferência do
              sistema operacional.
            </span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            name="keyboardShortcutsEnabled"
            defaultChecked={profile?.keyboard_shortcuts_enabled ?? true}
            className="mt-1 h-4 w-4 rounded accent-[var(--accent)]"
          />
          <span className="text-sm">
            <span className="font-medium text-[var(--fg)]">
              Atalhos de teclado ativados
            </span>
            <span className="block text-xs text-[var(--fg-muted)]">
              Permite navegar e criar lançamentos rapidamente pelo teclado.
            </span>
          </span>
        </label>
      </div>

      <div className="flex justify-end">
        <Button type="submit" loading={isPending}>
          Salvar alterações
        </Button>
      </div>
    </form>
  );
}
