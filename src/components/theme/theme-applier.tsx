"use client";

import { useEffect } from "react";
import type { ThemePreference } from "@/lib/supabase/types";

interface ThemeApplierProps {
  theme: ThemePreference;
  accentColor: string;
  reducedMotion?: boolean;
}

function getContrastingForeground(hexColor: string): string {
  const hex = hexColor.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const luminance =
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

  return luminance > 0.36 ? "#042f2e" : "#ffffff";
}

const LEGACY_DEFAULT_ACCENTS = new Set(["#0F766E", "#14B8A6", "#3FB6A0"]);

export function ThemeApplier({
  theme,
  accentColor,
  reducedMotion = false,
}: ThemeApplierProps) {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-reduced-motion", reducedMotion ? "true" : "false");
    const normalized = accentColor?.toUpperCase() ?? "";
    if (
      /^#[0-9A-F]{6}$/.test(normalized) &&
      !LEGACY_DEFAULT_ACCENTS.has(normalized)
    ) {
      root.style.setProperty("--accent", normalized);
      root.style.setProperty(
        "--accent-fg",
        getContrastingForeground(normalized),
      );
    } else {
      root.style.removeProperty("--accent");
      root.style.removeProperty("--accent-fg");
    }
  }, [theme, accentColor, reducedMotion]);

  return null;
}
