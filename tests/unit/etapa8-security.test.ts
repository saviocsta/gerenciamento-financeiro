import { describe, expect, it } from "vitest";
import {
  checkRateLimit,
  isTrustedSameOrigin,
  resetRateLimitStoreForTests,
} from "@/lib/security/rate-limit";

describe("Etapa 8 — Endurecimento de segurança (Rate Limit e proteção CSRF Origin)", () => {
  it("limita requisições por janela deslizante e libera após expiração", () => {
    resetRateLimitStoreForTests();
    const t0 = 1_700_000_000_000;

    expect(
      checkRateLimit({ key: "u1", limit: 2, windowMs: 10_000, nowMs: t0 }).allowed,
    ).toBe(true);
    expect(
      checkRateLimit({ key: "u1", limit: 2, windowMs: 10_000, nowMs: t0 + 1000 })
        .allowed,
    ).toBe(true);

    const blocked = checkRateLimit({
      key: "u1",
      limit: 2,
      windowMs: 10_000,
      nowMs: t0 + 2000,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(8);

    // Após expirar a janela da 1ª requisição, volta a permitir
    const allowedAgain = checkRateLimit({
      key: "u1",
      limit: 2,
      windowMs: 10_000,
      nowMs: t0 + 10_500,
    });
    expect(allowedAgain.allowed).toBe(true);
  });

  it("valida origem same-origin e bloqueia origens cruzadas", () => {
    expect(
      isTrustedSameOrigin({
        originHeader: "https://meu-bolso-sigma-five.vercel.app",
        hostHeader: "meu-bolso-sigma-five.vercel.app",
      }),
    ).toBe(true);

    expect(
      isTrustedSameOrigin({
        originHeader: "https://ataque-malicioso.exemplo",
        hostHeader: "meu-bolso-sigma-five.vercel.app",
      }),
    ).toBe(false);

    expect(
      isTrustedSameOrigin({
        originHeader: "not-a-valid-url",
        hostHeader: "meu-bolso-sigma-five.vercel.app",
      }),
    ).toBe(false);
  });
});
