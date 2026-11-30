import type { Metadata } from "next";
import { AppUpdatesCard } from "@/components/account/app-updates-card";
import { KeyboardShortcutsEditor } from "@/components/account/keyboard-shortcuts-editor";
import { ProfileForm } from "@/components/account/profile-form";
import { SecurityActions } from "@/components/account/security-actions";
import type { CustomShortcutMap } from "@/lib/keyboard/shortcuts";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Perfil e segurança",
};

export default async function ContaPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = user
    ? await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle()
    : { data: null };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
          Minha conta
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--fg)]">
          Perfil, privacidade e segurança
        </h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Atualize seus dados pessoais, escolha a aparência do Meu Bolso e
          gerencie suas sessões e exportação de dados.
        </p>
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
        <h2 className="mb-5 text-base font-bold text-[var(--fg)]">
          Dados do perfil e aparência
        </h2>
        <ProfileForm profile={profile ?? null} email={user?.email ?? ""} />
      </section>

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
