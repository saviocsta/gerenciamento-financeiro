"use client";

import { useEffect } from "react";
import { lockBackgroundScroll } from "@/lib/hooks/use-body-scroll-lock";

function isFormField(el: EventTarget | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    el.isContentEditable
  );
}

/**
 * Proteções globais para mobile e APK Android WebView:
 * 1) Mantém `--vvh` sincronizado com `window.visualViewport.height` quando o teclado abre.
 * 2) Rola suavemente o campo focado para o centro da área visível acima do teclado.
 * 3) Trava automaticamente a rolagem do fundo sempre que QUALQUER painel/modal
 *    (`[role="dialog"][aria-modal="true"]` ou `[data-modal-sheet="true"]`) estiver aberto
 *    e restaura exatamente a posição de rolagem ao fechar.
 */
export function KeyboardViewportGuard() {
  useEffect(() => {
    const root = document.documentElement;
    const vv = window.visualViewport;
    const timers: number[] = [];

    const scrollActiveFieldIntoView = () => {
      const active = document.activeElement;
      if (!isFormField(active)) return;
      try {
        active.scrollIntoView({
          block: "center",
          inline: "nearest",
          behavior: "smooth",
        });
      } catch {
        active.scrollIntoView();
      }
    };

    const syncViewportHeight = () => {
      const height = vv ? Math.round(vv.height) : window.innerHeight;
      if (height > 100) {
        root.style.setProperty("--vvh", `${height}px`);
      }
    };

    const handleViewportResize = () => {
      syncViewportHeight();
      timers.push(window.setTimeout(scrollActiveFieldIntoView, 60));
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (!isFormField(event.target)) return;
      timers.push(window.setTimeout(scrollActiveFieldIntoView, 160));
      timers.push(window.setTimeout(scrollActiveFieldIntoView, 380));
    };

    // Observa qualquer painel/modal aberto no DOM para travar/destravar o scroll do fundo
    let releaseScrollLock: (() => void) | null = null;
    const syncModalScrollLock = () => {
      const hasOpenDialog = Boolean(
        document.querySelector(
          '[role="dialog"][aria-modal="true"], [data-modal-sheet="true"]',
        ),
      );
      if (hasOpenDialog && !releaseScrollLock) {
        releaseScrollLock = lockBackgroundScroll();
      } else if (!hasOpenDialog && releaseScrollLock) {
        releaseScrollLock();
        releaseScrollLock = null;
      }
    };

    const observer = new MutationObserver(syncModalScrollLock);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-modal", "role", "data-modal-sheet"],
    });

    syncViewportHeight();
    syncModalScrollLock();
    vv?.addEventListener("resize", handleViewportResize);
    vv?.addEventListener("scroll", syncViewportHeight);
    window.addEventListener("resize", syncViewportHeight);
    document.addEventListener("focusin", handleFocusIn, true);

    return () => {
      observer.disconnect();
      if (releaseScrollLock) {
        releaseScrollLock();
        releaseScrollLock = null;
      }
      for (const id of timers) window.clearTimeout(id);
      vv?.removeEventListener("resize", handleViewportResize);
      vv?.removeEventListener("scroll", syncViewportHeight);
      window.removeEventListener("resize", syncViewportHeight);
      document.removeEventListener("focusin", handleFocusIn, true);
    };
  }, []);

  return null;
}
