export function normalizeBankSlug(name: string): string {
  const clean = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

  if (clean.includes("nubank") || clean === "nu") return "nubank";
  if (clean.includes("picpay")) return "picpay";
  if (clean.includes("mercadopago")) return "mercadopago";
  if (clean.includes("santander")) return "santander";
  if (clean.includes("bradesco")) return "bradesco";
  if (clean.includes("itau")) return "itau";
  if (clean.includes("inter")) return "inter";
  if (clean.includes("neon")) return "neon";
  if (clean.includes("caixa")) return "caixa";
  if (clean.includes("bancodobrasil") || clean === "bb") return "bb";
  if (clean.includes("c6")) return "c6";
  if (clean.includes("btg")) return "btg";
  if (clean.includes("xp")) return "xp";
  return clean || "card";
}

export function resolveBankSurfaceColor(name: string, savedColor: string): string {
  const slug = normalizeBankSlug(name);
  const upper = savedColor.trim().toUpperCase();
  if (
    slug === "nubank" &&
    (upper === "#7C3AED" ||
      upper === "#8A05BE" ||
      upper === "#820AD1" ||
      upper === "#6D28D9" ||
      upper === "#9333EA" ||
      upper === "#6A35D9")
  ) {
    return "#6A35D9";
  }
  if (
    slug === "picpay" &&
    (upper === "#16A34A" ||
      upper === "#22C55E" ||
      upper === "#10B981" ||
      upper === "#11C76F" ||
      upper === "#15803D" ||
      upper === "#059669" ||
      upper === "#2F7D47")
  ) {
    return "#2F7D47";
  }
  return savedColor || "#121A2B";
}

export function getCardInitials(name: string): string {
  const slug = normalizeBankSlug(name);
  if (slug === "nubank") return "NU";
  if (slug === "picpay") return "PP";
  if (slug === "mercadopago") return "MP";
  if (slug === "bb") return "BB";
  if (slug === "c6") return "C6";
  if (slug === "btg") return "BT";
  if (slug === "xp") return "XP";

  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(de|do|da|dos|das|e)$/i.test(w));

  if (words.length >= 2) {
    return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
  }
  if (words.length === 1) {
    return words[0]!.slice(0, 2).toUpperCase();
  }
  return "CC";
}
