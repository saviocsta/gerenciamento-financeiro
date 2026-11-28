import { describe, expect, it } from "vitest";
import {
  assertSafeCents,
  formatCentsToBrl,
  parseBrlToCents,
  splitCentsIntoInstallments,
  sumCents,
} from "@/lib/finance/money";

describe("money.ts (centavos inteiros)", () => {
  it("rejeita valores não inteiros", () => {
    expect(() => assertSafeCents(10.5)).toThrow(RangeError);
    expect(() => assertSafeCents(Number.NaN)).toThrow(RangeError);
  });

  it("converte strings BRL e numéricas para centavos exatos", () => {
    expect(parseBrlToCents("R$ 1.234,56")).toBe(123456);
    expect(parseBrlToCents("-50,25")).toBe(-5025);
    expect(parseBrlToCents("100")).toBe(10000);
    expect(parseBrlToCents("100,5")).toBe(10050);
    expect(parseBrlToCents("1.000")).toBe(100000);
    expect(parseBrlToCents("1,234.56")).toBe(123456);
    expect(parseBrlToCents("0,01")).toBe(1);
  });

  it("rejeita formatos inválidos ou com mais de 2 casas decimais", () => {
    expect(() => parseBrlToCents("")).toThrow();
    expect(() => parseBrlToCents("abc")).toThrow();
    expect(() => parseBrlToCents("10,123")).toThrow();
  });

  it("formata centavos em BRL pt-BR", () => {
    const formatted = formatCentsToBrl(123456).replace(/\u00a0/g, " ");
    expect(formatted).toBe("R$ 1.234,56");

    const negative = formatCentsToBrl(-5099).replace(/\u00a0/g, " ");
    expect(negative).toBe("-R$ 50,99");
  });

  it("soma centavos com exatidão", () => {
    expect(sumCents([10, 20, -5])).toBe(25);
    expect(sumCents([])).toBe(0);
  });

  it("divide parcelas até 420x preservando a soma exata em centavos", () => {
    expect(splitCentsIntoInstallments(1000, 3)).toEqual([334, 333, 333]);
    expect(sumCents(splitCentsIntoInstallments(1000, 3))).toBe(1000);

    const maxInstallments = splitCentsIntoInstallments(100000, 420);
    expect(maxInstallments).toHaveLength(420);
    expect(sumCents(maxInstallments)).toBe(100000);

    expect(splitCentsIntoInstallments(-100, 3)).toEqual([-34, -33, -33]);
  });

  it("rejeita número de parcelas fora do intervalo 1..420", () => {
    expect(() => splitCentsIntoInstallments(1000, 0)).toThrow(RangeError);
    expect(() => splitCentsIntoInstallments(1000, 421)).toThrow(RangeError);
  });
});
