import {
  Briefcase,
  Building2,
  Car,
  GraduationCap,
  Heart,
  Home,
  PiggyBank,
  Plane,
  ShoppingBag,
  Sparkles,
  Target,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { PlanIconId } from "@/lib/supabase/types";

const ICON_MAP: Record<PlanIconId, LucideIcon> = {
  wallet: Wallet,
  home: Home,
  briefcase: Briefcase,
  plane: Plane,
  heart: Heart,
  car: Car,
  "graduation-cap": GraduationCap,
  "piggy-bank": PiggyBank,
  sparkles: Sparkles,
  "shopping-bag": ShoppingBag,
  building: Building2,
  target: Target,
};

export function PlanIcon({
  icon,
  className = "h-4 w-4",
}: {
  icon: PlanIconId;
  className?: string;
}) {
  const Icon = ICON_MAP[icon] ?? Wallet;
  return <Icon className={className} aria-hidden="true" />;
}

export function PlanBadge({
  icon,
  color,
  size = "md",
}: {
  icon: PlanIconId;
  color: string;
  size?: "sm" | "md" | "lg";
}) {
  const boxClass =
    size === "sm"
      ? "h-7 w-7 rounded-lg"
      : size === "lg"
        ? "h-12 w-12 rounded-2xl"
        : "h-9 w-9 rounded-xl";
  const iconClass =
    size === "sm" ? "h-3.5 w-3.5" : size === "lg" ? "h-6 w-6" : "h-4 w-4";

  return (
    <span
      className={`inline-flex ${boxClass} shrink-0 items-center justify-center text-white shadow-xs`}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      <PlanIcon icon={icon} className={iconClass} />
    </span>
  );
}
