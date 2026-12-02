"use client";

import { Check, Lock, X } from "lucide-react";
import { useActionState, useState } from "react";
import type { ActionResult } from "@/app/actions/auth";
import { saveCreditCardAction } from "@/app/actions/categories-cards";
import { BankWatermark } from "@/components/cards/bank-watermark";
import { MotionSheet } from "@/components/motion/primitives";
import { Button, type ButtonFeedbackState } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCardInitials } from "@/lib/finance/bank-visuals";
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
  open?: boolean;
  planId: string;
  editingCard?: CreditCardRow | null;
  onClose: () => void;
  onSaved?: (message: string) => void;
}

/**
 * Formulário único de cadastro e edição de cartão de crédito em todo o app.
 * Mesmos campos, paleta de cores, valores padrão, efeito de vidro, animações e suporte a teclado.
 */
export function CreditCardFormModal({
  open = true,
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
  const [saveFeedback, setSaveFeedback] = useState<ButtonFeedbackState>("idle");

  const [state, formAction, isSaving] = useActionState<
    ActionResult | null,
    FormData
  >(async (prev, fd) => {
    setSaveFeedback("idle");
    const res = await saveCreditCardAction(prev, fd);
    if (res.ok) {
      setSaveFeedback("success");
      onSaved?.(res.message ?? "Cartão salvo com sucesso.");
      window.setTimeout(() => {
        setSaveFeedback("idle");
        onClose();
      }, 280);
    } else {
      setSaveFeedback("error");
      window.setTimeout(() => setSaveFeedback("idle"), 380);
    }
    return res;
  }, null);

  const previewColors = getReadableCardColors(cardColor);

  return (
    <MotionSheet
      open={open}
      onClose={onClose}
      ariaLabelledBy="unified-card-modal-title"
      maxWidthClass="max-w-md"
      panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
    >
      {/* Cabeçalho fixo */}
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2.5 pt-1 sm:px-5 sm:pt-2">
        <h2
          id="unified-card-modal-title"
          className="text-[16px] font-medium text-[var(--fg)]"
        >
          {editingCard ? "Editar cartão" : "Novo cartão"}
        </h2>
        <button
          type="button"
          aria-label="Fechar"
          onClick={onClose}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Corpo com rolagem interna amigável ao teclado + rodapé fixo */}
      <form
        action={formAction}
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div className="panel-scroll-body space-y-3.5 px-4 pb-4 pt-1 sm:px-5">
          <input type="hidden" name="planId" value={planId} />
          {editingCard && (
            <input type="hidden" name="cardId" value={editingCard.id} />
          )}
          <input type="hidden" name="color" value={cardColor} />

          {/* Prévia ao vivo do cartão no mesmo estilo dos cards */}
          <div
            className="relative overflow-hidden rounded-[24px] border-[0.5px] border-white/10 px-4 py-4 transition-colors duration-200"
            style={{
              backgroundColor: cardColor,
              color: previewColors.textColor,
            }}
          >
            <BankWatermark
              bankName={nameDraft || "card"}
              inkColor={previewColors.textColor}
              sizeClass="h-[112px] max-w-[155px]"
            />
            <div className="relative z-10 flex items-center gap-3">
              <span
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-[13px] font-medium tracking-wide"
                style={{ backgroundColor: previewColors.chipBg }}
                aria-hidden="true"
              >
                {getCardInitials(nameDraft || "Cartão")}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[16px] font-medium leading-tight">
                  {nameDraft.trim() || "Nome do cartão"}
                </p>
                <p
                  className="mt-0.5 text-[12px] font-normal tabular-nums"
                  style={{ color: previewColors.mutedTextColor }}
                >
                  Fecha dia {closingDayDraft || DEFAULT_CARD_CLOSING_DAY} · vence dia{" "}
                  {dueDayDraft || DEFAULT_CARD_DUE_DAY}
                </p>
              </div>
            </div>
          </div>

          <Input
            name="name"
            label="Nome do cartão"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            maxLength={60}
            placeholder="Ex.: Nubank, PicPay, Inter"
            required
          />

          {/* Cor: 8 bolinhas de 32px, selecionada com anel branco e check */}
          <div className="space-y-1.5">
            <span className="block text-[12px] font-normal leading-4 text-[var(--fg-muted)]">
              Cor
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              {CARD_COLOR_OPTIONS.map((c) => {
                const selected = cardColor.toUpperCase() === c.hex;
                const swatchText = getReadableCardColors(c.hex).textColor;
                return (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={`Cor ${c.label}`}
                    aria-pressed={selected}
                    onClick={() => setCardColor(c.hex)}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-transform duration-150 ${
                      selected
                        ? "scale-105 ring-2 ring-white ring-offset-2 ring-offset-[var(--bg)]"
                        : "ring-1 ring-white/15 hover:scale-105"
                    }`}
                    style={{
                      backgroundColor: c.hex,
                      color: swatchText,
                    }}
                  >
                    {selected && (
                      <Check className="h-4 w-4 stroke-[2.4]" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Limite total e Teto pessoal lado a lado */}
          <div className="grid grid-cols-2 gap-2.5">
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
              label="Teto pessoal"
              inputMode="decimal"
              defaultValue={centsToInput(editingCard?.personal_limit_cents)}
              placeholder="Ex.: 1.200,00"
            />
          </div>

          {/* Fecha no dia e Vence no dia lado a lado + ajuda do teto */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-2.5">
              <Input
                name="closingDay"
                type="number"
                min={1}
                max={31}
                value={closingDayDraft}
                onChange={(e) => setClosingDayDraft(e.target.value)}
                label="Fecha no dia"
                required
              />
              <Input
                name="dueDay"
                type="number"
                min={1}
                max={31}
                value={dueDayDraft}
                onChange={(e) => setDueDayDraft(e.target.value)}
                label="Vence no dia"
                required
              />
            </div>
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Teto pessoal: opcional, alertas em 80% e 100%.
            </p>
          </div>

          <Input
            name="last4"
            label="Últimos 4 dígitos (opcional)"
            defaultValue={editingCard?.last4 ?? ""}
            maxLength={4}
            inputMode="numeric"
            placeholder="1234"
          />

          <p className="flex items-center gap-2 text-[12px] font-normal text-[var(--fg-muted)]">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
            <span>Nunca pedimos número completo, validade, CVV ou senha.</span>
          </p>

          {state && !state.ok && state.message && (
            <p
              role="alert"
              className="anim-shake rounded-[16px] border-[0.5px] border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-[12px] font-medium text-[var(--danger)]"
            >
              {state.message}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-4 py-3 sm:px-5">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-11 w-[32%] shrink-0 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[14px] font-medium text-[var(--fg)]"
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            loading={isSaving}
            feedbackState={saveFeedback}
            className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] hover:brightness-110"
          >
            {saveFeedback === "success" ? "Salvo" : "Salvar cartão"}
          </Button>
        </div>
      </form>
    </MotionSheet>
  );
}
