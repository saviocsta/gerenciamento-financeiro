"use client";

import { Keyboard, X } from "lucide-react";
import Link from "next/link";
import {
  DEFAULT_SHORTCUTS,
  formatShortcutDisplay,
  resolveShortcutKey,
  type CustomShortcutMap,
} from "@/lib/keyboard/shortcuts";

interface ShortcutsHelpModalProps {
  open: boolean;
  onClose: () => void;
  overrides: CustomShortcutMap;
  enabled: boolean;
}

export function ShortcutsHelpModal({
  open,
  onClose,
  overrides,
  enabled,
}: ShortcutsHelpModalProps) {
  if (!open) return null;

  const groups = ["Navegação", "Lançamentos e listas", "Ações rápidas"] as const;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Atalhos de teclado"
      className="glass-overlay anim-overlay fixed inset-0 z-[80] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-panel anim-sheet flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl shadow-2xl">
        <div className="shrink-0 flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 pb-4 pt-5">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-bold text-[var(--fg)]">
                Atalhos de teclado
              </h2>
              <p className="text-xs text-[var(--fg-muted)]">
                {enabled
                  ? "Ativos (ignorados automaticamente quando você digita em campos de texto)."
                  : "Desativados nas configurações da sua conta."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar ajuda de atalhos"
            className="rounded-xl p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="panel-scroll-body grid gap-5 px-6 py-5 sm:grid-cols-2">
          {groups.map((group) => (
            <div key={group} className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
                {group}
              </h3>
              <ul className="space-y-1.5">
                {DEFAULT_SHORTCUTS.filter((s) => s.group === group).map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2 text-xs"
                  >
                    <span className="text-[var(--fg)]">{s.label}</span>
                    <kbd className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--fg)]">
                      {formatShortcutDisplay(resolveShortcutKey(s.id, overrides))}
                    </kbd>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="shrink-0 flex items-center justify-between border-t border-[var(--border)] px-6 py-4 text-xs text-[var(--fg-muted)]">
          <span>Quer alterar ou desativar os atalhos?</span>
          <Link
            href="/conta"
            onClick={onClose}
            className="font-semibold text-[var(--accent)] hover:underline"
          >
            Personalizar em Conta →
          </Link>
        </div>
      </div>
    </div>
  );
}
