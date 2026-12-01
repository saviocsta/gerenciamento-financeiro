"use client";

import { Download, LogOut, ShieldAlert, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  signOutAllDevicesAction,
  signOutLocalAction,
} from "@/app/actions/auth";
import { DevicePreferencesCard } from "@/components/account/device-preferences";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  cancelAllScheduledReminders,
  clearAndroidWidget,
} from "@/lib/native/android-bridge";
import { clearAllClientCache } from "@/lib/security/client-cache";

export function SecurityActions() {
  const router = useRouter();
  const [isSigningOutAll, startSignOutAll] = useTransition();
  const [isSigningOutLocal, startSignOutLocal] = useTransition();

  const [showDeleteForm, setShowDeleteForm] = useState(false);
  const [confirmationText, setConfirmationText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDeleteAccount(event: React.FormEvent) {
    event.preventDefault();
    setDeleteError(null);
    setIsDeleting(true);

    try {
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationText }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!response.ok) {
        setDeleteError(
          payload.error ?? "Não foi possível excluir sua conta.",
        );
        setIsDeleting(false);
        return;
      }

      clearAllClientCache();
      void clearAndroidWidget();
      void cancelAllScheduledReminders();
      router.push("/entrar?aviso=conta_excluida");
      router.refresh();
    } catch {
      setDeleteError("Falha de comunicação com o servidor. Tente novamente.");
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <DevicePreferencesCard />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h3 className="text-sm font-bold text-[var(--fg)]">
            Sessões e dispositivos
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--fg-muted)]">
            Encerre apenas este dispositivo ou desconecte imediatamente todos os
            aparelhos onde sua conta está aberta.
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <Button
              type="button"
              variant="outline"
              fullWidth
              loading={isSigningOutLocal}
              onClick={() =>
                startSignOutLocal(async () => {
                  clearAllClientCache();
                  await clearAndroidWidget();
                  await cancelAllScheduledReminders();
                  await signOutLocalAction();
                })
              }
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sair deste dispositivo
            </Button>
            <Button
              type="button"
              variant="secondary"
              fullWidth
              loading={isSigningOutAll}
              onClick={() =>
                startSignOutAll(async () => {
                  clearAllClientCache();
                  await clearAndroidWidget();
                  await cancelAllScheduledReminders();
                  await signOutAllDevicesAction();
                })
              }
            >
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              Sair de todos os dispositivos
            </Button>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h3 className="text-sm font-bold text-[var(--fg)]">
            Portabilidade dos seus dados (LGPD)
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--fg-muted)]">
            Baixe uma cópia completa dos seus dados armazenados no Meu Bolso em
            formato JSON estruturado.
          </p>
          <div className="mt-4">
            <a
              href="/api/account/export"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Exportar dados em JSON
            </a>
            <div className="mt-3 flex flex-wrap gap-3 text-xs">
              <Link
                href="/privacidade"
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                Política de Privacidade
              </Link>
              <Link
                href="/termos"
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                Termos de Uso
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-red-300 bg-red-50/50 p-5 dark:border-red-900/60 dark:bg-red-950/20">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-red-900 dark:text-red-200">
              Excluir conta permanentemente
            </h3>
            <p className="text-xs leading-relaxed text-red-800/90 dark:text-red-300/90">
              Esta ação encerra todas as sessões e apaga definitivamente seu
              perfil e todos os dados vinculados. Não pode ser desfeita.
            </p>
          </div>
          {!showDeleteForm && (
            <Button
              type="button"
              variant="danger"
              onClick={() => setShowDeleteForm(true)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Excluir conta
            </Button>
          )}
        </div>

        {showDeleteForm && (
          <form onSubmit={handleDeleteAccount} className="mt-5 space-y-4 border-t border-red-300/70 pt-4 dark:border-red-900/50">
            {deleteError && <Alert variant="error">{deleteError}</Alert>}

            <Input
              name="confirmationText"
              label='Digite "EXCLUIR MINHA CONTA" para confirmar'
              value={confirmationText}
              onChange={(event) => setConfirmationText(event.target.value)}
              placeholder="EXCLUIR MINHA CONTA"
              autoComplete="off"
              required
            />

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowDeleteForm(false);
                  setConfirmationText("");
                  setDeleteError(null);
                }}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="danger"
                loading={isDeleting}
                disabled={confirmationText.trim() !== "EXCLUIR MINHA CONTA"}
              >
                Confirmar exclusão definitiva
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
