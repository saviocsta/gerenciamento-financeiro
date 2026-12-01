import { describe, expect, it } from "vitest";
import { claimFirstEntrance } from "@/components/motion/motion-provider";
import {
  DURATION,
  EASE_ENTER,
  EASE_EXIT,
  getRouteOrderIndex,
  getRouteSlideDirection,
  getStaggerDelay,
  SPRING_SOFT,
  STAGGER_MAX_DELAY,
  STAGGER_STEP,
  TAP_SCALE,
} from "@/lib/motion";

describe("Sistema central de animações (src/lib/motion.ts)", () => {
  it("mantém as durações dentro dos limites de fluidez (toque 100-150ms, telas 200-300ms, gráficos <= 600ms)", () => {
    expect(DURATION.tap).toBeGreaterThanOrEqual(0.1);
    expect(DURATION.tap).toBeLessThanOrEqual(0.15);

    expect(DURATION.base).toBeGreaterThanOrEqual(0.2);
    expect(DURATION.base).toBeLessThanOrEqual(0.3);

    expect(DURATION.panel).toBeGreaterThanOrEqual(0.2);
    expect(DURATION.panel).toBeLessThanOrEqual(0.3);

    expect(DURATION.number).toBeLessThanOrEqual(0.6);
    expect(DURATION.chart).toBeLessThanOrEqual(0.6);

    // Saída sempre mais rápida que a entrada
    expect(DURATION.exit).toBeLessThan(DURATION.base);
  });

  it("usa escala de toque 0.97 e curvas suaves sem exagero", () => {
    expect(TAP_SCALE).toBe(0.97);
    expect(EASE_ENTER).toHaveLength(4);
    expect(EASE_EXIT).toHaveLength(4);
    expect(SPRING_SOFT.type).toBe("spring");
    expect(SPRING_SOFT.damping).toBeGreaterThanOrEqual(26);
  });

  it("calcula atraso em sequência de 40ms com limite máximo de 300ms", () => {
    expect(STAGGER_STEP).toBe(0.04);
    expect(STAGGER_MAX_DELAY).toBe(0.3);

    expect(getStaggerDelay(0)).toBe(0);
    expect(getStaggerDelay(1)).toBeCloseTo(0.04);
    expect(getStaggerDelay(2)).toBeCloseTo(0.08);
    expect(getStaggerDelay(5)).toBeCloseTo(0.2);
    expect(getStaggerDelay(10)).toBe(0.3);
    expect(getStaggerDelay(50)).toBe(0.3);
    expect(getStaggerDelay(-3)).toBe(0);
  });

  it("define a direção de deslizamento entre telas seguindo a ordem do menu", () => {
    expect(getRouteOrderIndex("/inicio")).toBe(0);
    expect(getRouteOrderIndex("/pagamentos")).toBe(1);
    expect(getRouteOrderIndex("/lancamentos")).toBe(2);
    expect(getRouteOrderIndex("/planejar")).toBe(3);
    expect(getRouteOrderIndex("/planejamentos/comparar")).toBe(
      getRouteOrderIndex("/planejamentos"),
    );

    expect(getRouteSlideDirection("/inicio", "/lancamentos")).toBe(1);
    expect(getRouteSlideDirection("/lancamentos", "/inicio")).toBe(-1);
    expect(getRouteSlideDirection("/lancamentos", "/lancamentos")).toBe(0);
    expect(getRouteSlideDirection("/rota-desconhecida", "/inicio")).toBe(0);
  });

  it("evita repetir animação de entrada para a mesma chave durante a sessão", () => {
    const uniqueKey = `test-card:${Date.now()}`;
    expect(claimFirstEntrance(uniqueKey)).toBe(true);
    expect(claimFirstEntrance(uniqueKey)).toBe(false);
    expect(claimFirstEntrance(uniqueKey)).toBe(false);
  });
});
