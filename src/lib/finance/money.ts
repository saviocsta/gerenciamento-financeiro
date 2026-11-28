/**
 * Utilitários financeiros determinísticos em centavos (inteiros).
 * Regra permanente: nunca usar ponto flutuante para aritmética monetária.
 */

export type Cents = number;

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Garante que o valor informado seja um inteiro seguro em centavos.
 */
export function assertSafeCents(value: number): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`Valor em centavos deve ser inteiro seguro. Recebido: ${value}`);
  }
  return value;
}

/**
 * Converte uma string monetária em pt-BR ou formato numérico para centavos inteiros.
 * Aceita exemplos como "1.234,56", "R$ 1.234,56", "-50,25", "100", "100.50".
 */
export function parseBrlToCents(input: string): Cents {
  const cleaned = input
    .trim()
    .replace(/^R\$\s*/i, "")
    .replace(/\s+/g, "");

  if (!cleaned) {
    throw new Error("Valor monetário vazio.");
  }

  const sign = cleaned.startsWith("-") ? -1 : 1;
  const unsigned = cleaned.replace(/^[+-]/, "");

  if (!/^\d+(?:[.,]\d+)*$/.test(unsigned)) {
    throw new Error(`Formato monetário inválido: "${input}"`);
  }

  let integerPart: string;
  let decimalPart = "00";

  const hasComma = unsigned.includes(",");
  const hasDot = unsigned.includes(".");

  if (hasComma && hasDot) {
    const lastComma = unsigned.lastIndexOf(",");
    const lastDot = unsigned.lastIndexOf(".");
    if (lastComma > lastDot) {
      // Formato pt-BR: 1.234,56
      const parts = unsigned.split(",");
      if (parts.length !== 2) {
        throw new Error(`Formato monetário inválido: "${input}"`);
      }
      integerPart = parts[0].replace(/\./g, "");
      decimalPart = parts[1];
    } else {
      // Formato en-US: 1,234.56
      const parts = unsigned.split(".");
      if (parts.length !== 2) {
        throw new Error(`Formato monetário inválido: "${input}"`);
      }
      integerPart = parts[0].replace(/,/g, "");
      decimalPart = parts[1];
    }
  } else if (hasComma) {
    const parts = unsigned.split(",");
    if (parts.length !== 2) {
      throw new Error(`Formato monetário inválido: "${input}"`);
    }
    integerPart = parts[0];
    decimalPart = parts[1];
  } else if (hasDot) {
    const parts = unsigned.split(".");
    if (parts.length === 2 && parts[1].length <= 2) {
      integerPart = parts[0];
      decimalPart = parts[1];
    } else {
      // Pontos usados como separador de milhar (ex.: 1.000 ou 1.000.000)
      integerPart = unsigned.replace(/\./g, "");
      decimalPart = "00";
    }
  } else {
    integerPart = unsigned;
  }

  if (decimalPart.length > 2) {
    throw new Error(`Use no máximo 2 casas decimais: "${input}"`);
  }

  const paddedDecimals = decimalPart.padEnd(2, "0");
  const cents = Number(integerPart) * 100 + Number(paddedDecimals);
  return assertSafeCents(sign * cents);
}

/**
 * Formata um inteiro em centavos para moeda pt-BR (ex.: 123456 -> "R$ 1.234,56").
 */
export function formatCentsToBrl(cents: Cents): string {
  assertSafeCents(cents);
  return brlFormatter.format(cents / 100);
}

/**
 * Soma um conjunto de valores em centavos com validação de inteiros seguros.
 */
export function sumCents(values: readonly Cents[]): Cents {
  let total = 0;
  for (const value of values) {
    assertSafeCents(value);
    total = assertSafeCents(total + value);
  }
  return total;
}

/**
 * Divide um total em centavos em N parcelas inteiras, distribuindo o resto
 * de centavos nas primeiras parcelas para manter a soma exata.
 */
export function splitCentsIntoInstallments(totalCents: Cents, installments: number): Cents[] {
  assertSafeCents(totalCents);
  if (!Number.isInteger(installments) || installments < 1 || installments > 420) {
    throw new RangeError("Número de parcelas deve estar entre 1 e 420.");
  }

  const sign = totalCents < 0 ? -1 : 1;
  const absTotal = Math.abs(totalCents);
  const base = Math.floor(absTotal / installments);
  const remainder = absTotal % installments;

  return Array.from({ length: installments }, (_, idx) => {
    const value = base + (idx < remainder ? 1 : 0);
    return assertSafeCents(sign * value);
  });
}
