import { createElement } from "react";
import {
  Banknote,
  Bike,
  BookOpen,
  Briefcase,
  Car,
  CreditCard,
  Dumbbell,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Laptop,
  PawPrint,
  PiggyBank,
  Plane,
  Receipt,
  Repeat,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tag,
  TrendingUp,
  Tv,
  Utensils,
  Wallet,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";

export interface CategoryIconOption {
  id: string;
  label: string;
  icon: LucideIcon;
}

export const CATEGORY_ICON_OPTIONS: readonly CategoryIconOption[] = [
  { id: "utensils", label: "Alimentação", icon: Utensils },
  { id: "shopping-cart", label: "Mercado", icon: ShoppingCart },
  { id: "home", label: "Moradia", icon: Home },
  { id: "zap", label: "Energia / Contas", icon: Zap },
  { id: "wifi", label: "Internet / Telefone", icon: Wifi },
  { id: "car", label: "Transporte", icon: Car },
  { id: "bike", label: "Moto / Bicicleta", icon: Bike },
  { id: "fuel", label: "Combustível", icon: Fuel },
  { id: "heart-pulse", label: "Saúde", icon: HeartPulse },
  { id: "dumbbell", label: "Academia", icon: Dumbbell },
  { id: "graduation-cap", label: "Educação", icon: GraduationCap },
  { id: "book-open", label: "Cursos / Livros", icon: BookOpen },
  { id: "sparkles", label: "Lazer", icon: Sparkles },
  { id: "gamepad-2", label: "Jogos", icon: Gamepad2 },
  { id: "tv", label: "Streaming / TV", icon: Tv },
  { id: "credit-card", label: "Cartão", icon: CreditCard },
  { id: "receipt", label: "Boletos / Taxas", icon: Receipt },
  { id: "repeat", label: "Assinaturas", icon: Repeat },
  { id: "shopping-bag", label: "Compras", icon: ShoppingBag },
  { id: "smartphone", label: "Celular / Tech", icon: Smartphone },
  { id: "laptop", label: "Trabalho / PC", icon: Laptop },
  { id: "banknote", label: "Salário / Renda", icon: Banknote },
  { id: "briefcase", label: "Renda Extra", icon: Briefcase },
  { id: "piggy-bank", label: "Reserva / Guardado", icon: PiggyBank },
  { id: "trending-up", label: "Metas / Futuro", icon: TrendingUp },
  { id: "shield-check", label: "Seguros", icon: ShieldCheck },
  { id: "paw-print", label: "Pets", icon: PawPrint },
  { id: "plane", label: "Viagem", icon: Plane },
  { id: "gift", label: "Presentes", icon: Gift },
  { id: "wrench", label: "Manutenção", icon: Wrench },
  { id: "wallet", label: "Carteira", icon: Wallet },
  { id: "tag", label: "Outros", icon: Tag },
];

export const CATEGORY_COLOR_PRESETS = [
  "#0F766E",
  "#0284C7",
  "#2563EB",
  "#7C3AED",
  "#DB2777",
  "#DC2626",
  "#EA580C",
  "#D97706",
  "#16A34A",
  "#059669",
  "#4F46E5",
  "#64748B",
] as const;

const ICON_BY_ID = new Map<string, LucideIcon>(
  CATEGORY_ICON_OPTIONS.map((opt) => [opt.id, opt.icon]),
);

// Aliases de ícones legados já existentes no banco
const LEGACY_ICON_ALIASES: Record<string, string> = {
  heart: "heart-pulse",
  "file-text": "receipt",
  "dollar-sign": "banknote",
  coins: "banknote",
  bus: "car",
  film: "tv",
  music: "sparkles",
  coffee: "utensils",
  house: "home",
  card: "credit-card",
};

function stripForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Resolve o identificador de ícone ideal de uma categoria (pelo campo `icon` salvo
 * ou inferido pelo nome caso seja `tag`/vazio).
 */
export function resolveCategoryIconId(
  icon?: string | null,
  categoryName?: string | null,
): string {
  const raw = (icon ?? "").trim().toLowerCase();
  if (raw && ICON_BY_ID.has(raw) && raw !== "tag") {
    return raw;
  }
  if (raw && LEGACY_ICON_ALIASES[raw]) {
    return LEGACY_ICON_ALIASES[raw]!;
  }

  const name = stripForMatch(categoryName ?? "");
  if (name) {
    if (name.includes("alimenta") || name.includes("restaur") || name.includes("comida")) return "utensils";
    if (name.includes("mercado") || name.includes("super")) return "shopping-cart";
    if (name.includes("moradia") || name.includes("aluguel") || name.includes("casa")) return "home";
    if (name.includes("internet") || name.includes("telefon") || name.includes("celular")) return "wifi";
    if (name.includes("conta") || name.includes("luz") || name.includes("agua") || name.includes("energia")) return "zap";
    if (name.includes("moto")) return "bike";
    if (name.includes("gasolina") || name.includes("combust")) return "fuel";
    if (name.includes("transporte") || name.includes("uber") || name.includes("carro")) return "car";
    if (name.includes("academia") || name.includes("esporte")) return "dumbbell";
    if (name.includes("saude") || name.includes("farmac") || name.includes("medic")) return "heart-pulse";
    if (name.includes("educa") || name.includes("faculdade") || name.includes("escola")) return "graduation-cap";
    if (name.includes("lazer") || name.includes("cinema") || name.includes("viagem")) return "sparkles";
    if (name.includes("cartao") || name.includes("fatura")) return "credit-card";
    if (name.includes("assinatura") || name.includes("streaming")) return "repeat";
    if (name.includes("compra") || name.includes("roupa") || name.includes("vestu")) return "shopping-bag";
    if (name.includes("salario") || name.includes("renda")) return "banknote";
    if (name.includes("reserva") || name.includes("guard") || name.includes("poup") || name.includes("invest")) return "piggy-bank";
    if (name.includes("pet")) return "paw-print";
    if (name.includes("presente")) return "gift";
  }

  if (raw && ICON_BY_ID.has(raw)) return raw;
  return "tag";
}

export function getCategoryIconComponent(
  icon?: string | null,
  categoryName?: string | null,
): LucideIcon {
  const resolved = resolveCategoryIconId(icon, categoryName);
  return ICON_BY_ID.get(resolved) ?? Tag;
}

export function CategoryIcon({
  icon,
  name,
  className = "h-3.5 w-3.5",
}: {
  icon?: string | null;
  name?: string | null;
  className?: string;
}) {
  return createElement(getCategoryIconComponent(icon, name), {
    className,
    "aria-hidden": true,
  });
}

export function CategoryBadge({
  name,
  icon,
  color = "#64748B",
  compact = false,
  className = "",
}: {
  name: string;
  icon?: string | null;
  color?: string | null;
  compact?: boolean;
  className?: string;
}) {
  const safeColor = color && /^#[0-9A-Fa-f]{6}$/.test(color) ? color : "#64748B";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-semibold ${
        compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
      } ${className}`}
      style={{
        backgroundColor: `${safeColor}1A`,
        color: safeColor,
      }}
    >
      <CategoryIcon
        icon={icon}
        name={name}
        className={compact ? "h-2.5 w-2.5 shrink-0" : "h-3 w-3 shrink-0"}
      />
      <span className="truncate max-w-[120px]">{name}</span>
    </span>
  );
}
