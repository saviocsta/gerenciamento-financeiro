"use client";

import { useEffect } from "react";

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
 * Garante que o campo focado continue visível quando o teclado virtual abrir
 * no Android/iOS (APK e navegador mobile):
 * 1) Mantém a variável CSS `--vvh` sincronizada com `window.visualViewport.height`
 *    para que todos os modais e painéis ajustem sua altura máxima acima do teclado.
 * 2) Ao focar um campo de formulário ou quando o viewport redimensiona por abertura
 *    do teclado, rola suavemente o campo para o centro da área visível.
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
      // Dois disparos leves acompanham a animação de subida do teclado Android
      timers.push(window.setTimeout(scrollActiveFieldIntoView, 160));
      timers.push(window.setTimeout(scrollActiveFieldIntoView, 380));
    };

    syncViewportHeight();
    vv?.addEventListener("resize", handleViewportResize);
    vv?.addEventListener("scroll", syncViewportHeight);
    window.addEventListener("resize", syncViewportHeight);
    document.addEventListener("focusin", handleFocusIn, true);

    return () => {
      for (const id of timers) window.clearTimeout(id);
      vv?.removeEventListener("resize", handleViewportResize);
      vv?.removeEventListener("scroll", syncViewportHeight);
      window.removeEventListener("resize", syncViewportHeight);
      document.removeEventListener("focusin", handleFocusIn, true);
    };
  }, []);

  return null;
}
