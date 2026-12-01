/**
 * Padrão único de animação do Meu Bolso para componentes que usam framer-motion.
 * Os mesmos valores existem como variáveis CSS em `globals.css` (--ease-out, --dur-*).
 */

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const DURATION = {
  fast: 0.15,
  base: 0.22,
  slow: 0.32,
} as const;

/** Mola padrão para elementos que "ganham vida" (menu, indicador da barra inferior). */
export const SPRING = {
  type: "spring",
  stiffness: 420,
  damping: 32,
  mass: 0.8,
} as const;

/** Transição padrão de troca de tela. */
export const PAGE_TRANSITION = {
  duration: DURATION.base,
  ease: EASE_OUT,
} as const;

export const PAGE_INITIAL = { opacity: 0, y: 8 } as const;
export const PAGE_ANIMATE = { opacity: 1, y: 0 } as const;

/** Atraso escalonado padrão entre itens de lista (em segundos). */
export const STAGGER_STEP = 0.032;
