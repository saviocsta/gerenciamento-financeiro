"use client";

import { HelpCircle, Keyboard, RotateCcw } from "lucide-react";
import { useState, useTransition } from "react";
import { updateKeyboardShortcutsAction } from "@/app/actions/profile";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_SHORTCUTS,
  resolveShortcutKey,
  type CustomShortcutMap,
  type ShortcutActionId,
} from "@/lib/keyboard/shortcuts";

export function KeyboardShortcutsEditor({
  initialOverrides,
}: {
  initialOverrides: CustomShortcutMap;
}) {
  const customizable = DEFAULT_SHORTCUTS.filter((s) => s.customizable);
  const [values, setValues] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const def of customizable) {
      map[def.id] = resolveShortcutKey(def.id, initialOverrides);
    }
    return map;
  });
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await updateKeyboardShortcutsAction(
        values as CustomShortcutMap,
      );
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
    });
  }

  function handleReset() {
    const defaults: Record<string, string> = {};
    for (const def of customizable) {
      defaults[def.id] = def.defaultKey;
    }
    setValues(defaults);
    setFeedback(null);
    startTransition(async () => {
      const res = await updateKeyboardShortcutsAction({});
      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.ok ? "Atalhos restaurados para o padrão." : res.message,
      });
    });
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {feedback && (
        <Alert variant={feedback.type === "success" ? "success" : "error"}>
          {feedback.text}
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {customizable.map((def) => (
          <label
            key={def.id}
            className="flex items-center justify-between gap-3 rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-[12px]"
          >
            <span className="font-medium text-[var(--fg)]">{def.label}</span>
            <input
              type="text"
              maxLength={1}
              value={values[def.id as ShortcutActionId] ?? def.defaultKey}
              onChange={(e) =>
                setValues((prev) => ({
                  ...prev,
                  [def.id]: e.target.value.slice(-1),
                }))
              }
              aria-label={`Tecla para ${def.label}`}
              className="h-9 w-10 rounded-[12px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-center font-mono text-[12px] font-medium uppercase text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
            />
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="rounded-full border-[0.5px] border-[var(--border)] font-medium"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("meubolso:open-shortcuts"))
            }
          >
            <Keyboard className="h-4 w-4" aria-hidden="true" />
            Ver todos (?)
          </Button>
          <Button
            type="button"
            variant="outline"
            className="rounded-full border-[0.5px] border-[var(--border)] font-medium"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("meubolso:open-tutorial"))
            }
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            Rever tutorial
          </Button>
        </div>

        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="rounded-full border-[0.5px] border-[var(--border)] font-medium"
            loading={isPending}
            onClick={handleReset}
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Restaurar padrão
          </Button>
          <Button
            type="submit"
            loading={isPending}
            className="rounded-full bg-[var(--fab-bg)] px-5 font-medium text-[var(--fab-fg)] hover:opacity-95"
          >
            Salvar atalhos
          </Button>
        </div>
      </div>
    </form>
  );
}
