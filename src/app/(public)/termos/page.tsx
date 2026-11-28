import { ArrowLeft, FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export const metadata: Metadata = {
  title: "Termos de Uso",
};

export default function TermosPage() {
  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--fg)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Logo href="/" size="sm" />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Voltar ao início
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-amber-400/50 bg-amber-500/10 p-4 text-xs text-[var(--fg)]">
          <strong>Modelo para revisão jurídica:</strong> este documento é um
          modelo inicial de Termos de Uso para revisão antes da divulgação
          pública comercial.
        </div>

        <article className="space-y-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
          <div className="flex items-center gap-2 text-[var(--accent)]">
            <FileText className="h-5 w-5" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Condições de Uso
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--fg)] sm:text-3xl">
            Termos de Uso — Meu Bolso
          </h1>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            <h2 className="text-base font-bold text-[var(--fg)]">
              1. Finalidade da plataforma
            </h2>
            <p>
              O Meu Bolso é uma plataforma de organização e planejamento
              financeiro pessoal com cálculos determinísticos em centavos
              (BRL), fuso horário de São Paulo, importação/exportação e apoio
              analítico.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            <h2 className="text-base font-bold text-[var(--fg)]">
              2. Ausência de recomendação de investimentos
            </h2>
            <p>
              O Meu Bolso não presta assessoria financeira regulada nem faz
              recomendações de investimentos (ações, fundos, renda fixa ou
              criptoativos). Todas as decisões financeiras são de exclusiva
              responsabilidade do usuário.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            <h2 className="text-base font-bold text-[var(--fg)]">
              3. Uso responsável e controle dos dados
            </h2>
            <p>
              Você é responsável pela guarda das suas credenciais e pela revisão
              das prévias de importação e confirmações do assistente. A qualquer
              momento você pode exportar ou apagar permanentemente sua conta em{" "}
              <Link href="/conta" className="font-semibold text-[var(--accent)] hover:underline">
                Conta
              </Link>
              . Consulte também nossa{" "}
              <Link href="/privacidade" className="font-semibold text-[var(--accent)] hover:underline">
                Política de Privacidade
              </Link>
              .
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
