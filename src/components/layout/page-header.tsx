import type { ReactNode } from "react";

/**
 * Cabeçalho padrão das telas.
 * - No celular o título já aparece na barra do topo, então fica oculto (mantido apenas
 *   para leitores de tela) e sobram só os botões de ação.
 * - No computador não existe barra superior, então o título continua visível.
 */
export function PageHeader({
  title,
  actions,
}: {
  title: string;
  actions?: ReactNode;
}) {
  return (
    <div
      className={`items-center justify-end gap-2 lg:justify-between ${
        actions ? "flex" : "hidden lg:flex"
      }`}
    >
      <h1 className="sr-only text-2xl font-bold tracking-tight text-[var(--fg)] lg:not-sr-only">
        {title}
      </h1>
      {actions && (
        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          {actions}
        </div>
      )}
    </div>
  );
}
