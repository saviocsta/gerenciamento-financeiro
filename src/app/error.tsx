"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function RootErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Meu Bolso] Erro inesperado:", error?.digest ?? "sem-codigo");
  }, [error]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--bg)] p-4 text-[var(--fg)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-sm sm:p-8">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/10 text-[var(--danger)]">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-lg font-bold text-[var(--fg)]">
          Algo não saiu como esperado
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
          Não conseguimos carregar o Meu Bolso neste momento. Tente novamente em
          alguns segundos.
        </p>
        <div className="mt-6 flex justify-center">
          <Button type="button" onClick={reset}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Tentar novamente
          </Button>
        </div>
      </div>
    </div>
  );
}
