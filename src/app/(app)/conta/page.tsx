import type { Metadata } from "next";
import { AiCategorizationCard } from "@/components/account/ai-categorization-card";
import { AppUpdatesCard } from "@/components/account/app-updates-card";
import { HolidaysSettingsCard } from "@/components/account/holidays-settings-card";
import { KeyboardShortcutsEditor } from "@/components/account/keyboard-shortcuts-editor";
import { ProfileForm } from "@/components/account/profile-form";
import { SecurityActions } from "@/components/account/security-actions";
import { PageHeader } from "@/components/layout/page-header";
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
    <div className="space-y-6">
      <PageHeader title="Minha Conta" />

      <section
        style={{ ["--i" as string]: 0 }}
        className="anim-rise rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-6"
      >
        <h2 className="mb-5 text-[16px] font-medium text-[var(--fg)]">
          Dados do perfil e aparência
        </h2>
        <ProfileForm profile={profile} email={email} />
      </section>

      {activePlan && financialData && (
        <>
          <section
            id="feriados"
            style={{ ["--i" as string]: 1 }}
            className="anim-rise rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-6"
          >
            <h2 className="mb-3 text-[16px] font-medium text-[var(--fg)]">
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
            style={{ ["--i" as string]: 2 }}
            className="anim-rise rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-6"
          >
            <h2 className="mb-3 text-[16px] font-medium text-[var(--fg)]">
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

      <section
        style={{ ["--i" as string]: 3 }}
        className="anim-rise rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-6"
      >
        <h2 className="mb-2 text-[16px] font-medium text-[var(--fg)]">
          Personalizar atalhos de teclado e tutorial
        </h2>
        <p className="mb-5 text-[12px] font-normal text-[var(--fg-muted)]">
          Defina teclas de sua preferência para navegar mais rápido. Pressione{" "}
          <kbd className="rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--fg)]">
            ?
          </kbd>{" "}
          ou{" "}
          <kbd className="rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--fg)]">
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

      <section className="rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-6">
        <h2 className="mb-4 text-[16px] font-medium text-[var(--fg)]">
          Atualizações e novidades do aplicativo
        </h2>
        <AppUpdatesCard />
      </section>

      <section aria-label="Segurança e dados">
        <h2 className="mb-4 text-[16px] font-medium text-[var(--fg)]">
          Segurança, sessões e LGPD
        </h2>
        <SecurityActions />
      </section>
    </div>
  );
}
