import { ArrowLeft, SearchX } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg)] px-4 py-8">
      <header className="mx-auto w-full max-w-2xl">
        <Logo href="/" />
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center text-center">
        <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--accent)]">
          <SearchX className="h-7 w-7" aria-hidden="true" />
        </div>
        <p className="mt-5 text-xs font-semibold uppercase tracking-widest text-[var(--accent)]">
          Erro 404
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--fg)]">
          Página não encontrada
        </h1>
        <p className="mt-2 text-sm text-[var(--fg-muted)]">
          O endereço acessado não existe ou foi movido. Volte para a página
          inicial para continuar usando o Meu Bolso.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-fg)] shadow-sm transition-opacity hover:opacity-95"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Voltar para o início
        </Link>
      </main>
    </div>
  );
}
