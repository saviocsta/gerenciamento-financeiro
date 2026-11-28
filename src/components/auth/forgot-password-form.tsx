"use client";

import { useActionState } from "react";
import { forgotPasswordAction, type ActionResult } from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ForgotPasswordForm() {
  const [state, formAction, isPending] = useActionState<
    ActionResult | null,
    FormData
  >(forgotPasswordAction, null);

  return (
    <div className="space-y-4">
      {state?.ok && state.message && (
        <Alert variant="success" title="Verifique seu e-mail">
          {state.message}
        </Alert>
      )}
      {state && !state.ok && state.message && (
        <Alert variant="error">{state.message}</Alert>
      )}

      <form action={formAction} className="space-y-4" noValidate>
        <Input
          name="email"
          type="email"
          label="E-mail da conta"
          placeholder="voce@exemplo.com.br"
          autoComplete="email"
          required
          error={state?.fieldErrors?.email}
        />

        <Button type="submit" fullWidth loading={isPending}>
          Enviar link de recuperação
        </Button>
      </form>
    </div>
  );
}
