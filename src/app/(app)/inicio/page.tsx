import {
  CheckCircle2,
  Clock,
  Download,
  Lock,
  ShieldCheck,
  UserCog,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { DEFAULT_TIMEZONE, formatDateTimeSaoPaulo } from "@/lib/finance/dates";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Início",
};

export default async function InicioPage({
  searchParams,
}: {
  searchParams: Promise<{ aviso?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = user
    ? await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle()
    : { data: null };

  const firstName =
    (profile?.full_name || user?.email?.split("@")[0] || "Olá")
      .trim()
      .split(/\s+/)[0];

  const createdAtFormatted = user?.created_at
    ? formatDateTimeSaoPaulo(user.created_at)
    : "—";

  return (
    <div className="space-y-6">
      {params.aviso === "senha_atualizada" && (
        <Alert variant="success" title="Senha atualizada">
          Sua nova senha foi salva com sucesso.
        </Alert>
      )}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
          Etapa 1 · Conta autenticada
        </p>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--fg)] sm:text-3xl">
          Bem-vindo, {firstName}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--fg-muted)]">
          Sua conta está ativa e protegida por Row Level Security (RLS) no
          PostgreSQL. A partir da Etapa 2, você poderá criar múltiplos
          planejamentos independentes, cadastrar pagamentos, categorias e
          lançamentos diretamente neste painel.
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link
            href="/conta"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-fg)] shadow-sm transition-opacity hover:opacity-95"
          >
            <UserCog className="h-4 w-4" aria-hidden="true" />
            Editar perfil e preferências
          </Link>
          <a
            href="/api/account/export"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Exportar dados da conta (JSON)
          </a>
        </div>
      </section>

      <section
        aria-label="Resumo técnico da conta"
        className="grid gap-4 sm:grid-cols-3"
      >
        <article className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
            <ShieldCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            Isolamento de dados
          </div>
          <p className="mt-2 text-lg font-bold text-[var(--fg)]">RLS ativo</p>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            Apenas sua sessão autenticada pode ler ou alterar seus registros.
          </p>
        </article>

        <article className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
            <Clock className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            Fuso e precisão
          </div>
          <p className="mt-2 text-lg font-bold text-[var(--fg)]">
            {profile?.timezone ?? DEFAULT_TIMEZONE}
          </p>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            Valores armazenados em centavos (BRL inteiros).
          </p>
        </article>

        <article className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
            <Lock className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            Conta criada em
          </div>
          <p className="mt-2 text-lg font-bold tabular-nums text-[var(--fg)]">
            {createdAtFormatted}
          </p>
          <p className="mt-1 truncate text-xs text-[var(--fg-muted)]">
            {user?.email}
          </p>
        </article>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
        <h2 className="text-base font-bold text-[var(--fg)]">
          Recursos ativos nesta etapa
        </h2>
        <ul className="mt-3 grid gap-2 text-sm text-[var(--fg-muted)] sm:grid-cols-2">
          <li className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            Login por e-mail/senha e Google OAuth
          </li>
          <li className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            Confirmação de e-mail e recuperação de senha
          </li>
          <li className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            Perfil personalizável (tema e cor de destaque)
          </li>
          <li className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            Sair de todos os dispositivos, exportar JSON e excluir conta
          </li>
        </ul>
      </section>
    </div>
  );
}
