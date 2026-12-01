"use client";

import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  Columns2,
  Copy,
  FolderPlus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useState, useTransition } from "react";
import {
  deletePlanAction,
  duplicatePlanAction,
  setActivePlanAction,
  toggleArchivePlanAction,
} from "@/app/actions/plans";
import { PageHeader } from "@/components/layout/page-header";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatIsoDateBr } from "@/lib/finance/dates";
import type { PlanRow } from "@/lib/supabase/types";
import { PlanFormModal } from "./plan-form-modal";
import { PlanBadge } from "./plan-icon";

interface PlansManagerProps {
  activePlans: PlanRow[];
  archivedPlans: PlanRow[];
  activePlanId: string | null;
  todayIso: string;
  openCreateInitially?: boolean;
}

export function PlansManager({
  activePlans,
  archivedPlans,
  activePlanId,
  todayIso,
  openCreateInitially = false,
}: PlansManagerProps) {
  const { formatMoney } = usePrivacy();
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(
    openCreateInitially ? "create" : null,
  );
  const [editingPlan, setEditingPlan] = useState<PlanRow | null>(null);
  const [deletingPlan, setDeletingPlan] = useState<PlanRow | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = useState("");
  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);

  const [isMutating, startMutation] = useTransition();

  const totalPlans = activePlans.length + archivedPlans.length;
  const visiblePlans = tab === "active" ? activePlans : archivedPlans;

  const handleModalSuccess = useCallback((message: string) => {
    setModalMode(null);
    setEditingPlan(null);
    setFeedback({ variant: "success", text: message });
  }, []);

  function runAction(fn: () => Promise<{ ok: boolean; message?: string }>) {
    setFeedback(null);
    startMutation(async () => {
      const result = await fn();
      setFeedback({
        variant: result.ok ? "success" : "error",
        text:
          result.message ??
          (result.ok ? "Operação concluída." : "Erro ao processar ação."),
      });
    });
  }

  function handleConfirmDelete(event: React.FormEvent) {
    event.preventDefault();
    if (!deletingPlan) return;
    const target = deletingPlan;
    setFeedback(null);

    startMutation(async () => {
      const result = await deletePlanAction(target.id, deleteConfirmName);
      if (result.ok) {
        setDeletingPlan(null);
        setDeleteConfirmName("");
      }
      setFeedback({
        variant: result.ok ? "success" : "error",
        text: result.message ?? "Operação finalizada.",
      });
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Planejamentos"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {totalPlans >= 2 && (
              <Link
                href="/planejamentos/comparar"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
            >
              <Columns2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              Comparar dois
            </Link>
          )}
          <Button
            type="button"
            className="min-h-10 px-3.5 text-xs"
            onClick={() => {
              setEditingPlan(null);
              setModalMode("create");
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Novo planejamento
          </Button>
        </div>
        }
      />

      {feedback && (
        <Alert variant={feedback.variant}>{feedback.text}</Alert>
      )}

      {/* Abas Ativos / Arquivados */}
      <div
        role="tablist"
        aria-label="Filtrar planejamentos por status"
        className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "active"}
          onClick={() => setTab("active")}
          className={`min-h-9 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${
            tab === "active"
              ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
              : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
          }`}
        >
          Ativos ({activePlans.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "archived"}
          onClick={() => setTab("archived")}
          className={`min-h-9 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${
            tab === "archived"
              ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
              : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
          }`}
        >
          Arquivados ({archivedPlans.length})
        </button>
      </div>

      {/* Lista / Estado vazio */}
      {visiblePlans.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--accent)]">
            <FolderPlus className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-bold text-[var(--fg)]">
            {tab === "active"
              ? "Você ainda não tem planejamentos ativos"
              : "Nenhum planejamento arquivado"}
          </h2>
          <p className="mt-1 max-w-md text-sm text-[var(--fg-muted)]">
            {tab === "active"
              ? "Crie seu primeiro planejamento (por exemplo: Pessoal, Casa ou Viagem) definindo cor, ícone e saldo inicial."
              : "Quando você arquivar um planejamento antigo, ele ficará guardado aqui com segurança e poderá ser restaurado quando quiser."}
          </p>
          {tab === "active" && (
            <Button
              type="button"
              className="mt-5"
              onClick={() => {
                setEditingPlan(null);
                setModalMode("create");
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Criar primeiro planejamento
            </Button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visiblePlans.map((plan) => {
            const isCurrent = plan.id === activePlanId && !plan.is_archived;
            const balancePositive = plan.initial_balance_cents >= 0;

            return (
              <article
                key={plan.id}
                className={`flex flex-col justify-between rounded-2xl border bg-[var(--surface)] p-5 shadow-xs transition-colors ${
                  isCurrent
                    ? "border-[var(--accent)] ring-1 ring-[var(--accent)]/30"
                    : "border-[var(--border)]"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <PlanBadge
                        icon={plan.icon}
                        color={plan.color}
                        size="lg"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-base font-bold text-[var(--fg)]">
                            {plan.name}
                          </h2>
                          {isCurrent && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Ativo
                            </span>
                          )}
                          {plan.is_archived && (
                            <span className="inline-flex items-center rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fg-muted)]">
                              Arquivado
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-[var(--fg-muted)]">
                          {plan.description || "Sem descrição cadastrada"}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[var(--bg)] p-3.5">
                    <div>
                      <p className="text-[11px] font-medium text-[var(--fg-muted)]">
                        Saldo inicial
                      </p>
                      <p
                        className={`mt-0.5 text-base font-bold tabular-nums ${
                          balancePositive
                            ? "text-[var(--fg)]"
                            : "text-[var(--danger)]"
                        }`}
                      >
                        {formatMoney(plan.initial_balance_cents)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[var(--fg-muted)]">
                        Data base
                      </p>
                      <p className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--fg)]">
                        {formatIsoDateBr(plan.initial_balance_date)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-4">
                  {!plan.is_archived && !isCurrent && (
                    <Button
                      type="button"
                      variant="primary"
                      disabled={isMutating}
                      onClick={() => runAction(() => setActivePlanAction(plan.id))}
                      className="min-h-9 px-3 py-1.5 text-xs"
                    >
                      Usar agora
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    disabled={isMutating}
                    onClick={() => {
                      setEditingPlan(plan);
                      setModalMode("edit");
                    }}
                    className="min-h-9 px-3 py-1.5 text-xs"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Editar
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={isMutating}
                    onClick={() => runAction(() => duplicatePlanAction(plan.id))}
                    className="min-h-9 px-3 py-1.5 text-xs"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Duplicar
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    disabled={isMutating}
                    onClick={() =>
                      runAction(() =>
                        toggleArchivePlanAction(plan.id, !plan.is_archived),
                      )
                    }
                    className="min-h-9 px-3 py-1.5 text-xs"
                  >
                    {plan.is_archived ? (
                      <>
                        <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                        Restaurar
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        Arquivar
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    disabled={isMutating}
                    onClick={() => {
                      setDeletingPlan(plan);
                      setDeleteConfirmName("");
                    }}
                    className="ml-auto min-h-9 px-2.5 py-1.5 text-xs text-[var(--danger)] hover:text-[var(--danger)]"
                    aria-label={`Excluir planejamento ${plan.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Excluir
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Criar / Editar */}
      {modalMode && (
        <PlanFormModal
          mode={modalMode}
          plan={editingPlan}
          defaultDate={todayIso}
          onClose={() => {
            setModalMode(null);
            setEditingPlan(null);
          }}
          onSuccess={handleModalSuccess}
        />
      )}

      {/* Modal Confirmar Exclusão */}
      {deletingPlan && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-plan-title"
          className="glass-overlay anim-overlay fixed inset-0 z-[80] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setDeletingPlan(null);
              setDeleteConfirmName("");
            }
          }}
        >
          <div className="glass-panel anim-sheet flex w-full max-w-md flex-col overflow-hidden rounded-2xl border-red-300 shadow-2xl dark:border-red-900/60">
            <div className="shrink-0 border-b border-[var(--border)] px-6 pb-3.5 pt-5">
              <h2
                id="delete-plan-title"
                className="text-lg font-bold text-[var(--fg)]"
              >
                Excluir planejamento permanentemente
              </h2>
            </div>

            <form
              onSubmit={handleConfirmDelete}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <div className="panel-scroll-body space-y-4 px-6 py-4">
                <p className="text-sm text-[var(--fg-muted)]">
                  Esta ação apaga definitivamente{" "}
                  <strong className="text-[var(--fg)]">
                    {deletingPlan.name}
                  </strong>{" "}
                  e não poderá ser desfeita. Se quiser apenas escondê-lo, use{" "}
                  <strong>Arquivar</strong>.
                </p>

                <Input
                  name="confirmDeleteName"
                  label={`Digite "${deletingPlan.name}" para confirmar`}
                  value={deleteConfirmName}
                  onChange={(event) => setDeleteConfirmName(event.target.value)}
                  placeholder={deletingPlan.name}
                  autoComplete="off"
                  required
                />
              </div>

              <div className="shrink-0 flex flex-col-reverse gap-2 border-t border-[var(--border)] px-6 py-3.5 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDeletingPlan(null);
                    setDeleteConfirmName("");
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  loading={isMutating}
                  disabled={
                    deleteConfirmName.trim() !== deletingPlan.name.trim()
                  }
                >
                  Excluir definitivamente
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
