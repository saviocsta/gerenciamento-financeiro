export default function RootLoadingSplash() {
  return (
    <div
      aria-busy="true"
      aria-label="Abrindo Meu Bolso"
      className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg)] px-6 text-center"
    >
      <div className="relative flex h-16 w-16 items-center justify-center">
        <span
          aria-hidden="true"
          className="anim-float absolute -inset-2 rounded-3xl border-2 border-[var(--accent)]/35"
        />
        <span className="anim-pop relative inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0f766e] to-[#14b8a6] text-2xl font-extrabold tracking-tight text-white shadow-lg">
          MB
        </span>
      </div>
      <p className="anim-fade mt-4 text-sm font-bold text-[var(--fg)]">
        Meu Bolso
      </p>
      <div className="mt-3 h-1.5 w-28 overflow-hidden rounded-full bg-[var(--surface-muted)]">
        <div className="skeleton-shimmer h-full w-full rounded-full" />
      </div>
    </div>
  );
}
