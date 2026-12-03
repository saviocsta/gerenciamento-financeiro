"use client";

import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  ANDROID_APK_DOWNLOAD_URL,
  ANDROID_RELEASE_PAGE_URL,
  APP_CHANGELOG,
  CURRENT_APP_VERSION,
  hasNewerAndroidVersion,
  OPEN_WHATS_NEW_EVENT,
  type AndroidRemoteRelease,
  type AppVersionApiResponse,
} from "@/lib/app-updates";
import { formatIsoDateBr } from "@/lib/finance/dates";

type CheckState =
  | { status: "idle" }
  | { status: "checking" }
  | {
      status: "update_available";
      remote: AndroidRemoteRelease;
    }
  | {
      status: "up_to_date";
      message: string;
      remote: AndroidRemoteRelease | null;
    }
  | {
      status: "error";
      message: string;
    };

function openApkDownload(url: string) {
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

export function AppUpdatesCard() {
  const [nativeInfo, setNativeInfo] = useState<{
    isAndroidApp: boolean;
    version: string;
    build: number;
  } | null>(null);
  const [checkState, setCheckState] = useState<CheckState>({ status: "idle" });

  useEffect(() => {
    let active = true;
    async function loadNativeInfo() {
      if (typeof window === "undefined") return;
      if (
        !Capacitor.isNativePlatform() ||
        Capacitor.getPlatform() !== "android"
      ) {
        setNativeInfo({ isAndroidApp: false, version: "", build: 0 });
        return;
      }
      try {
        const info = await App.getInfo();
        if (!active) return;
        setNativeInfo({
          isAndroidApp: true,
          version: info.version,
          build: Number(info.build) || 0,
        });
      } catch {
        if (!active) return;
        setNativeInfo({ isAndroidApp: true, version: "Desconhecida", build: 0 });
      }
    }
    void loadNativeInfo();
    return () => {
      active = false;
    };
  }, []);

  async function handleCheckForUpdates() {
    setCheckState({ status: "checking" });
    try {
      // Atualiza também o Service Worker se estiver no navegador/PWA
      if (
        typeof navigator !== "undefined" &&
        "serviceWorker" in navigator &&
        !nativeInfo?.isAndroidApp
      ) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          await reg?.update();
        } catch {
          // ignora erro de SW
        }
      }

      const res = await fetch("/api/app-version?fresh=1", {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error("Não foi possível consultar o servidor de atualizações.");
      }

      const data = (await res.json()) as AppVersionApiResponse;

      if (nativeInfo?.isAndroidApp) {
        if (
          data.android &&
          hasNewerAndroidVersion(nativeInfo.build, data.android.versionCode)
        ) {
          setCheckState({
            status: "update_available",
            remote: data.android,
          });
          return;
        }

        if (data.android) {
          setCheckState({
            status: "up_to_date",
            message: `Seu aplicativo Android já está na versão mais recente (v${nativeInfo.version}, build ${nativeInfo.build}).`,
            remote: data.android,
          });
          return;
        }

        setCheckState({
          status: "up_to_date",
          message:
            "Você já está conectado à versão mais recente do Meu Bolso. Se quiser reinstalar o APK, use o botão abaixo.",
          remote: null,
        });
        return;
      }

      // Navegador Web / PWA
      const androidSummary = data.android
        ? ` Última versão do APK Android: v${data.android.versionName} (build ${data.android.versionCode}).`
        : "";
      setCheckState({
        status: "up_to_date",
        message: `Versão web atualizada (v${data.webVersion}).${androidSummary}`,
        remote: data.android,
      });
    } catch (error) {
      setCheckState({
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : "Erro ao procurar atualizações. Verifique sua conexão.",
      });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--active-surface)] px-3 py-1 text-[12px] font-medium text-[var(--accent)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Versão Web v{CURRENT_APP_VERSION}
            </span>
            {nativeInfo?.isAndroidApp && (
              <span className="inline-flex items-center gap-1.5 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg)] px-3 py-1 text-[12px] font-medium text-[var(--fg)]">
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                App Android v{nativeInfo.version}
                {nativeInfo.build > 0 ? ` (build ${nativeInfo.build})` : ""}
              </span>
            )}
          </div>
          <p className="text-[12px] font-normal text-[var(--fg-muted)]">
            Verifique se há uma nova versão do aplicativo Android para baixar e
            instalar por cima sem perder seus dados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={() => void handleCheckForUpdates()}
            loading={checkState.status === "checking"}
            className="min-h-10 rounded-full bg-[var(--fab-bg)] px-4 text-xs font-medium text-[var(--fab-fg)] hover:opacity-95"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Procurar por atualizações
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              window.dispatchEvent(new CustomEvent(OPEN_WHATS_NEW_EVENT))
            }
            className="min-h-10 rounded-full border-[0.5px] border-[var(--border)] px-4 text-xs font-medium"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            O que mudou
          </Button>
        </div>
      </div>

      {checkState.status === "update_available" && (
        <div className="rounded-[20px] border-[0.5px] border-[var(--accent)]/50 bg-[var(--active-surface)] p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <p className="text-[12px] font-medium uppercase tracking-wider text-[var(--accent)]">
                Nova versão do app disponível
              </p>
              <p className="text-[14px] font-medium text-[var(--fg)]">
                Meu Bolso Android v{checkState.remote.versionName} (build{" "}
                {checkState.remote.versionCode})
              </p>
              {checkState.remote.notes.length > 0 && (
                <ul className="space-y-1 pt-1 text-[12px] font-normal text-[var(--fg)]">
                  {checkState.remote.notes.map((note, idx) => (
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
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={() => openApkDownload(checkState.remote.downloadUrl)}
                className="shrink-0 rounded-full bg-[var(--fab-bg)] px-4 text-xs font-medium text-[var(--fab-fg)] hover:opacity-95"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Baixar no navegador
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => openApkDownload(checkState.remote.releaseUrl)}
                className="shrink-0 rounded-full border-[0.5px] border-[var(--border)] px-3.5 text-xs font-medium"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                GitHub
              </Button>
            </div>
          </div>
        </div>
      )}

      {checkState.status === "up_to_date" && (
        <div className="space-y-2.5">
          <Alert variant="success">{checkState.message}</Alert>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                openApkDownload(
                  checkState.remote?.downloadUrl ?? ANDROID_APK_DOWNLOAD_URL,
                )
              }
              className="min-h-9 rounded-full border-[0.5px] border-[var(--border)] px-4 text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {nativeInfo?.isAndroidApp
                ? "Baixar APK novamente"
                : "Baixar app Android (APK)"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                openApkDownload(
                  checkState.remote?.releaseUrl ?? ANDROID_RELEASE_PAGE_URL,
                )
              }
              className="min-h-9 rounded-full border-[0.5px] border-[var(--border)] px-4 text-xs font-medium"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Abrir página da Release
            </Button>
          </div>
        </div>
      )}

      {checkState.status === "error" && (
        <Alert variant="error">{checkState.message}</Alert>
      )}

      {/* HISTÓRICO RECENTE DE NOVIDADES */}
      <div className="border-t-[0.5px] border-[var(--border)] pt-4">
        <p className="text-[12px] font-medium uppercase tracking-wider text-[var(--fg-muted)]">
          Histórico de atualizações
        </p>
        <div className="mt-3 space-y-3">
          {APP_CHANGELOG.map((release) => (
            <div
              key={release.version}
              className="rounded-[20px] border-[0.5px] border-[var(--border)] bg-[var(--bg)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[14px] font-medium text-[var(--fg)]">
                  v{release.version} — {release.title}
                </span>
                <span className="text-[12px] font-normal text-[var(--fg-muted)] tabular-nums">
                  {formatIsoDateBr(release.date)}
                </span>
              </div>
              <ul className="mt-2 space-y-1 text-[12px] font-normal text-[var(--fg-muted)]">
                {release.highlights.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
