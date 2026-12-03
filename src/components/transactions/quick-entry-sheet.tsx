"use client";

import {
  Camera,
  CreditCard,
  Loader2,
  Repeat,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { useMemo, useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/app/actions/auth";
import { saveTransactionAction } from "@/app/actions/transactions";
import { MotionSheet } from "@/components/motion/primitives";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import {
  isCreditCardPaymentMethod,
  PAYMENT_METHOD_LABELS,
} from "@/lib/finance/accounts";
import {
  computeStatementMonth,
  formatStatementEntryLabel,
} from "@/lib/finance/credit-cards";
import { formatIsoDateBr } from "@/lib/finance/dates";
import {
  parseQuickEntryText,
  type ParsedQuickEntry,
} from "@/lib/finance/quick-entry-parser";
import type {
  AccountRow,
  CategoryRow,
  CreditCardRow,
  TransactionRow,
} from "@/lib/supabase/types";

interface QuickEntrySheetProps {
  open: boolean;
  onClose: () => void;
  planId: string;
  todayIso: string;
  categories: CategoryRow[];
  creditCards: CreditCardRow[];
  accounts: AccountRow[];
  transactions: TransactionRow[];
  onApplyToFullModal: (entry: ParsedQuickEntry) => void;
  onSavedSuccess: (message: string) => void;
}

const EXAMPLE_PROMPTS = [
  "Mercado 87,50 no Nubank",
  "Netflix 39,90 assinatura todo dia 15",
  "Pix recebido 250 freela ontem",
  "Aluguel 1200 dia 10 pix",
] as const;

function centsToBrlField(cents: number): string {
  const reais = Math.floor(cents / 100);
  const centavos = String(cents % 100).padStart(2, "0");
  return `${reais.toLocaleString("pt-BR")},${centavos}`;
}

async function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Falha ao ler imagem."));
    reader.onload = () => {
      const src = String(reader.result ?? "");
      const img = new Image();
      img.onerror = () => resolve(src);
      img.onload = () => {
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function QuickEntrySheet({
  open,
  onClose,
  planId,
  todayIso,
  categories,
  creditCards,
  accounts,
  transactions,
  onApplyToFullModal,
  onSavedSuccess,
}: QuickEntrySheetProps) {
  const { formatMoney } = usePrivacy();
  const [text, setText] = useState("");
  const [visionEntry, setVisionEntry] = useState<ParsedQuickEntry | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(
    null,
  );
  const [isReadingReceipt, setIsReadingReceipt] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const localEntry = useMemo<ParsedQuickEntry | null>(() => {
    if (!text.trim()) return null;
    return parseQuickEntryText(text, {
      todayIso,
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        kind: c.kind,
      })),
      creditCards: creditCards
        .filter((c) => c.is_active)
        .map((c) => ({ id: c.id, name: c.name })),
      accounts: accounts
        .filter((a) => a.is_active)
        .map((a) => ({ id: a.id, name: a.name })),
      history: transactions.slice(0, 120).map((t) => ({
        description: t.description,
        categoryId: t.category_id,
        type: t.type,
      })),
    });
  }, [text, todayIso, categories, creditCards, accounts, transactions]);

  const activeEntry = visionEntry ?? localEntry;

  const matchedCard = useMemo(
    () =>
      activeEntry?.creditCardId
        ? creditCards.find((c) => c.id === activeEntry.creditCardId) ?? null
        : null,
    [activeEntry, creditCards],
  );

  const statementPreviewLabel = useMemo(() => {
    if (!activeEntry || !matchedCard) return null;
    if (
      activeEntry.type !== "expense" ||
      !isCreditCardPaymentMethod(activeEntry.paymentMethod)
    ) {
      return null;
    }
    const ym = computeStatementMonth(
      activeEntry.date,
      matchedCard.closing_day,
      matchedCard.due_day,
    );
    return formatStatementEntryLabel(
      ym,
      matchedCard.closing_day,
      matchedCard.due_day,
    );
  }, [activeEntry, matchedCard]);

  function resetAndClose() {
    setText("");
    setVisionEntry(null);
    setReceiptPreviewUrl(null);
    setErrorMsg(null);
    onClose();
  }

  async function handleReceiptFileChange(
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    setIsReadingReceipt(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setReceiptPreviewUrl(dataUrl);
      const res = await fetch("/api/ai/parse-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, imageDataUrl: dataUrl }),
      });
      const payload = (await res.json()) as {
        entry?: ParsedQuickEntry;
        error?: string;
      };
      if (!res.ok || !payload.entry) {
        setErrorMsg(
          payload.error ?? "Não foi possível ler os dados deste comprovante.",
        );
        return;
      }
      setVisionEntry(payload.entry);
    } catch {
      setErrorMsg("Erro ao enviar o comprovante. Tente novamente.");
    } finally {
      setIsReadingReceipt(false);
    }
  }

  function handleSaveDirect() {
    if (!activeEntry || !activeEntry.amountCents) {
      setErrorMsg("Informe um valor para salvar (ex.: 45,90).");
      return;
    }
    // Se detectou cartão de crédito mas há mais de 1 cartão sem nome especificado, abre o modal completo para escolher
    if (
      activeEntry.type === "expense" &&
      isCreditCardPaymentMethod(activeEntry.paymentMethod) &&
      !activeEntry.creditCardId
    ) {
      onApplyToFullModal(activeEntry);
      resetAndClose();
      return;
    }

    setErrorMsg(null);
    startSaving(async () => {
      const fd = new FormData();
      fd.set("planId", planId);
      fd.set("type", activeEntry.type);
      fd.set("description", activeEntry.description);
      fd.set("amount", centsToBrlField(activeEntry.amountCents!));
      fd.set("date", activeEntry.date);
      fd.set("status", activeEntry.status);
      fd.set("paymentMethod", activeEntry.paymentMethod);
      if (activeEntry.categoryId) fd.set("categoryId", activeEntry.categoryId);
      if (activeEntry.creditCardId) {
        fd.set("creditCardId", activeEntry.creditCardId);
      }
      if (activeEntry.accountId) fd.set("accountId", activeEntry.accountId);
      if (activeEntry.isSubscription) {
        fd.set("isCardSubscription", "on");
        if (activeEntry.subscriptionBillingDay) {
          fd.set(
            "subscriptionBillingDay",
            String(activeEntry.subscriptionBillingDay),
          );
        }
        fd.set("recurrenceOccurrences", "12");
      }
      if (activeEntry.notes) fd.set("notes", activeEntry.notes);

      const res: ActionResult = await saveTransactionAction(null, fd);
      if (res.ok) {
        onSavedSuccess(res.message ?? "Lançamento salvo com sucesso.");
        resetAndClose();
      } else {
        setErrorMsg(res.message ?? "Não foi possível salvar o lançamento.");
      }
    });
  }

  return (
    <MotionSheet
      open={open}
      onClose={resetAndClose}
      ariaLabelledBy="quick-entry-title"
      maxWidthClass="max-w-lg"
      panelClassName="!bg-[var(--bg)] !border-[0.5px] !border-[var(--border)] !backdrop-blur-none"
    >
      <div className="flex shrink-0 items-center justify-between border-b-[0.5px] border-[var(--border)] px-5 pb-3.5 pt-3 sm:px-6 sm:pt-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--active-surface)] text-[var(--accent)]">
            <Wand2 className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="quick-entry-title"
              className="text-[16px] font-medium text-[var(--fg)]"
            >
              Lançamento rápido
            </h2>
            <p className="text-[12px] font-normal text-[var(--fg-muted)]">
              Digite uma frase ou envie um print de comprovante
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Fechar"
          onClick={resetAndClose}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="panel-scroll-body space-y-3.5 px-5 py-4 sm:px-6">
        {/* Campo de texto natural + botão de foto/print */}
        <div className="space-y-2">
          <div className="relative">
            <textarea
              rows={2}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setVisionEntry(null);
                setErrorMsg(null);
              }}
              placeholder="Ex.: Mercado 87,50 no Nubank ontem · ou cole o texto de um Pix"
              className="w-full resize-none rounded-[18px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-[14px] text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:border-[var(--accent)] focus:outline-none"
              autoFocus
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleReceiptFileChange}
              className="sr-only"
            />
            <button
              type="button"
              disabled={isReadingReceipt}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border-[0.5px] border-[var(--accent)]/40 bg-[var(--active-surface)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--accent)] transition-opacity hover:brightness-110 disabled:opacity-60"
            >
              {isReadingReceipt ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {isReadingReceipt
                  ? "Lendo comprovante..."
                  : "Ler print / foto de comprovante"}
              </span>
            </button>

            {(text || visionEntry) && (
              <button
                type="button"
                onClick={() => {
                  setText("");
                  setVisionEntry(null);
                  setReceiptPreviewUrl(null);
                  setErrorMsg(null);
                }}
                className="text-[12px] font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        {/* Exemplos clicáveis quando vazio */}
        {!text.trim() && !visionEntry && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--fg-muted)]">
              Experimente tocar em um exemplo
            </p>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLE_PROMPTS.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => {
                    setText(example);
                    setVisionEntry(null);
                    setErrorMsg(null);
                  }}
                  className="rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12px] text-[var(--fg-muted)] transition-colors hover:border-[var(--accent)]/40 hover:text-[var(--fg)]"
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        )}

        {receiptPreviewUrl && (
          <div className="flex items-center gap-3 rounded-[16px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={receiptPreviewUrl}
              alt="Prévia do comprovante enviado"
              className="h-14 w-14 shrink-0 rounded-[10px] object-cover"
            />
            <div className="min-w-0 text-[12px]">
              <p className="font-medium text-[var(--fg)]">Comprovante anexado</p>
              <p className="text-[var(--fg-muted)]">
                {isReadingReceipt
                  ? "Extraindo valor, data e descrição..."
                  : visionEntry
                    ? "Dados extraídos — confira abaixo antes de salvar."
                    : "Confira a mensagem abaixo ou digite a frase curta."}
              </p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-[16px] border-[0.5px] border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3.5 py-2.5 text-[12px] text-[var(--danger)]"
          >
            {errorMsg}
          </div>
        )}

        {/* Cartão de prévia estruturada em tempo real */}
        {activeEntry && (
          <div className="space-y-2.5 rounded-[20px] border-[0.5px] border-[var(--accent)]/35 bg-[var(--surface)] p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      activeEntry.type === "income"
                        ? "bg-[var(--success)]/15 text-[var(--success)]"
                        : activeEntry.type === "savings"
                          ? "bg-[var(--active-surface)] text-[var(--accent)]"
                          : "bg-[var(--danger)]/15 text-[var(--danger)]"
                    }`}
                  >
                    {activeEntry.type === "income"
                      ? "Entrada"
                      : activeEntry.type === "savings"
                        ? "Guardado"
                        : "Saída"}
                  </span>
                  {activeEntry.isSubscription && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--active-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                      <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                      Assinatura · todo dia {activeEntry.subscriptionBillingDay ?? 1}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 truncate text-[16px] font-medium text-[var(--fg)]">
                  {activeEntry.description}
                </p>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                {activeEntry.amountCents ? (
                  <p
                    className={`text-[20px] font-medium ${
                      activeEntry.type === "income"
                        ? "text-[var(--success)]"
                        : activeEntry.type === "savings"
                          ? "text-[var(--accent)]"
                          : "text-[var(--danger)]"
                    }`}
                  >
                    {formatMoney(activeEntry.amountCents, {
                      prefix: activeEntry.type === "income" ? "+" : "-",
                    })}
                  </p>
                ) : (
                  <p className="text-[12px] font-medium text-amber-400">
                    Informe o valor
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t-[0.5px] border-[var(--border)] pt-2.5 text-[12px]">
              <div>
                <span className="block text-[var(--fg-muted)]">Data</span>
                <span className="font-medium tabular-nums text-[var(--fg)]">
                  {formatIsoDateBr(activeEntry.date)}
                </span>
              </div>
              <div>
                <span className="block text-[var(--fg-muted)]">Categoria</span>
                <span className="font-medium text-[var(--fg)]">
                  {activeEntry.categoryName ?? "Sem categoria"}
                </span>
              </div>
              <div>
                <span className="block text-[var(--fg-muted)]">Pagamento</span>
                <span className="inline-flex items-center gap-1 font-medium text-[var(--fg)]">
                  {matchedCard && (
                    <CreditCard
                      className="h-3 w-3 text-[var(--accent)]"
                      aria-hidden="true"
                    />
                  )}
                  {matchedCard
                    ? activeEntry.paymentMethod === "pix_credit"
                      ? `Pix no crédito · ${matchedCard.name}`
                      : `Cartão ${matchedCard.name}`
                    : PAYMENT_METHOD_LABELS[activeEntry.paymentMethod]}
                </span>
              </div>
              <div>
                <span className="block text-[var(--fg-muted)]">Status</span>
                <span className="font-medium text-[var(--fg)]">
                  {isCreditCardPaymentMethod(activeEntry.paymentMethod)
                    ? "No cartão"
                    : activeEntry.status === "paid"
                      ? "Pago"
                      : "Pendente"}
                </span>
              </div>
            </div>

            {statementPreviewLabel && (
              <p className="rounded-[12px] bg-[var(--active-surface)]/65 px-3 py-1.5 text-[11px] font-medium text-[var(--accent)]">
                {statementPreviewLabel}
              </p>
            )}

            {activeEntry.installmentsCount &&
              activeEntry.installmentsCount >= 2 && (
                <p className="text-[11px] text-[var(--fg-muted)]">
                  <Sparkles
                    className="mr-1 inline h-3 w-3 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  Detectado parcelamento em {activeEntry.installmentsCount}x —
                  toque em <strong>Ajustar</strong> para confirmar detalhes.
                </p>
              )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2.5 border-t-[0.5px] border-[var(--border)] bg-[var(--bg)] px-5 py-3.5 sm:px-6">
        <Button
          type="button"
          variant="outline"
          disabled={!activeEntry}
          onClick={() => {
            if (!activeEntry) return;
            onApplyToFullModal(activeEntry);
            resetAndClose();
          }}
          className="h-11 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-4 text-[13px] font-medium text-[var(--fg)]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          Ajustar
        </Button>
        <Button
          type="button"
          loading={isSaving}
          disabled={!activeEntry || !activeEntry.amountCents || isReadingReceipt}
          onClick={handleSaveDirect}
          className="h-11 flex-1 rounded-full bg-[var(--fab-bg)] text-[14px] font-medium text-[var(--fab-fg)] hover:brightness-110"
        >
          Salvar agora
        </Button>
      </div>
    </MotionSheet>
  );
}
