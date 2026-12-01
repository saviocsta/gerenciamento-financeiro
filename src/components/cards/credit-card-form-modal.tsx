"use client";

import { X } from "lucide-react";
import { useActionState, useState } from "react";
import type { ActionResult } from "@/app/actions/auth";
import { saveCreditCardAction } from "@/app/actions/categories-cards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getEntityInitials } from "@/lib/finance/accounts";
import {
  CARD_COLOR_OPTIONS,
  DEFAULT_CARD_CLOSING_DAY,
  DEFAULT_CARD_COLOR,
  DEFAULT_CARD_DUE_DAY,
  getReadableCardColors,
} from "@/lib/finance/color-contrast";
import type { CreditCardRow } from "@/lib/supabase/types";

function centsToInput(cents: number | null | undefined): string {
  if (cents == null) return "";
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const centavos = String(abs % 100).padStart(2, "0");
  return `${reais.toLocaleString("pt-BR")},${centavos}`;
}

interface CreditCardFormModalProps {
  planId: string;
  editingCard?: CreditCardRow | null;
  onClose: () => void;
  onSaved?: (message: string) => void;
}

/**
 * Formulário único de cadastro e edição de cartão de crédito em todo o app.
 * Mesmos campos, paleta de cores, valores padrão, efeito de vidro e suporte a teclado.
 */
export function CreditCardFormModal({
  planId,
  editingCard = null,
  onClose,
  onSaved,
}: CreditCardFormModalProps) {
  const [nameDraft, setNameDraft] = useState(editingCard?.name ?? "");
  const [cardColor, setCardColor] = useState(
    editingCard?.color ?? DEFAULT_CARD_COLOR,
  );
  const [closingDayDraft, setClosingDayDraft] = useState(
    String(editingCard?.closing_day ?? DEFAULT_CARD_CLOSING_DAY),
  );
  const [dueDayDraft, setDueDayDraft] = useState(
    String(editingCard?.due_day ?? DEFAULT_CARD_DUE_DAY),
  );

  const [state, formAction, isSaving] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await saveCreditCardAction(prev, fd);
    if (res.ok) {
      onSaved?.(res.message ?? "Cartão salvo com sucesso.");
      onClose();
    }
    return res;
  }, null);

  const previewColors = getReadableCardColors(cardColor);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unified-card-modal-title"
      className="glass-overlay anim-overlay fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-panel anim-sheet flex w-full max-w-md flex-col rounded-t-3xl shadow-2xl sm:rounded-2xl">
        {/* Cabeçalho fixo */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-4">
          <h2
            id="unified-card-modal-title"
            className="text-base font-bold text-[var(--fg)]"
          >
            {editingCard ? "Editar cartão" : "Novo cartão"}
          </h2>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Corpo com rolagem interna amigável ao teclado + rodapé fixo */}
        <form
          action={formAction}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="panel-scroll-body space-y-4 px-5 py-4">
            <input type="hidden" name="planId" value={planId} />
            {editingCard && (
              <input type="hidden" name="cardId" value={editingCard.id} />
            )}
            <input type="hidden" name="color" value={cardColor} />

            {/* Prévia ao vivo do cartão colorido */}
            <div
              className="rounded-2xl border border-white/15 p-3.5 shadow-sm transition-colors"
              style={{
                backgroundColor: cardColor,
                color: previewColors.textColor,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
                    style={{ backgroundColor: previewColors.chipBg }}
                  >
                    {getEntityInitials(nameDraft || "Cartão")}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">
                      {nameDraft.trim() || "Nome do cartão"}
                    </p>
                    <p
                      className="text-[11px]"
                      style={{ color: previewColors.mutedTextColor }}
                    >
                      Fecha dia {closingDayDraft || DEFAULT_CARD_CLOSING_DAY} ·
                      Vence dia {dueDayDraft || DEFAULT_CARD_DUE_DAY}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <Input
              name="name"
              label="Nome do cartão"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              maxLength={60}
              placeholder="Ex.: Nubank, Inter, Itaú"
              required
            />

            <div className="space-y-2">
              <span className="block text-sm font-medium text-[var(--fg)]">
                Cor do cartão
              </span>
              <div className="flex flex-wrap gap-2.5">
                {CARD_COLOR_OPTIONS.map((c) => {
                  const selected = cardColor.toUpperCase() === c.hex;
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      aria-label={`Cor ${c.label}`}
                      aria-pressed={selected}
                      onClick={() => setCardColor(c.hex)}
                      className={`h-8 w-8 rounded-full border-2 transition ${
                        selected
                          ? "scale-110 ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface)]"
                          : "ring-1 ring-[var(--fg)]/30"
                      }`}
                      style={{
                        backgroundColor: c.hex,
                        borderColor: selected
                          ? "var(--fg)"
                          : "rgba(255,255,255,0.22)",
                      }}
                    />
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                name="limit"
                label="Limite total (R$)"
                inputMode="decimal"
                defaultValue={
                  editingCard ? centsToInput(editingCard.limit_cents) : ""
                }
                placeholder="2.500,00"
                required
              />
              <Input
                name="personalLimit"
                label="Teto pessoal (opcional)"
                inputMode="decimal"
                defaultValue={centsToInput(editingCard?.personal_limit_cents)}
                placeholder="Ex.: 1.200,00"
                hint="Alertas em 80% e 100%."
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                name="closingDay"
                type="number"
                min={1}
                max={31}
                value={closingDayDraft}
                onChange={(e) => setClosingDayDraft(e.target.value)}
                label="Dia de fechamento"
                required
              />
              <Input
                name="dueDay"
                type="number"
                min={1}
                max={31}
                value={dueDayDraft}
                onChange={(e) => setDueDayDraft(e.target.value)}
                label="Dia de vencimento"
                required
              />
            </div>

            <Input
              name="last4"
              label="4 últimos dígitos (opcional)"
              defaultValue={editingCard?.last4 ?? ""}
              maxLength={4}
              inputMode="numeric"
              placeholder="1234"
              hint="Nunca pedimos número completo, validade, CVV ou senha."
            />

            {state && !state.ok && state.message && (
              <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-medium text-[var(--danger)]">
                {state.message}
              </p>
            )}
          </div>

          <div className="flex shrink-0 justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" loading={isSaving}>
              Salvar cartão
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
