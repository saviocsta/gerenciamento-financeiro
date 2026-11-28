"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginWithPasswordAction, type ActionResult } from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GoogleAuthButton } from "./google-button";

interface LoginFormProps {
  proximo?: string;
  initialNotice?: string;
  initialError?: string;
  supabaseConfigured: boolean;
}

export function LoginForm({
  proximo,
  initialNotice,
  initialError,
  supabaseConfigured,
}: LoginFormProps) {
  const [state, formAction, isPending] = useActionState<
    ActionResult | null,
    FormData
  >(loginWithPasswordAction, null);

  return (
    <div className="space-y-5">
      {!supabaseConfigured && (
        <Alert variant="warning" title="Banco de dados ainda não conectado">
          Configure as variáveis do Supabase em <code>.env.local</code> para
          ativar a autenticação.
        </Alert>
      )}

      {initialNotice && <Alert variant="success">{initialNotice}</Alert>}
      {initialError && <Alert variant="error">{initialError}</Alert>}
      {state && !state.ok && state.message && (
        <Alert variant="error">{state.message}</Alert>
      )}

      <GoogleAuthButton />

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[var(--border)]" />
        <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wider text-[var(--fg-muted)]">
          ou com e-mail
        </span>
        <div className="flex-grow border-t border-[var(--border)]" />
      </div>

      <form action={formAction} className="space-y-4" noValidate>
        {proximo && <input type="hidden" name="proximo" value={proximo} />}

        <Input
          name="email"
          type="email"
          label="E-mail"
          placeholder="voce@exemplo.com.br"
          autoComplete="email"
          required
          error={state?.fieldErrors?.email}
        />

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="password"
              className="block text-sm font-medium text-[var(--fg)]"
            >
              Senha
            </label>
            <Link
              href="/recuperar-senha"
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Esqueci minha senha
            </Link>
          </div>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            placeholder="Sua senha"
            aria-invalid={Boolean(state?.fieldErrors?.password)}
            className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)]/70 focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
          />
          {state?.fieldErrors?.password && (
            <p role="alert" className="text-xs font-medium text-[var(--danger)]">
              {state.fieldErrors.password}
            </p>
          )}
        </div>

        <Button type="submit" fullWidth loading={isPending}>
          Entrar
        </Button>
      </form>
    </div>
  );
}
