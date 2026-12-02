import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { KeyboardProvider } from "@/components/keyboard/keyboard-provider";
import {
  AppShellNavigation,
  MobileBottomNav,
} from "@/components/layout/app-navigation";
import { KeyboardViewportGuard } from "@/components/layout/keyboard-viewport-guard";
import { OfflineBanner } from "@/components/layout/offline-banner";
import { MotionProvider } from "@/components/motion/motion-provider";
import { PageTransition } from "@/components/motion/page-transition";
import { PrivacyProvider } from "@/components/privacy/privacy-provider";
import { ThemeApplier } from "@/components/theme/theme-applier";
import { AppUpdateManager } from "@/components/updates/app-update-manager";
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

  const { profile, email, activePlans, activePlan } = context;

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
    <MotionProvider reducedMotionPreference={reducedMotion}>
      <PrivacyProvider>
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

          <KeyboardViewportGuard />
          <OfflineBanner />
          <AppShellNavigation
            userName={profile?.full_name ?? ""}
            userEmail={email}
            activePlans={activePlans}
            activePlan={activePlan}
          />

          <main className="w-full flex-1 lg:pl-64">
            <div className="mx-auto w-full max-w-6xl px-[14px] pb-40 pt-3.5 sm:px-6 sm:pb-24 sm:pt-6">
              <PageTransition reducedMotionPreference={reducedMotion}>
                {children}
              </PageTransition>
            </div>
          </main>

          <AppUpdateManager />
          <MobileBottomNav />
        </div>
      </PrivacyProvider>
    </MotionProvider>
  );
}
