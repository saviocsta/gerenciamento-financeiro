"use client";

import { Command } from "cmdk";
import {
  BarChart3,
  CalendarClock,
  FolderKanban,
  HelpCircle,
  Home,
  Keyboard,
  ListChecks,
  Plus,
  Search,
  Sparkles,
  Tag,
  TrendingUp,
  UserCircle2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { setActivePlanAction } from "@/app/actions/plans";
import { MotionSheet } from "@/components/motion/primitives";
import type { PlanRow } from "@/lib/supabase/types";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onOpenShortcuts: () => void;
  onOpenTutorial: () => void;
  activePlans: PlanRow[];
  activePlanId: string | null;
}

export function CommandPalette({
  open,
  onClose,
  onOpenShortcuts,
  onOpenTutorial,
  activePlans,
  activePlanId,
}: CommandPaletteProps) {
  const router = useRouter();

  function go(href: string) {
    onClose();
    router.push(href);
  }

  return (
    <MotionSheet
      open={open}
      onClose={onClose}
      ariaLabel="Paleta de comandos"
      align="top"
      maxWidthClass="max-w-lg"
    >
      <Command
        label="Paleta de comandos do Meu Bolso"
        className="flex w-full flex-col overflow-hidden"
      >
        <div className="shrink-0 flex items-center gap-2 border-b border-[var(--border)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
          <Command.Input
            autoFocus
            placeholder="Ir para página, trocar planejamento ou executar ação..."
            className="w-full bg-transparent text-sm text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar paleta"
            className="rounded-lg p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <Command.List className="panel-scroll-body max-h-80 p-2 text-sm">
          <Command.Empty className="py-8 text-center text-xs text-[var(--fg-muted)]">
            Nenhum comando encontrado.
          </Command.Empty>

          <Command.Group
            heading="Navegação rápida"
            className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
          >
            <Command.Item
              onSelect={() => go("/inicio")}
              className="mt-1 flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <span className="flex items-center gap-2">
                <Home className="h-4 w-4 text-[var(--accent)]" /> Início
              </span>
              <kbd className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px]">1</kbd>
            </Command.Item>
            <Command.Item
              onSelect={() => go("/lancamentos")}
              className="flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <span className="flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-[var(--accent)]" /> Gastos e Entradas
              </span>
              <kbd className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px]">2</kbd>
            </Command.Item>
            <Command.Item
              onSelect={() => go("/planejar")}
              className="flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <span className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[var(--accent)]" /> Previsão e Metas (Parcelas e Calendário)
              </span>
              <kbd className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px]">3</kbd>
            </Command.Item>
            <Command.Item
              onSelect={() => go("/relatorios")}
              className="flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <span className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[var(--accent)]" /> Relatórios e Planilhas (Importar / Exportar)
              </span>
              <kbd className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px]">4</kbd>
            </Command.Item>
            <Command.Item
              onSelect={() => go("/ia")}
              className="flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <span className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent)]" /> Assistente IA
              </span>
              <kbd className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px]">5</kbd>
            </Command.Item>
            <Command.Item
              onSelect={() => go("/pagamentos")}
              className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <CalendarClock className="h-4 w-4 text-[var(--accent)]" /> Salário e Renda (Dias Úteis e Feriados)
            </Command.Item>
            <Command.Item
              onSelect={() => go("/categorias")}
              className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <Tag className="h-4 w-4 text-[var(--accent)]" /> Categorias e Cartões
            </Command.Item>
            <Command.Item
              onSelect={() => go("/planejamentos")}
              className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <FolderKanban className="h-4 w-4 text-[var(--accent)]" /> Meus Planos
            </Command.Item>
            <Command.Item
              onSelect={() => go("/conta")}
              className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <UserCircle2 className="h-4 w-4 text-[var(--accent)]" /> Conta, Tema e Atalhos
            </Command.Item>
          </Command.Group>

          {activePlans.length > 0 && (
            <Command.Group
              heading="Trocar planejamento ativo"
              className="mt-2 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
            >
              {activePlans.map((plan) => (
                <Command.Item
                  key={plan.id}
                  onSelect={async () => {
                    onClose();
                    if (plan.id !== activePlanId) {
                      await setActivePlanAction(plan.id);
                      router.refresh();
                    }
                  }}
                  className="mt-1 flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
                >
                  <span>{plan.name}</span>
                  {plan.id === activePlanId && (
                    <span className="text-xs font-semibold text-[var(--accent)]">
                      Ativo
                    </span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          )}

          <Command.Group
            heading="Ações e ajuda"
            className="mt-2 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
          >
            <Command.Item
              onSelect={() => {
                onClose();
                window.dispatchEvent(new CustomEvent("meubolso:new-item"));
              }}
              className="mt-1 flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <span className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-[var(--accent)]" /> Novo lançamento
              </span>
              <kbd className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px]">N</kbd>
            </Command.Item>
            <Command.Item
              onSelect={() => {
                onClose();
                onOpenShortcuts();
              }}
              className="flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <span className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-[var(--accent)]" /> Ver todos os atalhos de teclado
              </span>
              <kbd className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px]">?</kbd>
            </Command.Item>
            <Command.Item
              onSelect={() => {
                onClose();
                onOpenTutorial();
              }}
              className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-[var(--fg)] aria-selected:bg-[var(--surface-muted)]"
            >
              <HelpCircle className="h-4 w-4 text-[var(--accent)]" /> Abrir tutorial rápido do Meu Bolso
            </Command.Item>
          </Command.Group>
        </Command.List>
      </Command>
    </MotionSheet>
  );
}
