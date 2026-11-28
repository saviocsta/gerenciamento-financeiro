"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  DEFAULT_SHORTCUTS,
  normalizeDashboardOrder,
  type CustomShortcutMap,
} from "@/lib/keyboard/shortcuts";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import { profileUpdateSchema } from "@/lib/validators/auth";
import type { ActionResult } from "./auth";

export async function updateProfileAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = profileUpdateSchema.safeParse({
    fullName: formData.get("fullName"),
    theme: formData.get("theme"),
    accentColor: formData.get("accentColor"),
    reducedMotion: formData.get("reducedMotion") === "on",
    keyboardShortcutsEnabled: formData.get("keyboardShortcutsEnabled") === "on",
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors, message: "Verifique os dados do perfil." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        ok: false,
        message: "Sessão expirada. Entre novamente para salvar seu perfil.",
      };
    }

    const { error: updateError } = await supabase
      .from("profiles")
      .upsert(
        {
          id: user.id,
          email: user.email ?? "",
          full_name: parsed.data.fullName,
          theme: parsed.data.theme,
          accent_color: parsed.data.accentColor,
          reduced_motion: parsed.data.reducedMotion ?? false,
          keyboard_shortcuts_enabled: parsed.data.keyboardShortcutsEnabled ?? true,
        },
        { onConflict: "id" },
      );

    if (updateError) {
      return {
        ok: false,
        message: "Não foi possível salvar suas alterações no banco de dados.",
      };
    }

    revalidatePath("/inicio");
    revalidatePath("/conta");

    return {
      ok: true,
      message: "Perfil e preferências salvos com sucesso.",
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Erro inesperado ao atualizar perfil.",
    };
  }
}

export async function saveDashboardLayoutAction(
  order: string[],
): Promise<{ ok: boolean }> {
  const normalized = normalizeDashboardOrder(order);
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false };

  const { error } = await supabase
    .from("profiles")
    .update({ dashboard_layout: normalized as unknown as Json })
    .eq("id", user.id);

  if (error) return { ok: false };
  revalidatePath("/inicio");
  return { ok: true };
}

export async function completeOnboardingAction(): Promise<{ ok: boolean }> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false };

  const { error } = await supabase
    .from("profiles")
    .update({ onboarding_completed: true })
    .eq("id", user.id);

  if (error) return { ok: false };
  revalidatePath("/inicio");
  revalidatePath("/conta");
  return { ok: true };
}

const shortcutsOverrideSchema = z.record(
  z.string(),
  z.string().trim().min(1).max(16),
);

export async function updateKeyboardShortcutsAction(
  overrides: CustomShortcutMap,
): Promise<{ ok: boolean; message: string }> {
  const parsed = shortcutsOverrideSchema.safeParse(overrides);
  if (!parsed.success) {
    return { ok: false, message: "Teclas inválidas informadas." };
  }

  const allowedIds = new Set(
    DEFAULT_SHORTCUTS.filter((s) => s.customizable).map((s) => s.id),
  );
  const sanitized: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed.data)) {
    if (allowedIds.has(k as (typeof DEFAULT_SHORTCUTS)[number]["id"])) {
      sanitized[k] = v.slice(0, 1).toLowerCase();
    }
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sessão expirada." };

  const { error } = await supabase
    .from("profiles")
    .update({ keyboard_shortcuts: sanitized as Json })
    .eq("id", user.id);

  if (error) {
    return { ok: false, message: "Não foi possível salvar os atalhos." };
  }

  revalidatePath("/conta");
  revalidatePath("/inicio");
  return { ok: true, message: "Atalhos personalizados salvos com sucesso." };
}
