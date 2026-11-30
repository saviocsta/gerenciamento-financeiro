import type { Metadata } from "next";
import { AiCategorizationCard } from "@/components/account/ai-categorization-card";
import { AppUpdatesCard } from "@/components/account/app-updates-card";
import { HolidaysSettingsCard } from "@/components/account/holidays-settings-card";
import { KeyboardShortcutsEditor } from "@/components/account/keyboard-shortcuts-editor";
import { ProfileForm } from "@/components/account/profile-form";
import { SecurityActions } from "@/components/account/security-actions";
import { todayIsoInSaoPaulo } from "@/lib/finance/dates";
import type { CustomShortcutMap } from "@/lib/keyboard/shortcuts";
import { getPlanFinancialData } from "@/lib/supabase/etapa3-queries";
import { getUserPlansContext } from "@/lib/supabase/plans-queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Configurações e conta",
};

export default async function ContaPage() {
  const context = await getUserPlansContext();
  const supabase = await createSupabaseServerClient();
  const profile = context?.profile ?? null;
  const email = context?.email ?? "";
  const activePlan = context?.activePlan ?? null;
  const todayIso = todayIsoInSaoPaulo();

  const [financialData, learnedRulesRes] = activePlan && context
    ? await Promise.all([
        getPlanFinancialData(context.userId, activePlan.id),
        supabase
          .from("ai_categorization_rules")
          .select("*")
          .eq("plan_id", activePlan.id)
          .order("hits", { ascending: false }),
      ])
    : [null, { data: null }];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
          Configurações
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--fg)]">
          Perfil, preferências e segurança
        </h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Atualize seus dados, aparência, feriados, regras da IA e atualizações
          do aplicativo.
        </p>
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
        <h2 className="mb-5 text-base font-bold text-[var(--fg)]">
          Dados do perfil e aparência
        </h2>
        <ProfileForm profile={profile} email={email} />
      </section>

      {activePlan && financialData && (
        <>
          <section
            id="feriados"
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs"
          >
            <h2 className="mb-3 text-base font-bold text-[var(--fg)]">
              Feriados nacionais e locais
            </h2>
            <HolidaysSettingsCard
              planId={activePlan.id}
              todayIso={todayIso}
              holidays={financialData.holidays}
            />
          </section>

          <section
            id="categorizacao"
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs"
          >
            <h2 className="mb-3 text-base font-bold text-[var(--fg)]">
              Categorização inteligente (IA)
            </h2>
            <AiCategorizationCard
              planId={activePlan.id}
              planName={activePlan.name}
              categories={financialData.categories}
              learnedRules={learnedRulesRes.data ?? []}
            />
          </section>
        </>
      )}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
        <h2 className="mb-2 text-base font-bold text-[var(--fg)]">
          Personalizar atalhos de teclado e tutorial
        </h2>
        <p className="mb-5 text-xs text-[var(--fg-muted)]">
          Defina teclas de sua preferência para navegar mais rápido. Pressione{" "}
          <kbd className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[11px]">
            ?
          </kbd>{" "}
          ou{" "}
          <kbd className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[11px]">
            Ctrl/⌘+K
          </kbd>{" "}
          em qualquer tela.
        </p>
        <KeyboardShortcutsEditor
          initialOverrides={
            profile?.keyboard_shortcuts &&
            typeof profile.keyboard_shortcuts === "object" &&
            !Array.isArray(profile.keyboard_shortcuts)
              ? (profile.keyboard_shortcuts as CustomShortcutMap)
              : {}
          }
        />
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
        <h2 className="mb-4 text-base font-bold text-[var(--fg)]">
          Atualizações e novidades do aplicativo
        </h2>
        <AppUpdatesCard />
      </section>

      <section aria-label="Segurança e dados">
        <h2 className="mb-4 text-base font-bold text-[var(--fg)]">
          Segurança, sessões e LGPD
        </h2>
        <SecurityActions />
      </section>
    </div>
  );
}
