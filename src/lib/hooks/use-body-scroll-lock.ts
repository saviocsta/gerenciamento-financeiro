"use client";

import { useEffect } from "react";

let activeLockCount = 0;
let savedScrollY = 0;
let prevHtmlOverflow = "";
let prevHtmlOverscroll = "";
let prevBodyPosition = "";
let prevBodyTop = "";
let prevBodyLeft = "";
let prevBodyRight = "";
let prevBodyWidth = "";
let prevBodyOverflow = "";
let prevBodyTouchAction = "";

/**
 * Trava a rolagem da tela de trás de forma confiável no desktop, iOS e Android WebView:
 * - Salva `window.scrollY` antes de travar
 * - Fixa o `body` no topo negativo e bloqueia `overscroll-behavior` no `html`
 * - Sinaliza `data-modal-open="true"` no `<html>` (para desativar gestos de swipe de fundo)
 * - Ao fechar o último painel, restaura exatamente a posição de rolagem anterior
 */
export function lockBackgroundScroll(): () => void {
  if (typeof window === "undefined") return () => {};

  if (activeLockCount === 0) {
    const html = document.documentElement;
    const body = document.body;
    savedScrollY = window.scrollY || window.pageYOffset || 0;

    prevHtmlOverflow = html.style.overflow;
    prevHtmlOverscroll = html.style.overscrollBehavior;
    prevBodyPosition = body.style.position;
    prevBodyTop = body.style.top;
    prevBodyLeft = body.style.left;
    prevBodyRight = body.style.right;
    prevBodyWidth = body.style.width;
    prevBodyOverflow = body.style.overflow;
    prevBodyTouchAction = body.style.touchAction;

    html.dataset.modalOpen = "true";
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";

    body.style.position = "fixed";
    body.style.top = `-${savedScrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    body.style.touchAction = "none";
  }

  activeLockCount += 1;
  let released = false;

  return () => {
    if (released) return;
    released = true;
    activeLockCount = Math.max(0, activeLockCount - 1);

    if (activeLockCount === 0) {
      const html = document.documentElement;
      const body = document.body;

      delete html.dataset.modalOpen;
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;

      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      body.style.overflow = prevBodyOverflow;
      body.style.touchAction = prevBodyTouchAction;

      window.scrollTo(0, savedScrollY);
    }
  };
}

export function isAnyModalOpen(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.dataset.modalOpen === "true";
}

/**
 * Hook para travar a rolagem do fundo enquanto `locked === true`.
 */
export function useBodyScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked) return;
    return lockBackgroundScroll();
  }, [locked]);
}
