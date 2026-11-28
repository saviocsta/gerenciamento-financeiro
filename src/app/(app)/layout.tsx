import { Home, LogOut, UserCircle2 } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { signOutLocalAction } from "@/app/actions/auth";
import { Logo } from "@/components/brand/logo";
import { ThemeApplier } from "@/components/theme/theme-applier";
import { getSupabasePublicConfig } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!getSupabasePublicConfig()) {
    redirect("/entrar");
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/entrar");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, theme, accent_color")
    .eq("id", user.id)
    .maybeSingle();

  const displayName =
    profile?.full_name?.trim() ||
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : "") ||
    user.email ||
    "Minha conta";

  const theme = profile?.theme ?? "system";
  const accentColor = profile?.accent_color ?? "#0F766E";

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg)] text-[var(--fg)]">
      <ThemeApplier theme={theme} accentColor={accentColor} />

      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Logo href="/inicio" size="sm" />
            <nav aria-label="Navegação da conta" className="hidden items-center gap-1 sm:flex">
              <Link
                href="/inicio"
                className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <Home className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                Início
              </Link>
              <Link
                href="/conta"
                className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <UserCircle2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                Perfil e segurança
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden max-w-[180px] truncate text-xs font-medium text-[var(--fg-muted)] md:inline">
              {displayName}
            </span>
            <form action={signOutLocalAction}>
              <button
                type="submit"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sair
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-6 sm:px-6 sm:pb-12 sm:pt-8">
        {children}
      </main>

      <nav
        aria-label="Navegação mobile"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md sm:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-2">
          <Link
            href="/inicio"
            className="flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-semibold text-[var(--fg)]"
          >
            <Home className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            Início
          </Link>
          <Link
            href="/conta"
            className="flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-semibold text-[var(--fg)]"
          >
            <UserCircle2 className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            Conta
          </Link>
        </div>
      </nav>
    </div>
  );
}
