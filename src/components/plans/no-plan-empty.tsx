import { ArrowRight, FolderPlus } from "lucide-react";
import Link from "next/link";

export function NoActivePlanState({ featureName }: { featureName: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
      <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--accent)]">
        <FolderPlus className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-xl font-bold text-[var(--fg)]">
        Crie um planejamento para usar {featureName}
      </h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-[var(--fg-muted)]">
        Cada planejamento possui seus próprios pagamentos, categorias, cartões e
        lançamentos totalmente independentes.
      </p>
      <Link
        href="/planejamentos?novo=1"
        className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-fg)] shadow-sm hover:opacity-95"
      >
        Criar primeiro planejamento
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
