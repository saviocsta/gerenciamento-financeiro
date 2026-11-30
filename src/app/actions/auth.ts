"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAppUrl } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/validators/auth";

export interface ActionResult {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
  requiresEmailConfirmation?: boolean;
  email?: string;
}

function mapSupabaseAuthError(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes("invalid login credentials")) {
    return "E-mail ou senha incorretos.";
  }
  if (normalized.includes("email not confirmed")) {
    return "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada ou spam.";
  }
  if (normalized.includes("user already registered")) {
    return "Já existe uma conta cadastrada com este e-mail.";
  }
  if (normalized.includes("rate limit")) {
    return "Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.";
  }
  if (normalized.includes("password should be at least")) {
    return "A senha não atende aos requisitos mínimos de segurança.";
  }
  if (normalized.includes("same password")) {
    return "A nova senha precisa ser diferente da senha atual.";
  }
  return "Não foi possível concluir a operação. Tente novamente.";
}

async function resolveOrigin(): Promise<string> {
  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin");
  if (origin) return getAppUrl(origin);
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const proto = requestHeaders.get("x-forwarded-proto") ?? "http";
  return getAppUrl(host ? `${proto}://${host}` : undefined);
}

export async function loginWithPasswordAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors, message: "Revise os campos informados." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error) {
      return {
        ok: false,
        message: mapSupabaseAuthError(error.message),
      };
    }
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Erro ao conectar com o serviço de autenticação.",
    };
  }

  const nextPathRaw = String(formData.get("proximo") ?? "/inicio");
  const safeNext =
    nextPathRaw.startsWith("/") && !nextPathRaw.startsWith("//")
      ? nextPathRaw
      : "/inicio";

  redirect(safeNext);
}

export async function registerAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = registerSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors, message: "Revise os dados do cadastro." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const origin = await resolveOrigin();

    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo: `${origin}/auth/callback?next=/inicio`,
        data: {
          full_name: parsed.data.fullName,
        },
      },
    });

    if (error) {
      return {
        ok: false,
        message: mapSupabaseAuthError(error.message),
      };
    }

    if (data.session) {
      redirect("/inicio");
    }

    return {
      ok: true,
      requiresEmailConfirmation: true,
      email: parsed.data.email,
      message:
        "Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme para acessar o Meu Bolso.",
    };
  } catch (error) {
    if (error instanceof Error && error.message === "NEXT_REDIRECT") {
      throw error;
    }
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Erro ao criar conta. Tente novamente.",
    };
  }
}

export async function resendConfirmationEmailAction(email: string): Promise<ActionResult> {
  const emailParsed = forgotPasswordSchema.safeParse({ email });
  if (!emailParsed.success) {
    return { ok: false, message: "E-mail inválido para reenvio." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const origin = await resolveOrigin();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: emailParsed.data.email,
      options: {
        emailRedirectTo: `${origin}/auth/callback?next=/inicio`,
      },
    });

    if (error) {
      return { ok: false, message: mapSupabaseAuthError(error.message) };
    }

    return {
      ok: true,
      message: "E-mail de confirmação reenviado. Verifique sua caixa de entrada e spam.",
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível reenviar o e-mail agora.",
    };
  }
}

export async function forgotPasswordAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: { email: parsed.error.issues[0]?.message ?? "E-mail inválido." },
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const origin = await resolveOrigin();

    const { error } = await supabase.auth.resetPasswordForEmail(
      parsed.data.email,
      {
        redirectTo: `${origin}/auth/callback?next=/redefinir-senha`,
      },
    );

    if (error) {
      return { ok: false, message: mapSupabaseAuthError(error.message) };
    }

    return {
      ok: true,
      message:
        "Se o e-mail estiver cadastrado, enviaremos um link para redefinir sua senha em instantes.",
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Erro ao solicitar recuperação de senha.",
    };
  }
}

export async function resetPasswordAction(
  _prevState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors, message: "Revise a nova senha informada." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        ok: false,
        message: "Link expirado ou sessão inválida. Solicite uma nova recuperação de senha.",
      };
    }

    const { error } = await supabase.auth.updateUser({
      password: parsed.data.password,
    });

    if (error) {
      return { ok: false, message: mapSupabaseAuthError(error.message) };
    }
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar sua senha.",
    };
  }

  redirect("/inicio?aviso=senha_atualizada");
}

export async function signInWithGoogleAction(): Promise<ActionResult> {
  let redirectUrl: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const origin = await resolveOrigin();

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/auth/callback?next=/inicio`,
        queryParams: {
          access_type: "offline",
          prompt: "consent",
        },
      },
    });

    if (error || !data.url) {
      return {
        ok: false,
        message:
          "Login com Google indisponível no momento. Verifique a configuração do provedor OAuth.",
      };
    }

    redirectUrl = data.url;
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível iniciar o login com Google.",
    };
  }

  redirect(redirectUrl);
}

/**
 * Gera a URL do Google OAuth preservando o cookie PKCE dentro da WebView do APK Android,
 * retornando a URL para ser aberta via Chrome Custom Tabs (@capacitor/browser).
 */
export async function getGoogleOAuthUrlForNativeAppAction(): Promise<
  ActionResult & { oauthUrl?: string }
> {
  try {
    const supabase = await createSupabaseServerClient();
    const origin = await resolveOrigin();

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/auth/callback?next=/inicio&native=1`,
        queryParams: {
          access_type: "offline",
          prompt: "consent",
        },
      },
    });

    if (error || !data.url) {
      return {
        ok: false,
        message:
          "Login com Google indisponível no momento. Tente entrar com e-mail e senha.",
      };
    }

    return { ok: true, oauthUrl: data.url };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível iniciar o login com Google.",
    };
  }
}

export async function signOutLocalAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/entrar?aviso=saiu");
}

export async function signOutAllDevicesAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/entrar?aviso=saiu_todos");
}
