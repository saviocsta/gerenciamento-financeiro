import { describe, expect, it } from "vitest";
import {
  DEFAULT_TIMEZONE,
  formatDateTimeSaoPaulo,
  formatIsoDateBr,
  todayIsoInSaoPaulo,
} from "@/lib/finance/dates";

describe("dates.ts (America/Sao_Paulo)", () => {
  it("define America/Sao_Paulo como fuso padrão", () => {
    expect(DEFAULT_TIMEZONE).toBe("America/Sao_Paulo");
  });

  it("calcula a data civil correta na virada de meia-noite UTC", () => {
    // 01:30 UTC do dia 10 equivale a 22:30 do dia 09 em São Paulo (-03:00)
    const utcDate = new Date("2026-06-10T01:30:00Z");
    expect(todayIsoInSaoPaulo(utcDate)).toBe("2026-06-09");
  });

  it("formata data ISO YYYY-MM-DD para dd/MM/yyyy sem desvio de fuso", () => {
    expect(formatIsoDateBr("2026-01-05")).toBe("05/01/2026");
    expect(formatIsoDateBr("2026-12-31")).toBe("31/12/2026");
    expect(() => formatIsoDateBr("05/01/2026")).toThrow();
  });

  it("formata data e hora no fuso de São Paulo", () => {
    const formatted = formatDateTimeSaoPaulo("2026-06-10T15:45:00Z");
    expect(formatted).toContain("10/06/2026");
    expect(formatted).toContain("12:45");
  });
});
