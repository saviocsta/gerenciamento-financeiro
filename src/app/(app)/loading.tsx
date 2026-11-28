export default function AppLoadingSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Carregando conteúdo"
      className="space-y-6 animate-pulse"
    >
      <div className="space-y-2">
        <div className="h-3 w-28 rounded bg-[var(--surface-muted)]" />
        <div className="h-7 w-64 rounded-lg bg-[var(--surface-muted)]" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            className="h-24 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
          >
            <div className="h-3 w-20 rounded bg-[var(--surface-muted)]" />
            <div className="mt-3 h-6 w-32 rounded bg-[var(--surface-muted)]" />
          </div>
        ))}
      </div>

      <div className="h-64 rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
    </div>
  );
}
