import { describe, expect, it } from "vitest";
import {
  DEFAULT_DASHBOARD_ORDER,
  formatShortcutDisplay,
  isEditableTarget,
  matchShortcutAction,
  normalizeDashboardOrder,
} from "@/lib/keyboard/shortcuts";

describe("Etapa 7 — Atalhos de teclado, proteção em campos de texto e layout do painel", () => {
  it("reconhece atalhos de navegação 1-5, ações e comandos com modificador", () => {
    expect(
      matchShortcutAction({ key: "1" }, { tagName: "BODY" }, { enabled: true }),
    ).toBe("nav_inicio");
    expect(
      matchShortcutAction({ key: "5" }, { tagName: "DIV" }, { enabled: true }),
    ).toBe("nav_ia");
    expect(
      matchShortcutAction({ key: "p" }, { tagName: "BODY" }, { enabled: true }),
    ).toBe("switch_plan");
    expect(
      matchShortcutAction({ key: "?" }, { tagName: "BODY" }, { enabled: true }),
    ).toBe("show_help");
    expect(
      matchShortcutAction(
        { key: "k", ctrlKey: true },
        { tagName: "INPUT" },
        { enabled: true },
      ),
    ).toBe("command_palette");
    expect(
      matchShortcutAction(
        { key: "z", metaKey: true, shiftKey: true },
        { tagName: "BODY" },
        { enabled: true },
      ),
    ).toBe("redo");
    expect(
      matchShortcutAction(
        { key: "ArrowLeft" },
        { tagName: "BODY" },
        { enabled: true },
      ),
    ).toBe("prev_month");
    expect(
      matchShortcutAction({ key: " " }, { tagName: "BODY" }, { enabled: true }),
    ).toBe("select_item");
  });

  it("ignora atalhos simples quando o foco está em campos editáveis", () => {
    expect(isEditableTarget({ tagName: "INPUT" })).toBe(true);
    expect(isEditableTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isEditableTarget({ tagName: "SELECT" })).toBe(true);
    expect(isEditableTarget({ tagName: "DIV", isContentEditable: true })).toBe(
      true,
    );

    expect(
      matchShortcutAction({ key: "n" }, { tagName: "INPUT" }, { enabled: true }),
    ).toBeNull();
    expect(
      matchShortcutAction(
        { key: "1" },
        { tagName: "TEXTAREA" },
        { enabled: true },
      ),
    ).toBeNull();
    // Ctrl/Cmd+S e Escape ainda funcionam
    expect(
      matchShortcutAction(
        { key: "s", ctrlKey: true },
        { tagName: "INPUT" },
        { enabled: true },
      ),
    ).toBe("save");
    expect(
      matchShortcutAction(
        { key: "Escape" },
        { tagName: "INPUT" },
        { enabled: false },
      ),
    ).toBe("escape");
  });

  it("respeita desativação global e personalização de teclas", () => {
    expect(
      matchShortcutAction({ key: "n" }, { tagName: "BODY" }, { enabled: false }),
    ).toBeNull();

    expect(
      matchShortcutAction(
        { key: "c" },
        { tagName: "BODY" },
        { enabled: true, overrides: { new_item: "c" } },
      ),
    ).toBe("new_item");
    expect(formatShortcutDisplay("mod+shift+z")).toBe("Ctrl/⌘ + Shift + Z");
  });

  it("normaliza ordem dos blocos reorganizáveis do painel inicial", () => {
    expect(normalizeDashboardOrder(null)).toEqual([...DEFAULT_DASHBOARD_ORDER]);
    expect(normalizeDashboardOrder(["quick_shortcuts", "invalid"])).toEqual([
      "quick_shortcuts",
      "cycle_summary",
      "budget_alerts",
    ]);
  });
});
