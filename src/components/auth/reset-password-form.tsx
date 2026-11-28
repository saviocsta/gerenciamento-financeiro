"use client";

import { useActionState } from "react";
import { resetPasswordAction, type ActionResult } from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ResetPasswordForm() {
  const [state, formAction, isPending] = useActionState<
    ActionResult | null,
    FormData
  >(resetPasswordAction, null);

  return (
    <div className="space-y-4">
      {state && !state.ok && state.message && (
        <Alert variant="error">{state.message}</Alert>
      )}

      <form action={formAction} className="space-y-4" noValidate>
        <Input
          name="password"
          type="password"
          label="Nova senha"
          placeholder="Mínimo de 8 caracteres"
          autoComplete="new-password"
          required
          error={state?.fieldErrors?.password}
        />

        <Input
          name="confirmPassword"
          type="password"
          label="Confirmar nova senha"
          placeholder="Repita a nova senha"
          autoComplete="new-password"
          required
          error={state?.fieldErrors?.confirmPassword}
        />

        <Button type="submit" fullWidth loading={isPending}>
          Salvar nova senha
        </Button>
      </form>
    </div>
  );
}
