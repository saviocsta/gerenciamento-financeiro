import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export const metadata: Metadata = {
  title: "Redefinir senha",
};

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Definir nova senha"
      subtitle="Escolha uma nova senha segura para proteger sua conta."
      footer={
        <Link
          href="/entrar"
          className="font-semibold text-[var(--accent)] hover:underline"
        >
          Ir para o login
        </Link>
      }
    >
      <ResetPasswordForm />
    </AuthShell>
  );
}
