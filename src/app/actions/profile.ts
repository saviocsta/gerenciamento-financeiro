"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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
