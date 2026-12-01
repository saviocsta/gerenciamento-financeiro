import { ArrowLeft, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export const metadata: Metadata = {
  title: "Política de Privacidade (LGPD)",
};

export default function PrivacidadePage() {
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
          <strong>Modelo para revisão jurídica:</strong> este texto serve como
          base transparente de conformidade com a LGPD e deve ser revisado antes
          de eventual divulgação pública comercial.
        </div>

        <article className="space-y-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
          <div className="flex items-center gap-2 text-[var(--accent)]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Conformidade LGPD · Lei nº 13.709/2018
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--fg)] sm:text-3xl">
            Política de Privacidade — Meu Bolso
          </h1>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            <h2 className="text-base font-bold text-[var(--fg)]">
              1. Dados coletados e minimização
            </h2>
            <p>
              Coletamos apenas os dados necessários para autenticação (nome,
              e-mail), preferências de interface e os registros financeiros que
              você escolhe cadastrar ou importar. <strong>Nunca</strong>{" "}
              solicitamos senhas bancárias, número completo de cartão ou CVV.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            <h2 className="text-base font-bold text-[var(--fg)]">
              2. Segurança e isolamento real
            </h2>
            <p>
              Todas as tabelas do banco PostgreSQL utilizam Row Level Security
              (RLS), garantindo que cada conta acesse exclusivamente seus
              próprios dados. Tráfego criptografado via HTTPS, cabeçalhos CSP e
              HSTS, validação de arquivos e chaves sensíveis mantidas somente no
              servidor.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            <h2 className="text-base font-bold text-[var(--fg)]">
              3. Seus direitos como titular (Art. 18 da LGPD)
            </h2>
            <p>
              Na página{" "}
              <Link href="/conta" className="font-semibold text-[var(--accent)] hover:underline">
                Conta
              </Link>{" "}
              você pode, de forma autônoma: atualizar seus dados, encerrar
              sessões em todos os dispositivos, baixar cópia completa em JSON
              (portabilidade) e excluir permanentemente sua conta e todos os
              registros vinculados.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            <h2 className="text-base font-bold text-[var(--fg)]">
              4. Assistente de Inteligência Artificial
            </h2>
            <p>
              O assistente analisa exclusivamente os resultados pré-calculados
              do planejamento ativo, exige confirmação explícita antes de
              qualquer alteração e não realiza recomendações de investimentos.
              Quando um provedor externo de IA está ativo no servidor, apenas o
              resumo numérico necessário daquela consulta é enviado, sem
              compartilhar senhas ou dados de outros planejamentos.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            <h2 className="text-base font-bold text-[var(--fg)]">
              5. Infraestrutura, retenção e exclusão
            </h2>
            <p>
              O aplicativo utiliza infraestrutura em nuvem com criptografia em
              trânsito e em repouso (hospedagem na Vercel e banco de dados e
              autenticação no Supabase). Seus registros permanecem ativos
              enquanto sua conta existir. Ao acionar a exclusão permanente na
              página{" "}
              <Link href="/conta" className="font-semibold text-[var(--accent)] hover:underline">
                Conta
              </Link>
              , todos os planejamentos, lançamentos, regras, metas e conversas
              de IA vinculados ao seu usuário são apagados em cascata do banco
              de dados.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            <h2 className="text-base font-bold text-[var(--fg)]">
              6. Contato sobre privacidade
            </h2>
            <p>
              Para dúvidas, solicitações sobre seus dados pessoais ou reporte de
              incidentes de segurança, entre em contato pelo e-mail do
              responsável pelo projeto:{" "}
              <a
                href="mailto:savio.azevedo.decosta@gmail.com"
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                savio.azevedo.decosta@gmail.com
              </a>
              .
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
