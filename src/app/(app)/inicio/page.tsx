import {
  ArrowRight,
  Calendar,
  Columns2,
  FolderKanban,
  FolderPlus,
  Layers,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PlanBadge } from "@/components/plans/plan-icon";
import { Alert } from "@/components/ui/alert";
import { DEFAULT_TIMEZONE, formatIsoDateBr } from "@/lib/finance/dates";
import { formatCentsToBrl } from "@/lib/finance/money";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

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
  const context = await getUserPlansContext();
  if (!context) {
    redirect("/entrar");
  }

  const { profile, email, activePlans, archivedPlans, activePlan } = context;

  const firstName =
    (profile?.full_name || email.split("@")[0] || "Olá")
      .trim()
      .split(/\s+/)[0];

  const totalPlans = activePlans.length + archivedPlans.length;

  return (
    <div className="space-y-6">
      {params.aviso === "senha_atualizada" && (
        <Alert variant="success" title="Senha atualizada">
          Sua nova senha foi salva com sucesso.
        </Alert>
      )}

      {activePlan ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3.5">
              <PlanBadge
                icon={activePlan.icon}
                color={activePlan.color}
                size="lg"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                  Planejamento ativo · Olá, {firstName}
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--fg)] sm:text-3xl">
                  {activePlan.name}
                </h1>
                <p className="mt-1 text-sm text-[var(--fg-muted)]">
                  {activePlan.description ||
                    "Todos os saldos, pagamentos, categorias, lançamentos, metas e chat deste planejamento são independentes."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href="/planejamentos"
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
              >
                <FolderKanban className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                Gerenciar planejamentos
              </Link>
              {totalPlans >= 2 && (
                <Link
                  href="/planejamentos/comparar"
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-fg)] shadow-xs hover:opacity-95"
                >
                  <Columns2 className="h-4 w-4" aria-hidden="true" />
                  Comparar dois
                </Link>
              )}
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <article className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
                <Wallet className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                Saldo inicial
              </div>
              <p
                className={`mt-2 text-2xl font-extrabold tabular-nums ${
                  activePlan.initial_balance_cents < 0
                    ? "text-[var(--danger)]"
                    : "text-[var(--fg)]"
                }`}
              >
                {formatCentsToBrl(activePlan.initial_balance_cents)}
              </p>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">
                Armazenado em centavos exatos (BRL)
              </p>
            </article>

            <article className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
                <Calendar className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                Data do saldo inicial
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[var(--fg)]">
                {formatIsoDateBr(activePlan.initial_balance_date)}
              </p>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">
                Fuso {profile?.timezone ?? DEFAULT_TIMEZONE}
              </p>
            </article>

            <article className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
                <Layers className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                Seus planejamentos
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[var(--fg)]">
                {activePlans.length} ativo{activePlans.length === 1 ? "" : "s"}
              </p>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">
                {archivedPlans.length > 0
                  ? `${archivedPlans.length} arquivado${archivedPlans.length === 1 ? "" : "s"}`
                  : "Use o seletor no topo para trocar rapidamente"}
              </p>
            </article>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-xs">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--accent)]">
            <FolderPlus className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            Bem-vindo, {firstName}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--fg)]">
            Crie seu primeiro planejamento financeiro
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[var(--fg-muted)]">
            No Meu Bolso, você pode criar planejamentos ilimitados e totalmente
            independentes (ex.: Pessoal, Casa, Viagem ou Reserva), cada um com
            sua cor, ícone e saldo inicial.
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/planejamentos?novo=1"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-fg)] shadow-sm hover:opacity-95"
            >
              Criar primeiro planejamento
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/conta"
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
            >
              Configurar perfil e tema
            </Link>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]"
            aria-hidden="true"
          />
          <div className="space-y-1 text-sm">
            <h2 className="font-bold text-[var(--fg)]">
              Isolamento garantido por banco de dados (RLS)
            </h2>
            <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
              Cada planejamento pertence exclusivamente à sua conta ({email}) com
              Row Level Security ativo no PostgreSQL. Na Etapa 3, pagamentos,
              categorias, cartões e lançamentos serão vinculados diretamente ao
              planejamento selecionado acima.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
