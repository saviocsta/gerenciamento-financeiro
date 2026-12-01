"use client";

import { MotionConfig, useReducedMotion } from "framer-motion";
import { createContext, useContext, useMemo, type ReactNode } from "react";

interface AppMotionContextValue {
  reducedMotion: boolean;
}

const AppMotionContext = createContext<AppMotionContextValue>({
  reducedMotion: false,
});

/**
 * Conjunto leve em memória por sessão de navegação para evitar repetir animações
 * de entrada a cada revalidação do servidor ou atualização de estado.
 */
const animatedMountKeys = new Set<string>();

export function claimFirstEntrance(key: string): boolean {
  if (animatedMountKeys.has(key)) return false;
  animatedMountKeys.add(key);
  if (animatedMountKeys.size > 400) {
    const first = animatedMountKeys.values().next().value;
    if (first) animatedMountKeys.delete(first);
  }
  return true;
}

export function MotionProvider({
  reducedMotionPreference,
  children,
}: {
  reducedMotionPreference: boolean;
  children: ReactNode;
}) {
  const osReduced = useReducedMotion();
  const reducedMotion = Boolean(osReduced || reducedMotionPreference);

  const value = useMemo<AppMotionContextValue>(
    () => ({ reducedMotion }),
    [reducedMotion],
  );

  return (
    <MotionConfig reducedMotion={reducedMotionPreference ? "always" : "user"}>
      <AppMotionContext.Provider value={value}>
        {children}
      </AppMotionContext.Provider>
    </MotionConfig>
  );
}

export function useAppReducedMotion(): boolean {
  const ctx = useContext(AppMotionContext);
  const osReduced = useReducedMotion();
  return Boolean(ctx.reducedMotion || osReduced);
}
