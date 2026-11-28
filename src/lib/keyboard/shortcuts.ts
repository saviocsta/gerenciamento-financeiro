/**
 * Registro determinístico de atalhos de teclado do Meu Bolso.
 * Suporta personalização pelo usuário, desativação global e proteção contra
 * disparo acidental durante digitação em campos de texto.
 */

export type ShortcutActionId =
  | "nav_inicio"
  | "nav_lancamentos"
  | "nav_planejar"
  | "nav_relatorios"
  | "nav_ia"
  | "switch_plan"
  | "focus_search"
  | "command_palette"
  | "show_help"
  | "escape"
  | "new_item"
  | "edit_item"
  | "delete_item"
  | "duplicate_item"
  | "toggle_mandatory"
  | "prev_month"
  | "next_month"
  | "nav_up"
  | "nav_down"
  | "open_item"
  | "select_item"
  | "undo"
  | "redo"
  | "save";

export interface ShortcutDefinition {
  id: ShortcutActionId;
  defaultKey: string;
  label: string;
  group: "Navegação" | "Lançamentos e listas" | "Ações rápidas";
  customizable: boolean;
}

export const DEFAULT_SHORTCUTS: readonly ShortcutDefinition[] = [
  { id: "nav_inicio", defaultKey: "1", label: "Abrir Início", group: "Navegação", customizable: true },
  { id: "nav_lancamentos", defaultKey: "2", label: "Abrir Lançamentos", group: "Navegação", customizable: true },
  { id: "nav_planejar", defaultKey: "3", label: "Abrir Planejar", group: "Navegação", customizable: true },
  { id: "nav_relatorios", defaultKey: "4", label: "Abrir Relatórios", group: "Navegação", customizable: true },
  { id: "nav_ia", defaultKey: "5", label: "Abrir Assistente IA", group: "Navegação", customizable: true },
  { id: "switch_plan", defaultKey: "p", label: "Trocar planejamento", group: "Navegação", customizable: true },
  { id: "focus_search", defaultKey: "/", label: "Focar busca", group: "Navegação", customizable: true },
  { id: "command_palette", defaultKey: "mod+k", label: "Abrir paleta de comandos", group: "Ações rápidas", customizable: false },
  { id: "show_help", defaultKey: "?", label: "Mostrar lista de atalhos", group: "Ações rápidas", customizable: false },
  { id: "escape", defaultKey: "Escape", label: "Fechar modal ou limpar foco", group: "Ações rápidas", customizable: false },
  { id: "prev_month", defaultKey: "ArrowLeft", label: "Mês anterior", group: "Lançamentos e listas", customizable: false },
  { id: "next_month", defaultKey: "ArrowRight", label: "Próximo mês", group: "Lançamentos e listas", customizable: false },
  { id: "nav_up", defaultKey: "ArrowUp", label: "Item anterior na lista", group: "Lançamentos e listas", customizable: false },
  { id: "nav_down", defaultKey: "ArrowDown", label: "Próximo item na lista", group: "Lançamentos e listas", customizable: false },
  { id: "open_item", defaultKey: "Enter", label: "Abrir item selecionado", group: "Lançamentos e listas", customizable: false },
  { id: "select_item", defaultKey: " ", label: "Marcar / desmarcar item", group: "Lançamentos e listas", customizable: false },
  { id: "new_item", defaultKey: "n", label: "Novo lançamento", group: "Lançamentos e listas", customizable: true },
  { id: "edit_item", defaultKey: "e", label: "Editar item selecionado", group: "Lançamentos e listas", customizable: true },
  { id: "delete_item", defaultKey: "Delete", label: "Excluir item selecionado (com confirmação)", group: "Lançamentos e listas", customizable: false },
  { id: "duplicate_item", defaultKey: "d", label: "Duplicar item selecionado", group: "Lançamentos e listas", customizable: true },
  { id: "toggle_mandatory", defaultKey: "o", label: "Alternar gasto obrigatório", group: "Lançamentos e listas", customizable: true },
  { id: "undo", defaultKey: "mod+z", label: "Desfazer última ação", group: "Ações rápidas", customizable: false },
  { id: "redo", defaultKey: "mod+shift+z", label: "Refazer ação", group: "Ações rápidas", customizable: false },
  { id: "save", defaultKey: "mod+s", label: "Salvar formulário atual", group: "Ações rápidas", customizable: false },
] as const;

