"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-xs">
      <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/10 text-[var(--danger)]">
        <AlertTriangle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-xl font-bold text-[var(--fg)]">
        Ocorreu um imprevisto ao carregar esta tela
      </h1>
      <p className="mt-2 text-sm text-[var(--fg-muted)]">
        {error.message || "Não foi possível completar a solicitação."}
      </p>
      <div className="mt-6 flex justify-center">
        <Button type="button" onClick={reset}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Tentar novamente
        </Button>
      </div>
    </div>
  );
}
