"use client";

import { RefreshCw, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function OfflinePwaManager() {
  const router = useRouter();
  const [isOffline, setIsOffline] = useState(false);
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const syncStatus = () => {
      const offline = !navigator.onLine;
      setIsOffline(offline);
    };
    syncStatus();

    const handleOffline = () => {
      setIsOffline(true);
      setJustReconnected(false);
    };

    const handleOnline = () => {
      setIsOffline(false);
      setJustReconnected(true);
      router.refresh();
      window.setTimeout(() => setJustReconnected(false), 4000);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [router]);

  if (!isOffline && !justReconnected) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-16 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-lg lg:bottom-5 ${
        isOffline
          ? "bg-amber-600 text-white"
          : "bg-emerald-700 text-white"
      }`}
    >
      {isOffline ? (
        <>
          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
          Sem conexão com a internet. Assim que reconectar, os dados serão sincronizados.
        </>
      ) : (
        <>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Conexão restabelecida — painel sincronizado.
        </>
      )}
    </div>
  );
}
