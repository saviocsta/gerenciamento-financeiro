"use client";

import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Download, ExternalLink, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import { MotionSheet } from "@/components/motion/primitives";
import { Button } from "@/components/ui/button";
import { DURATION, EASE_EXIT, SPRING_SOFT } from "@/lib/motion";
import {
  CURRENT_APP_VERSION,
  DISMISSED_ANDROID_BUILD_STORAGE_KEY,
  getLatestRelease,
  hasNewerAndroidVersion,
  LAST_SEEN_VERSION_STORAGE_KEY,
  OPEN_WHATS_NEW_EVENT,
  shouldShowWhatsNew,
  type AndroidRemoteRelease,
  type AppVersionApiResponse,
} from "@/lib/app-updates";
import { formatIsoDateBr } from "@/lib/finance/dates";

/**
 * Abre o link de download no navegador completo do sistema (fora do Chrome Custom Tab),
 * evitando que o Chrome Custom Tab trave o download de .apk em 100% durante a verificação.
 * Como `github.com` está fora de `allowNavigation` no Capacitor, o WebView delega via Intent.ACTION_VIEW.
 */
function openExternalDownload(url: string) {
  if (typeof window === "undefined") return;
  try {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export function AppUpdateManager() {
  const latestRelease = getLatestRelease();
  const reducedMotion = useAppReducedMotion();

  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [androidUpdate, setAndroidUpdate] = useState<{
    installedVersion: string;
    installedBuild: number;
    remote: AndroidRemoteRelease;
  } | null>(null);

  const dismissWhatsNew = useCallback(() => {
    try {
      window.localStorage.setItem(
        LAST_SEEN_VERSION_STORAGE_KEY,
        CURRENT_APP_VERSION,
      );
    } catch {
      // ignora erro de storage bloqueado
    }
    setShowWhatsNew(false);
  }, []);

  const dismissAndroidBanner = useCallback((versionCode: number) => {
    try {
      window.localStorage.setItem(
        DISMISSED_ANDROID_BUILD_STORAGE_KEY,
        String(versionCode),
      );
    } catch {
      // ignora erro de storage
    }
    setAndroidUpdate(null);
  }, []);

  // 1) Verifica se há novidades ainda não vistas desta versão
  useEffect(() => {
    let timerId: number | null = null;
    try {
      const lastSeen = window.localStorage.getItem(
        LAST_SEEN_VERSION_STORAGE_KEY,
      );
      if (shouldShowWhatsNew(lastSeen, CURRENT_APP_VERSION)) {
        timerId = window.setTimeout(() => {
          setShowWhatsNew(true);
        }, 250);
      }
    } catch {
      // ignora erro de storage
    }

    const handleOpenManual = () => setShowWhatsNew(true);
    window.addEventListener(OPEN_WHATS_NEW_EVENT, handleOpenManual);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      window.removeEventListener(OPEN_WHATS_NEW_EVENT, handleOpenManual);
    };
  }, []);

  // Fecha o modal de novidades com Esc
  useEffect(() => {
    if (!showWhatsNew) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        dismissWhatsNew();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showWhatsNew, dismissWhatsNew]);

  // 2) No app Android (Capacitor), verifica automaticamente se existe um APK mais novo
  useEffect(() => {
    let cancelled = false;

    async function checkNativeAndroidUpdate() {
      if (typeof window === "undefined" || !Capacitor.isNativePlatform()) {
        return;
      }
      if (Capacitor.getPlatform() !== "android") return;

      try {
        const info = await App.getInfo();
        const installedBuild = Number(info.build);
        if (!Number.isFinite(installedBuild) || installedBuild <= 0) return;

        const res = await fetch("/api/app-version");
        if (!res.ok) return;
        const data = (await res.json()) as AppVersionApiResponse;

        if (cancelled || !data.android) return;
        if (!hasNewerAndroidVersion(installedBuild, data.android.versionCode)) {
          return;
        }

        try {
          const dismissedBuild = Number(
            window.localStorage.getItem(DISMISSED_ANDROID_BUILD_STORAGE_KEY) ??
              "0",
          );
          if (dismissedBuild === data.android.versionCode) {
            return;
          }
        } catch {
          // segue mostrando
        }

        setAndroidUpdate({
          installedVersion: info.version,
          installedBuild,
          remote: data.android,
        });
      } catch {
        // falha silenciosa quando offline
      }
    }

    void checkNativeAndroidUpdate();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      {/* NOTIFICAÇÃO AUTOMÁTICA DE NOVA VERSÃO DO APK ANDROID */}
      <AnimatePresence>
      {androidUpdate && (
        <motion.div
          key="android-update-banner"
          role="status"
          aria-live="polite"
          initial={reducedMotion ? false : { opacity: 0, y: -14, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={
            reducedMotion
              ? { opacity: 0, transition: { duration: 0.01 } }
              : {
                  opacity: 0,
                  y: -12,
                  scale: 0.97,
                  transition: { duration: DURATION.exit, ease: EASE_EXIT },
                }
          }
          transition={SPRING_SOFT}
          className="fixed inset-x-3 top-3 z-50 mx-auto max-w-xl rounded-2xl border border-[var(--accent)]/50 bg-[var(--surface)]/95 p-4 shadow-xl backdrop-blur-md lg:left-64 lg:right-4"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent)]">
              <Download className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
                    Nova atualização disponível
                  </p>
                  <h2 className="mt-0.5 text-sm font-bold text-[var(--fg)]">
                    Meu Bolso v{androidUpdate.remote.versionName} pronta para
                    instalar
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    dismissAndroidBanner(androidUpdate.remote.versionCode)
                  }
                  aria-label="Dispensar aviso de atualização"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <p className="mt-1 text-xs text-[var(--fg-muted)]">
                Você está na v{androidUpdate.installedVersion} (build{" "}
                {androidUpdate.installedBuild}). Baixe para instalar por cima
                sem perder seus dados.
              </p>

              {androidUpdate.remote.notes.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-[var(--fg)]">
                  {androidUpdate.remote.notes.slice(0, 3).map((note, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]"
                        aria-hidden="true"
                      />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  onClick={() =>
                    openExternalDownload(androidUpdate.remote.downloadUrl)
                  }
                  className="min-h-9 px-3.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Baixar no navegador
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    openExternalDownload(androidUpdate.remote.releaseUrl)
                  }
                  className="min-h-9 px-3 text-xs"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Página da Release
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    dismissAndroidBanner(androidUpdate.remote.versionCode)
                  }
                  className="min-h-9 px-3 text-xs"
                >
                  Depois
                </Button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* MODAL AUTOMÁTICO "O QUE MUDOU NA ATUALIZAÇÃO" */}
      <MotionSheet
        open={showWhatsNew}
        onClose={dismissWhatsNew}
        ariaLabelledBy="whats-new-title"
        maxWidthClass="max-w-lg"
      >
        <div className="shrink-0 flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 pb-3.5 pt-4 sm:px-6 sm:pt-5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent)]">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[var(--accent)]/15 px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent)]">
                      Atualização v{latestRelease.version}
                    </span>
                    <span className="text-[11px] text-[var(--fg-muted)]">
                      {formatIsoDateBr(latestRelease.date)}
                    </span>
                  </div>
                  <h2
                    id="whats-new-title"
                    className="mt-1 text-base font-bold text-[var(--fg)] sm:text-lg"
                  >
                    O que mudou no Meu Bolso
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                    {latestRelease.title}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={dismissWhatsNew}
                aria-label="Fechar novidades"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="panel-scroll-body px-5 py-4 sm:px-6">
              <ul className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs text-[var(--fg)] sm:text-sm">
                {latestRelease.highlights.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="shrink-0 flex flex-col-reverse gap-2 border-t border-[var(--border)] px-5 py-3.5 sm:flex-row sm:justify-end sm:px-6">
              <Button
                type="button"
                onClick={dismissWhatsNew}
                fullWidth
                className="sm:w-auto"
              >
                Entendi, continuar
              </Button>
            </div>
      </MotionSheet>
    </>
  );
}
