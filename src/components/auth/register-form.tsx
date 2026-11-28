"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import {
  registerAction,
  resendConfirmationEmailAction,
  type ActionResult,
} from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GoogleAuthButton } from "./google-button";

export function RegisterForm({
  supabaseConfigured,
}: {
  supabaseConfigured: boolean;
}) {
  const [state, formAction, isPending] = useActionState<
    ActionResult | null,
    FormData
  >(registerAction, null);

  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [isResending, startResend] = useTransition();

  function handleResend(email: string) {
    setResendMessage(null);
    setResendError(null);
    startResend(async () => {
      const result = await resendConfirmationEmailAction(email);
      if (result.ok) {
        setResendMessage(result.message ?? "E-mail reenviado.");
      } else {
        setResendError(result.message ?? "Erro ao reenviar.");
      }
    });
  }

  if (state?.ok && state.requiresEmailConfirmation && state.email) {
    return (
      <div className="space-y-4">
        <Alert variant="success" title="Confirme seu e-mail">
          {state.message}
        </Alert>
        <p className="text-sm text-[var(--fg-muted)]">
          Enviamos o link para <strong className="text-[var(--fg)]">{state.email}</strong>.
          Não encontrou? Confira a pasta de spam ou solicite um novo envio.
        </p>
        {resendMessage && <Alert variant="info">{resendMessage}</Alert>}
        {resendError && <Alert variant="error">{resendError}</Alert>}
        <Button
          type="button"
          variant="secondary"
          fullWidth
          loading={isResending}
          onClick={() => handleResend(state.email!)}
        >
          Reenviar e-mail de confirmação
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!supabaseConfigured && (
        <Alert variant="warning" title="Banco de dados ainda não conectado">
          Configure as variáveis do Supabase em <code>.env.local</code> para
          criar contas reais.
        </Alert>
      )}

      {state && !state.ok && state.message && (
        <Alert variant="error">{state.message}</Alert>
      )}

      <GoogleAuthButton label="Criar conta com Google" />

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[var(--border)]" />
        <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wider text-[var(--fg-muted)]">
          ou com e-mail
        </span>
        <div className="flex-grow border-t border-[var(--border)]" />
      </div>

      <form action={formAction} className="space-y-4" noValidate>
        <Input
          name="fullName"
          type="text"
          label="Seu nome"
          placeholder="Como prefere ser chamado"
          autoComplete="name"
          required
          error={state?.fieldErrors?.fullName}
        />

        <Input
          name="email"
          type="email"
          label="E-mail"
          placeholder="voce@exemplo.com.br"
          autoComplete="email"
          required
          error={state?.fieldErrors?.email}
        />

        <Input
          name="password"
          type="password"
          label="Senha"
          placeholder="Mínimo de 8 caracteres"
          autoComplete="new-password"
          hint="Use letras, números e símbolos para maior proteção."
          required
          error={state?.fieldErrors?.password}
        />

        <Input
          name="confirmPassword"
          type="password"
          label="Confirmar senha"
          placeholder="Repita sua senha"
          autoComplete="new-password"
          required
          error={state?.fieldErrors?.confirmPassword}
        />

        <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
          Ao criar sua conta, você concorda com nossos{" "}
          <Link href="/termos" className="font-semibold text-[var(--accent)] hover:underline">
            Termos de Uso
          </Link>{" "}
          e com a{" "}
          <Link href="/privacidade" className="font-semibold text-[var(--accent)] hover:underline">
            Política de Privacidade (LGPD)
          </Link>
          .
        </p>

        <Button type="submit" fullWidth loading={isPending}>
          Criar conta grátis
        </Button>
      </form>
    </div>
  );
}
