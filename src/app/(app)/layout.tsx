import {
  BarChart3,
  CalendarClock,
  FolderKanban,
  Home,
  ListChecks,
  LogOut,
  Sparkles,
  Tag,
  TrendingUp,
  UserCircle2,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { signOutLocalAction } from "@/app/actions/auth";
import { Logo } from "@/components/brand/logo";
import { KeyboardProvider } from "@/components/keyboard/keyboard-provider";
import { PageTransition } from "@/components/motion/page-transition";
import { PlanSwitcher } from "@/components/plans/plan-switcher";
import { ThemeApplier } from "@/components/theme/theme-applier";
import type { CustomShortcutMap } from "@/lib/keyboard/shortcuts";
import { getSupabasePublicConfig } from "@/lib/supabase/env";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";

export const dynamic = "force-dynamic";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!getSupabasePublicConfig()) {
    redirect("/entrar");
  }

  const context = await getUserPlansContext();
  if (!context) {
    redirect("/entrar");
  }

  const { profile, activePlans, activePlan } = context;

  const theme = profile?.theme ?? "system";
  const accentColor = profile?.accent_color ?? "#0F766E";
  const reducedMotion = profile?.reduced_motion ?? false;
  const shortcutsEnabled = profile?.keyboard_shortcuts_enabled ?? true;
  const shortcutOverrides =
    profile?.keyboard_shortcuts &&
    typeof profile.keyboard_shortcuts === "object" &&
    !Array.isArray(profile.keyboard_shortcuts)
      ? (profile.keyboard_shortcuts as CustomShortcutMap)
      : {};
  const onboardingCompleted = profile?.onboarding_completed ?? false;

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg)] text-[var(--fg)]">
      <ThemeApplier
        theme={theme}
        accentColor={accentColor}
        reducedMotion={reducedMotion}
      />
      <KeyboardProvider
        enabled={shortcutsEnabled}
        overrides={shortcutOverrides}
        activePlans={activePlans}
        activePlanId={activePlan?.id ?? null}
        onboardingCompleted={onboardingCompleted}
      />

      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3 lg:gap-4">
            <Logo href="/inicio" size="sm" />

            <nav
              aria-label="Navegação da conta"
              className="hidden items-center gap-0.5 lg:flex"
            >
              <Link
                href="/inicio"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <Home className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                Início
              </Link>
              <Link
                href="/lancamentos"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <ListChecks
                  className="h-4 w-4 text-[var(--accent)]"
                  aria-hidden="true"
                />
                Lançamentos
              </Link>
              <Link
                href="/planejar"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <TrendingUp
                  className="h-4 w-4 text-[var(--accent)]"
                  aria-hidden="true"
                />
                Planejar
              </Link>
              <Link
                href="/relatorios"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <BarChart3
                  className="h-4 w-4 text-[var(--accent)]"
                  aria-hidden="true"
                />
                Relatórios
              </Link>
              <Link
                href="/ia"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <Sparkles
                  className="h-4 w-4 text-[var(--accent)]"
                  aria-hidden="true"
                />
                IA
              </Link>
              <Link
                href="/pagamentos"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <CalendarClock
                  className="h-4 w-4 text-[var(--accent)]"
                  aria-hidden="true"
                />
                Pagamentos
              </Link>
              <Link
                href="/categorias"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <Tag
                  className="h-4 w-4 text-[var(--accent)]"
                  aria-hidden="true"
                />
                Categorias
              </Link>
              <Link
                href="/planejamentos"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <FolderKanban
                  className="h-4 w-4 text-[var(--accent)]"
                  aria-hidden="true"
                />
                Planejamentos
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <PlanSwitcher activePlans={activePlans} activePlan={activePlan} />

            <Link
              href="/conta"
              aria-label="Perfil e segurança da conta"
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
            >
              <UserCircle2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span className="ml-1.5 hidden xl:inline">Conta</span>
            </Link>

            <form action={signOutLocalAction}>
              <button
                type="submit"
                aria-label="Sair da conta"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">Sair</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-6 sm:px-6 sm:pb-12 sm:pt-8">
        <PageTransition reducedMotionPreference={reducedMotion}>
          {children}
        </PageTransition>
      </main>

      <nav
        aria-label="Navegação mobile"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          <Link
            href="/inicio"
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[var(--fg)]"
          >
            <Home className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            Início
          </Link>
          <Link
            href="/lancamentos"
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[var(--fg)]"
          >
            <ListChecks className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            Lançar
          </Link>
          <Link
            href="/planejar"
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[var(--fg)]"
          >
            <TrendingUp className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            Planejar
          </Link>
          <Link
            href="/relatorios"
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[var(--fg)]"
          >
            <BarChart3 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            Relat.
          </Link>
          <Link
            href="/ia"
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[var(--fg)]"
          >
            <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            IA
          </Link>
        </div>
      </nav>
    </div>
  );
}
