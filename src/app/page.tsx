import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { getSupabasePublicConfig } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const highlights = [
  {
    icon: ShieldCheck,
    title: "Privacidade e isolamento real",
    description:
      "Row Level Security em todas as tabelas do PostgreSQL. Nenhuma senha de banco nem número completo de cartão é solicitado.",
  },
  {
    icon: CalendarClock,
    title: "Cálculos determinísticos",
    description:
      "Valores sempre em centavos inteiros e fuso de São Paulo. Dias úteis, parcelas e previsões feitos em código testado.",
  },
  {
    icon: Layers,
    title: "Vários planejamentos independentes",
    description:
      "Separe vida pessoal, casa, viagem ou metas sem misturar saldos, categorias, parcelas ou histórico.",
  },
  {
    icon: Lock,
    title: "Controle total dos seus dados",
    description:
      "Exporte tudo em JSON quando quiser, encerre sessões em todos os dispositivos ou exclua sua conta de forma definitiva.",
  },
];

export default async function HomePage() {
  let isAuthenticated = false;

  if (getSupabasePublicConfig()) {
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      isAuthenticated = Boolean(user);
    } catch {
      isAuthenticated = false;
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg)] text-[var(--fg)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--surface)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo href="/" />
          <nav aria-label="Navegação principal" className="flex items-center gap-2 sm:gap-3">
            {isAuthenticated ? (
              <Link
                href="/inicio"
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-fg)] shadow-sm transition-opacity hover:opacity-95"
              >
                Abrir meu painel
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/entrar"
                  className="inline-flex min-h-10 items-center rounded-xl px-3.5 py-2 text-sm font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
                >
                  Entrar
                </Link>
                <Link
                  href="/cadastro"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-fg)] shadow-sm transition-opacity hover:opacity-95"
                >
                  Criar conta
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 pb-14 pt-12 sm:px-6 sm:pt-20">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1 text-xs font-semibold text-[var(--accent)] shadow-xs">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Planejamento financeiro feito para a rotina brasileira
            </span>
            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-[var(--fg)] sm:text-5xl sm:leading-tight">
              Saiba exatamente quanto sobra até o próximo pagamento.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[var(--fg-muted)] sm:text-lg">
              O <strong>Meu Bolso</strong> organiza entradas, saídas, parcelas,
              cartões e previsões em centavos exatos — sem planilhas quebradas e
              sem compartilhar seus dados bancários.
            </p>

            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <Link
                href={isAuthenticated ? "/inicio" : "/cadastro"}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[var(--accent-fg)] shadow-sm transition-opacity hover:opacity-95"
              >
                {isAuthenticated ? "Ir para minha conta" : "Começar gratuitamente"}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              {!isAuthenticated && (
                <Link
                  href="/entrar"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-3 text-sm font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
                >
                  Já tenho conta
                </Link>
              )}
            </div>
          </div>

          <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs"
                >
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[var(--accent)]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h2 className="mt-4 text-base font-bold text-[var(--fg)]">
                    {item.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
                    {item.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="border-t border-[var(--border)] bg-[var(--surface)]">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <div className="flex flex-col gap-6 rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                  Versão completa · Organização financeira de ponta a ponta
                </p>
                <h2 className="text-xl font-bold text-[var(--fg)]">
                  Do salário por dia útil até previsões, importação, IA e PWA
                </h2>
                <ul className="mt-2 grid gap-1.5 text-sm text-[var(--fg-muted)] sm:grid-cols-2">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                    Ciclos entre pagamentos, feriados, 13º, férias e valor por dia
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                    Parcelamentos até 420x, rolagem de saldo, metas e simulador &ldquo;e se?&rdquo;
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                    Importação e exportação em XLSX, CSV, OFX, PDF e JSON com prévia editável
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                    Assistente IA isolado por planejamento, atalhos de teclado e PWA instalável
                  </li>
                </ul>
              </div>
              <Link
                href={isAuthenticated ? "/conta" : "/cadastro"}
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-fg)] shadow-sm transition-opacity hover:opacity-95"
              >
                {isAuthenticated ? "Gerenciar conta" : "Testar agora"}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-[var(--fg-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>Meu Bolso · Gestão e planejamento financeiro em português do Brasil.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/privacidade" className="font-semibold text-[var(--fg)] hover:text-[var(--accent)] hover:underline">
              Privacidade (LGPD)
            </Link>
            <Link href="/termos" className="font-semibold text-[var(--fg)] hover:text-[var(--accent)] hover:underline">
              Termos de Uso
            </Link>
            <span>America/Sao_Paulo · BRL</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
