import { LogOut } from "lucide-react";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { signOutLocalAction } from "@/app/actions/auth";
import { Logo } from "@/components/brand/logo";
import { KeyboardProvider } from "@/components/keyboard/keyboard-provider";
import {
  AccountNavButton,
  AppHeaderNavBar,
  MobileBottomNav,
} from "@/components/layout/app-navigation";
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
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-3 sm:px-6">
          <Logo href="/inicio" size="sm" />

          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <PlanSwitcher activePlans={activePlans} activePlan={activePlan} />

            <AccountNavButton />

            <form action={signOutLocalAction} className="shrink-0">
              <button
                type="submit"
                aria-label="Sair da conta"
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            </form>
          </div>
        </div>

        <AppHeaderNavBar />
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-6 sm:px-6 sm:pb-12 sm:pt-8">
        <PageTransition reducedMotionPreference={reducedMotion}>
          {children}
        </PageTransition>
      </main>

      <MobileBottomNav />
    </div>
  );
}
