"use client";

import { useEffect, useRef, useState } from "react";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import { DURATION } from "@/lib/motion";

/**
 * Anima um valor em centavos do valor anterior para o novo APENAS quando o valor mudar.
 * - Na primeira montagem exibe o valor imediato (não repete entrada a cada atualização).
 * - Respeita "reduzir animações" e dura no máximo 480ms (<= 600ms).
 * - Nunca revela números quando `hidden === true`.
 */
export function useAnimatedCents(
  targetCents: number,
  hidden = false,
): number {
  const reducedMotion = useAppReducedMotion();
  const [displayCents, setDisplayCents] = useState(targetCents);
  const prevTargetRef = useRef(targetCents);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const from = prevTargetRef.current;
    prevTargetRef.current = targetCents;

    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }

    if (reducedMotion || hidden || from === targetCents) {
      const raf = window.requestAnimationFrame(() => {
        setDisplayCents(targetCents);
      });
      frameRef.current = raf;
      return () => {
        if (frameRef.current !== null) {
          window.cancelAnimationFrame(frameRef.current);
          frameRef.current = null;
        }
      };
    }

    const durationMs = Math.round(DURATION.number * 1000);
    const startTime = performance.now();
    const delta = targetCents - from;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Desaceleração cúbica (easeOutCubic)
      const eased = 1 - (1 - progress) ** 3;
      const nextValue = Math.round(from + delta * eased);
      setDisplayCents(nextValue);

      if (progress < 1) {
        frameRef.current = window.requestAnimationFrame(tick);
      } else {
        setDisplayCents(targetCents);
        frameRef.current = null;
      }
    };

    frameRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [targetCents, reducedMotion, hidden]);

  return hidden || reducedMotion ? targetCents : displayCents;
}
