"use client";

import { CheckCircle2, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";

interface NativeHandoffLinks {
  deepLink: string;
  intentLink: string;
}

/**
 * Ponte automática para o login Google do Meu Bolso 2.0 Nativo (Android).
 *
 * Quando o Supabase redireciona o fluxo OAuth implícito de volta para a Site URL
 * (`/#access_token=...&refresh_token=...`) caso o esquema customizado ainda não
 * esteja na allowlist do Supabase Auth, esta ponte captura os tokens, limpa o
 * histórico da barra de endereço e devolve a sessão imediatamente para o app
 * Android (`meubolso://auth/callback`).
 */
export function NativeOAuthHashBridge() {
  const [links, setLinks] = useState<NativeHandoffLinks | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const rawHash = window.location.hash;
    if (!rawHash || !rawHash.includes("access_token=")) return;

    const params = new URLSearchParams(rawHash.replace(/^#/, ""));
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token") ?? "";
    if (!accessToken) return;

    // Remove imediatamente os tokens da barra de endereço / histórico do navegador
    try {
      window.history.replaceState(null, "", window.location.pathname);
    } catch {
      // ignora se o navegador restringir replaceState
    }

    const qs = new URLSearchParams({
      access_token: accessToken,
      refresh_token: refreshToken,
    }).toString();

    const deepLink = `meubolso://auth/callback?${qs}`;
    const intentLink = `intent://auth/callback?${qs}#Intent;scheme=meubolso;package=com.saviocsta.meubolso;end`;

    // Exibe a tela de retorno e tenta abrir o app nativo automaticamente
    const showTimer = window.setTimeout(() => {
      setLinks({ deepLink, intentLink });
    }, 0);

    const openTimer = window.setTimeout(() => {
      window.location.href = deepLink;
    }, 100);

    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(openTimer);
    };
  }, []);

  if (!links) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1120] p-6 text-[#F8FAFC]">
      <div className="w-full max-w-sm rounded-[28px] border border-slate-700/60 bg-[#111827] p-7 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-500/15 text-teal-400">
          <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-lg font-bold text-slate-50">
          Login Google concluído!
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Voltando para o aplicativo <strong className="text-slate-200">Meu Bolso</strong> para sincronizar sua conta.
        </p>

        <a
          href={links.intentLink}
          className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#3FB6A0] px-5 py-3 text-sm font-bold text-[#042F2E] shadow-md transition-opacity hover:opacity-95"
        >
          <Smartphone className="h-4 w-4" aria-hidden="true" />
          Abrir o Meu Bolso agora
        </a>

        <a
          href={links.deepLink}
          className="mt-3 inline-block text-xs font-medium text-teal-400 underline underline-offset-4"
        >
          Tentar link direto (meubolso://)
        </a>
      </div>
    </div>
  );
}
