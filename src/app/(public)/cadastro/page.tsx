import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { getSupabasePublicConfig } from "@/lib/supabase/env";

export const metadata: Metadata = {
  title: "Criar conta",
};

export default function RegisterPage() {
  const supabaseConfigured = Boolean(getSupabasePublicConfig());

  return (
    <AuthShell
      title="Criar sua conta"
      subtitle="Comece a planejar suas finanças com controle total e privacidade."
      footer={
        <>
          Já possui cadastro?{" "}
          <Link
            href="/entrar"
            className="font-semibold text-[var(--accent)] hover:underline"
          >
            Entrar
          </Link>
        </>
      }
    >
      <RegisterForm supabaseConfigured={supabaseConfigured} />
    </AuthShell>
  );
}