export type CustomShortcutMap = Partial<Record<ShortcutActionId, string>>;

export function resolveShortcutKey(
  id: ShortcutActionId,
  overrides: CustomShortcutMap = {},
): string {
  const custom = overrides[id]?.trim();
  if (custom && custom.length <= 20) return custom;
  const def = DEFAULT_SHORTCUTS.find((s) => s.id === id);
  return def?.defaultKey ?? "";
}

export function formatShortcutDisplay(keySpec: string): string {
  if (keySpec === " ") return "Espaço";
  if (keySpec === "ArrowLeft") return "←";
  if (keySpec === "ArrowRight") return "→";
  if (keySpec === "ArrowUp") return "↑";
  if (keySpec === "ArrowDown") return "↓";
  if (keySpec === "Escape") return "Esc";
  if (keySpec === "mod+k") return "Ctrl/⌘ + K";
  if (keySpec === "mod+z") return "Ctrl/⌘ + Z";
  if (keySpec === "mod+shift+z") return "Ctrl/⌘ + Shift + Z";
  if (keySpec === "mod+s") return "Ctrl/⌘ + S";
  return keySpec.length === 1 ? keySpec.toUpperCase() : keySpec;
}

export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

export interface ElementLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
}

/**
 * Retorna true quando o foco está em um campo editável onde atalhos de tecla simples
 * precisam ser ignorados para não atrapalhar a digitação.
 */
export function isEditableTarget(target: ElementLike | null | undefined): boolean {
  if (!target) return false;
  const tag = (target.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (target.isContentEditable) return true;
  if (target.getAttribute?.("contenteditable") === "true") return true;
  return false;
}

/**
 * Resolve qual ação de atalho corresponde a um evento de teclado.
 */
export function matchShortcutAction(
  event: KeyEventLike,
  target: ElementLike | null | undefined,
  options: {
    enabled: boolean;
    overrides?: CustomShortcutMap;
  },
): ShortcutActionId | null {
  const mod = Boolean(event.ctrlKey || event.metaKey);
  const shift = Boolean(event.shiftKey);
  const alt = Boolean(event.altKey);
  const lowerKey = event.key.toLowerCase();

  // Escape sempre funciona para fechar modais
  if (event.key === "Escape") return "escape";

  if (!options.enabled) return null;

  // Atalhos com Ctrl/Cmd funcionam mesmo dentro de campos de texto
  if (mod && !alt) {
    if (lowerKey === "k" && !shift) return "command_palette";
    if (lowerKey === "s" && !shift) return "save";
    if (lowerKey === "z" && shift) return "redo";
    if (lowerKey === "z" && !shift) {
      // Dentro de inputs, deixa o Undo nativo do navegador atuar
      if (isEditableTarget(target)) return null;
      return "undo";
    }
    return null;
  }

  // Atalhos sem Ctrl/Cmd são ignorados em campos de texto
  if (isEditableTarget(target) || alt) {
    return null;
  }

  if (event.key === "?") return "show_help";

  const overrides = options.overrides ?? {};
  for (const def of DEFAULT_SHORTCUTS) {
    const spec = resolveShortcutKey(def.id, overrides);
    if (!spec || spec.startsWith("mod+") || spec === "?" || spec === "Escape") {
      continue;
    }
    if (spec.length === 1) {
      if (!shift && lowerKey === spec.toLowerCase()) {
        return def.id;
      }
    } else if (event.key === spec) {
      return def.id;
    }
  }

  return null;
}

export type DashboardBlockId =
  | "cycle_summary"
  | "budget_alerts"
  | "quick_shortcuts";

export const DEFAULT_DASHBOARD_ORDER: readonly DashboardBlockId[] = [
  "cycle_summary",
  "budget_alerts",
  "quick_shortcuts",
] as const;

export function normalizeDashboardOrder(raw: unknown): DashboardBlockId[] {
  const valid = new Set<string>(DEFAULT_DASHBOARD_ORDER);
  const result: DashboardBlockId[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        typeof item === "string" &&
        valid.has(item) &&
        !result.includes(item as DashboardBlockId)
      ) {
        result.push(item as DashboardBlockId);
      }
    }
  }
  for (const def of DEFAULT_DASHBOARD_ORDER) {
    if (!result.includes(def)) result.push(def);
  }
  return result;
}
