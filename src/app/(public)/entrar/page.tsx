import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { getSupabasePublicConfig } from "@/lib/supabase/env";

export const metadata: Metadata = {
  title: "Entrar",
};

const noticeMap: Record<string, string> = {
  saiu: "Você saiu da sua conta neste dispositivo.",
  saiu_todos: "Todas as suas sessões foram encerradas com segurança.",
  conta_excluida: "Sua conta e seus dados foram excluídos permanentemente.",
};

const errorMap: Record<string, string> = {
  oauth: "A autenticação com o Google foi cancelada ou recusada.",
  callback: "Não foi possível validar sua sessão. Tente entrar novamente.",
  link_invalido: "O link de confirmação ou recuperação expirou ou é inválido.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ proximo?: string; aviso?: string; erro?: string }>;
}) {
  const params = await searchParams;
  const supabaseConfigured = Boolean(getSupabasePublicConfig());

  return (
    <AuthShell
      title="Entrar no Meu Bolso"
      subtitle="Acesse seus planejamentos financeiros com segurança."
      footer={
        <>
          Ainda não tem conta?{" "}
          <Link
            href="/cadastro"
            className="font-semibold text-[var(--accent)] hover:underline"
          >
            Criar conta grátis
          </Link>
        </>
      }
    >
      <LoginForm
        proximo={params.proximo}
        initialNotice={params.aviso ? noticeMap[params.aviso] : undefined}
        initialError={params.erro ? errorMap[params.erro] : undefined}
        supabaseConfigured={supabaseConfigured}
      />
    </AuthShell>
  );
}
