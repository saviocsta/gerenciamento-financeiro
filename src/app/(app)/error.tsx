"use client";

import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Registra apenas no console para diagnóstico sem expor texto técnico na tela
    console.error("[Meu Bolso] Erro ao renderizar rota autenticada:", error?.digest ?? "sem-codigo");
  }, [error]);

  return (
    <div className="mx-auto my-8 max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-sm sm:p-8">
      <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/10 text-[var(--danger)]">
        <AlertTriangle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-lg font-bold text-[var(--fg)]">
        Não foi possível carregar esta tela agora
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
        Ocorreu uma instabilidade temporária ao abrir seus dados. Suas
        informações continuam salvas com segurança.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2.5">
        <Button type="button" onClick={reset}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Tentar novamente
        </Button>
        <Link
          href="/inicio"
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 text-sm font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          Voltar ao Início
        </Link>
      </div>
    </div>
  );
}
