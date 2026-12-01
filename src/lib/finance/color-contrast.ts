/**
 * Utilitário determinístico de contraste WCAG para textos sobre cores escolhidas
 * pelo usuário em cartões e contas.
 */

export const CARD_COLOR_OPTIONS = [
  { hex: "#8B5CF6", label: "Roxo" },
  { hex: "#EA580C", label: "Laranja" },
  { hex: "#1D4ED8", label: "Azul" },
  { hex: "#0F766E", label: "Verde-petróleo" },
  { hex: "#E11D48", label: "Vermelho" },
  { hex: "#16A34A", label: "Verde" },
  { hex: "#CA8A04", label: "Dourado" },
  { hex: "#334155", label: "Grafite" },
] as const;

export const DEFAULT_CARD_COLOR = "#8B5CF6";
export const DEFAULT_CARD_CLOSING_DAY = 10;
export const DEFAULT_CARD_DUE_DAY = 17;

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!match) return null;
  const num = parseInt(match[1], 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function relativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs! + 0.7152 * gs! + 0.0722 * bs!;
}

/**
 * Retorna estilos de texto com contraste legível sobre qualquer cor hexadecimal de cartão.
 */
export function getReadableCardColors(hex: string): {
  isLightBg: boolean;
  textColor: string;
  mutedTextColor: string;
  chipBg: string;
  trackBg: string;
  fillColor: string;
} {
  const rgb = hexToRgb(hex);
  const lum = rgb ? relativeLuminance(rgb.r, rgb.g, rgb.b) : 0.1;
  // Acima de ~0.42 de luminância, texto escuro tem contraste muito superior
  const isLightBg = lum > 0.42;

  if (isLightBg) {
    return {
      isLightBg: true,
      textColor: "#0F172A",
      mutedTextColor: "rgba(15, 23, 42, 0.78)",
      chipBg: "rgba(15, 23, 42, 0.12)",
      trackBg: "rgba(15, 23, 42, 0.20)",
      fillColor: "#0F172A",
    };
  }

  return {
    isLightBg: false,
    textColor: "#FFFFFF",
    mutedTextColor: "rgba(255, 255, 255, 0.84)",
    chipBg: "rgba(255, 255, 255, 0.20)",
    trackBg: "rgba(255, 255, 255, 0.26)",
    fillColor: "#FFFFFF",
  };
}
