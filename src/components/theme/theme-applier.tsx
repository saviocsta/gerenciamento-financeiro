"use client";

import { useEffect } from "react";
import type { ThemePreference } from "@/lib/supabase/types";

interface ThemeApplierProps {
  theme: ThemePreference;
  accentColor: string;
}

export function ThemeApplier({ theme, accentColor }: ThemeApplierProps) {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    if (/^#[0-9A-Fa-f]{6}$/.test(accentColor)) {
      root.style.setProperty("--accent", accentColor);
    }
  }, [theme, accentColor]);

  return null;
}
