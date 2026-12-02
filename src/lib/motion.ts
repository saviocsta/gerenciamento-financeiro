/**
 * Arquivo único de durações, curvas, molas e ordem de navegação do Meu Bolso.
 *
 * Padrão do aplicativo (Android, PC e site):
 * - Toque / resposta imediata: 100–150ms (`tap: 0.12`)
 * - Elementos, abas e telas: 200–300ms (`base: 0.24`, `panel: 0.28`)
 * - Gráficos e contagem de números: até 600ms (`number: 0.48`, `chart: 0.55`)
 * - Entrada com desaceleração suave (`EASE_ENTER`), saída mais rápida (`EASE_EXIT`)
 * - Molas suaves sem exagero (`SPRING_SOFT`, `SPRING_SNAPPY`, `SPRING_PILL`)
 * - Foco em `transform` e `opacity` para manter 60fps mesmo em aparelhos modestos.
 */

export const EASE_ENTER = [0.22, 1, 0.36, 1] as const;
export const EASE_EXIT = [0.4, 0, 1, 1] as const;
/** Curva UI de alta precisão (sem overshoot) inspirada em design-taste-frontend */
export const EASE_UI = [0.2, 0.8, 0.2, 1] as const;
export const EASE_OUT = EASE_ENTER;

export const DURATION = {
  /** Toque e resposta tátil (120ms) */
  tap: 0.12,
  /** Alias rápido para micro-interações */
  fast: 0.14,
  /** Saída mais rápida que a entrada (160ms) */
  exit: 0.16,
  /** Troca de telas, abas e elementos (240ms) */
  base: 0.24,
  /** Painéis e drawers (280ms) */
  panel: 0.28,
  /** Transição de entrada mais ampla (300ms) */
  slow: 0.3,
  /** Contagem de valores numéricos (480ms <= 600ms) */
  number: 0.48,
  /** Desenho de barras e gráficos (550ms <= 600ms) */
  chart: 0.55,
} as const;

/** Mola suave e criticamente amortecida (sem bounce/overshoot) para painéis e sheets. */
export const SPRING_SOFT = {
  type: "spring",
  stiffness: 340,
  damping: 36,
  mass: 0.85,
} as const;

/** Mola responsiva sem overshoot para indicadores deslizantes (menu inferior e abas). */
export const SPRING_PILL = {
  type: "spring",
  stiffness: 420,
  damping: 38,
  mass: 0.78,
} as const;

/** Mola rápida sem exagero para micro-interações (botões, switches, checks). */
export const SPRING_SNAPPY = {
  type: "spring",
  stiffness: 500,
  damping: 40,
  mass: 0.65,
} as const;

export const SPRING = SPRING_PILL;

/** Intervalo escalonado padrão entre cards/itens (40ms, máximo de 300ms). */
export const STAGGER_STEP = 0.04;
export const STAGGER_MAX_DELAY = 0.3;

export function getStaggerDelay(index: number): number {
  if (index <= 0) return 0;
  return Math.min(index * STAGGER_STEP, STAGGER_MAX_DELAY);
}

/** Transição padrão de troca de tela. */
export const PAGE_TRANSITION = {
  duration: DURATION.base,
  ease: EASE_ENTER,
} as const;

export const PAGE_INITIAL = { opacity: 0, y: 8 } as const;
export const PAGE_ANIMATE = { opacity: 1, y: 0 } as const;

/** Ordem das rotas no menu para definir direção do slide entre telas. */
const ROUTE_ORDER: readonly string[] = [
  "/inicio",
  "/pagamentos",
  "/lancamentos",
  "/planejar",
  "/ia",
  "/categorias",
  "/relatorios",
  "/planejamentos",
  "/conta",
];

export function getRouteOrderIndex(pathname: string): number {
  return ROUTE_ORDER.findIndex(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

export function getRouteSlideDirection(
  prevPathname: string | null,
  nextPathname: string,
): 1 | -1 | 0 {
  if (!prevPathname || prevPathname === nextPathname) return 0;
  const prevIdx = getRouteOrderIndex(prevPathname);
  const nextIdx = getRouteOrderIndex(nextPathname);
  if (prevIdx < 0 || nextIdx < 0 || prevIdx === nextIdx) return 0;
  return nextIdx > prevIdx ? 1 : -1;
}

/** Animação curta de tremor para feedback de erro em formulário/botão. */
export const ERROR_SHAKE_KEYFRAMES = [0, -6, 6, -4, 4, -2, 0] as const;
export const ERROR_SHAKE_TRANSITION = {
  duration: 0.32,
  ease: "easeOut" as const,
};

/** Escala tátil padrão ao tocar em botão, card ou linha clicável. */
export const TAP_SCALE = 0.97;
