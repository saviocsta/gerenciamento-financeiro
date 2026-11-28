"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { TutorialModal } from "@/components/onboarding/tutorial-modal";
import {
  matchShortcutAction,
  type CustomShortcutMap,
} from "@/lib/keyboard/shortcuts";
import type { PlanRow } from "@/lib/supabase/types";
import { CommandPalette } from "./command-palette";
import { ShortcutsHelpModal } from "./shortcuts-help-modal";

interface KeyboardProviderProps {
  enabled: boolean;
  overrides: CustomShortcutMap;
  activePlans: PlanRow[];
  activePlanId: string | null;
  onboardingCompleted: boolean;
}

export function KeyboardProvider({
  enabled,
  overrides,
  activePlans,
  activePlanId,
  onboardingCompleted,
}: KeyboardProviderProps) {
  const router = useRouter();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(!onboardingCompleted);

  useEffect(() => {
    function handleOpenPaletteEvent() {
      setPaletteOpen(true);
    }
    function handleOpenHelpEvent() {
      setHelpOpen(true);
    }
    function handleOpenTutorialEvent() {
      setTutorialOpen(true);
    }

    window.addEventListener("meubolso:open-palette", handleOpenPaletteEvent);
    window.addEventListener("meubolso:open-shortcuts", handleOpenHelpEvent);
    window.addEventListener("meubolso:open-tutorial", handleOpenTutorialEvent);

    return () => {
      window.removeEventListener(
        "meubolso:open-palette",
        handleOpenPaletteEvent,
      );
      window.removeEventListener(
        "meubolso:open-shortcuts",
        handleOpenHelpEvent,
      );
      window.removeEventListener(
        "meubolso:open-tutorial",
        handleOpenTutorialEvent,
      );
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const action = matchShortcutAction(
        event,
        event.target as HTMLElement | null,
        { enabled, overrides },
      );

      if (!action) return;

      if (action === "escape") {
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        if (helpOpen) {
          setHelpOpen(false);
          return;
        }
        window.dispatchEvent(new CustomEvent("meubolso:escape"));
        return;
      }

      if (action === "command_palette") {
        event.preventDefault();
        setHelpOpen(false);
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (action === "show_help") {
        event.preventDefault();
        setPaletteOpen(false);
        setHelpOpen((prev) => !prev);
        return;
      }

      if (paletteOpen || helpOpen || tutorialOpen) return;

      switch (action) {
        case "nav_inicio":
          event.preventDefault();
          router.push("/inicio");
          break;
        case "nav_lancamentos":
          event.preventDefault();
          router.push("/lancamentos");
          break;
        case "nav_planejar":
          event.preventDefault();
          router.push("/planejar");
          break;
        case "nav_relatorios":
          event.preventDefault();
          router.push("/relatorios");
          break;
        case "nav_ia":
          event.preventDefault();
          router.push("/ia");
          break;
        case "switch_plan":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:open-plan-switcher"));
          break;
        case "focus_search":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:focus-search"));
          break;
        case "new_item":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:new-item"));
          break;
        case "edit_item":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:edit-item"));
          break;
        case "delete_item":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:delete-item"));
          break;
        case "duplicate_item":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:duplicate-item"));
          break;
        case "toggle_mandatory":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:toggle-mandatory"));
          break;
        case "prev_month":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:prev-month"));
          break;
        case "next_month":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:next-month"));
          break;
        case "nav_up":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:nav-up"));
          break;
        case "nav_down":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:nav-down"));
          break;
        case "open_item":
          window.dispatchEvent(new CustomEvent("meubolso:open-item"));
          break;
        case "select_item":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:select-item"));
          break;
        case "undo":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:undo"));
          break;
        case "redo":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:redo"));
          break;
        case "save":
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("meubolso:save"));
          break;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, overrides, paletteOpen, helpOpen, tutorialOpen, router]);

  return (
    <>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenShortcuts={() => setHelpOpen(true)}
        onOpenTutorial={() => setTutorialOpen(true)}
        activePlans={activePlans}
        activePlanId={activePlanId}
      />
      <ShortcutsHelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        overrides={overrides}
        enabled={enabled}
      />
      <TutorialModal
        open={tutorialOpen}
        onClose={() => setTutorialOpen(false)}
      />
    </>
  );
}
