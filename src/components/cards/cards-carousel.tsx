"use client";

import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { AlertTriangle, Plus } from "lucide-react";
import { CardDetailModal } from "@/components/cards/card-detail-modal";
import { CreditCardFormModal } from "@/components/cards/credit-card-form-modal";
import { AnimatedProgressBar } from "@/components/motion/primitives";
import { MoneyValue } from "@/components/privacy/privacy-provider";
import { getReadableCardColors } from "@/lib/finance/color-contrast";
import {
  computeCardStatementSummary,
  formatStatementMonthPt,
  pickBestCardForToday,
} from "@/lib/finance/credit-cards";
import type {
  AccountRow,
  CreditCardRow,
  CreditCardStatementRow,
  TransactionRow,
} from "@/lib/supabase/types";

interface CardsCarouselProps {
  planId: string;
  todayIso: string;
  statementMonth: string;
  creditCards: CreditCardRow[];
  accounts: AccountRow[];
  statements: CreditCardStatementRow[];
  transactions: TransactionRow[];
}

function normalizeBankSlug(name: string): string {
  const clean = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

  if (clean.includes("nubank") || clean === "nu") return "nubank";
  if (clean.includes("picpay")) return "picpay";
  if (clean.includes("mercadopago")) return "mercadopago";
  if (clean.includes("santander")) return "santander";
  if (clean.includes("bradesco")) return "bradesco";
  if (clean.includes("itau")) return "itau";
  if (clean.includes("inter")) return "inter";
  if (clean.includes("neon")) return "neon";
  if (clean.includes("caixa")) return "caixa";
  if (clean.includes("bancodobrasil") || clean === "bb") return "bb";
  if (clean.includes("c6")) return "c6";
  if (clean.includes("btg")) return "btg";
  if (clean.includes("xp")) return "xp";
  return clean || "card";
}

function resolveBankSurfaceColor(name: string, savedColor: string): string {
  const slug = normalizeBankSlug(name);
  const upper = savedColor.trim().toUpperCase();
  // Aplica a cor sólida oficial do banco para Nubank (#6A35D9) e PicPay (#2F7D47)
  // quando o cartão usa o tom padrão/original do banco, preservando personalizações explícitas
  if (
    slug === "nubank" &&
    (upper === "#7C3AED" ||
      upper === "#8A05BE" ||
      upper === "#820AD1" ||
      upper === "#6D28D9" ||
      upper === "#9333EA" ||
      upper === "#6A35D9")
  ) {
    return "#6A35D9";
  }
  if (
    slug === "picpay" &&
    (upper === "#16A34A" ||
      upper === "#22C55E" ||
      upper === "#10B981" ||
      upper === "#11C76F" ||
      upper === "#15803D" ||
      upper === "#059669" ||
      upper === "#2F7D47")
  ) {
    return "#2F7D47";
  }
  return savedColor || "#121A2B";
}

function BankWatermark({
  bankName,
  inkColor,
}: {
  bankName: string;
  inkColor: string;
}) {
  const slug = normalizeBankSlug(bankName);
  const [stage, setStage] = useState<"png" | "svg" | "abstract">("png");

  if (stage !== "abstract") {
    const src = `/assets/banks/${slug}.${stage}`;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        aria-hidden="true"
        onError={() => setStage((prev) => (prev === "png" ? "svg" : "abstract"))}
        className="pointer-events-none absolute -right-5 top-1/2 z-0 h-[116px] w-auto max-w-[170px] -translate-y-1/2 select-none object-contain opacity-[0.11] brightness-0 invert"
      />
    );
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 180 180"
      className="pointer-events-none absolute -right-7 top-1/2 z-0 h-36 w-36 -translate-y-1/2 select-none opacity-[0.10]"
      fill="none"
    >
      <rect x="34" y="18" width="128" height="128" rx="44" fill={inkColor} />
      <circle cx="52" cy="128" r="40" fill={inkColor} fillOpacity="0.6" />
    </svg>
  );
}

export function CardsCarousel({
  planId,
  todayIso,
  statementMonth,
  creditCards,
  accounts,
  statements,
  transactions,
}: CardsCarouselProps) {
  const [selectedCard, setSelectedCard] = useState<CreditCardRow | null>(null);
  const [lastSelectedCard, setLastSelectedCard] =
    useState<CreditCardRow | null>(null);
  const [showNewCardModal, setShowNewCardModal] = useState(false);
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef<number | null>(null);

  const txInputs = useMemo(
    () =>
      transactions.map((t) => ({
        id: t.id,
        creditCardId: t.credit_card_id,
        statementMonth: t.statement_month,
        type: t.type,
        amountCents: t.amount_cents,
        date: t.date,
        status: t.status,
        statementPaymentId: t.statement_payment_id,
        notes: t.notes,
      })),
    [transactions],
  );

  const stmtInputs = useMemo(
    () =>
      statements.map((s) => ({
        id: s.id,
        creditCardId: s.credit_card_id,
        statementMonth: s.statement_month,
        status: s.status,
        paidAmountCents: s.paid_amount_cents,
        paidAt: s.paid_at,
        paidAccountId: s.paid_account_id,
      })),
    [statements],
  );

  const activeCards = useMemo(
    () => creditCards.filter((c) => c.is_active),
    [creditCards],
  );

  const cardSummaries = useMemo(
    () =>
      activeCards.map((card) => ({
        raw: card,
        summary: computeCardStatementSummary(
          {
            id: card.id,
            name: card.name,
            color: card.color,
            limitCents: card.limit_cents,
            personalLimitCents: card.personal_limit_cents,
            closingDay: card.closing_day,
            dueDay: card.due_day,
            last4: card.last4,
            isActive: card.is_active,
          },
          statementMonth,
          txInputs,
          { referenceDateIso: todayIso, statements: stmtInputs },
        ),
      })),
    [activeCards, statementMonth, txInputs, todayIso, stmtInputs],
  );

  const bestCard = useMemo(
    () =>
      pickBestCardForToday({
        cards: activeCards.map((c) => ({
          id: c.id,
          name: c.name,
          color: c.color,
          limitCents: c.limit_cents,
          personalLimitCents: c.personal_limit_cents,
          closingDay: c.closing_day,
          dueDay: c.due_day,
          last4: c.last4,
          isActive: c.is_active,
        })),
        transactions: txInputs,
        statements: stmtInputs,
        referenceDateIso: todayIso,
      }),
    [activeCards, txInputs, stmtInputs, todayIso],
  );

  const handleCarouselScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = carouselRef.current;
      if (!el) return;
      const children = Array.from(el.children) as HTMLElement[];
      if (children.length === 0) return;
      const containerCenter = el.scrollLeft + el.clientWidth / 2;
      let closestIdx = 0;
      let minDist = Number.POSITIVE_INFINITY;
      children.forEach((child, idx) => {
        const childCenter = child.offsetLeft + child.offsetWidth / 2;
        const dist = Math.abs(childCenter - containerCenter);
        if (dist < minDist) {
          minDist = dist;
          closestIdx = idx;
        }
      });
      setActiveCardIdx(closestIdx);
    });
  }, []);

  function scrollToCard(idx: number) {
    const el = carouselRef.current;
    if (!el) return;
    const child = el.children[idx] as HTMLElement | undefined;
    if (!child) return;
    child.scrollIntoView({
      behavior: "smooth",
      inline: "start",
      block: "nearest",
    });
    setActiveCardIdx(idx);
  }

  const detailCard = selectedCard ?? lastSelectedCard;

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-medium text-[var(--fg)]">Cartões</h2>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewCardModal(true)}
            className="inline-flex min-h-8 items-center gap-1 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            Cartão
          </button>
          <Link
            href="/categorias?aba=cartoes"
            className="text-[12px] font-medium text-[var(--accent)] hover:underline"
          >
            Ver todos
          </Link>
        </div>
      </div>

      {cardSummaries.length === 0 ? (
        <button
          type="button"
          onClick={() => setShowNewCardModal(true)}
          className="mb-list-card card-interactive flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
        >
          <div>
            <p className="text-[14px] font-medium text-[var(--fg)]">
              Acompanhe suas faturas aqui
            </p>
            <p className="mt-0.5 text-[12px] font-normal text-[var(--fg-muted)]">
              Cadastre banco, limite, fechamento e vencimento.
            </p>
          </div>
          <span className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-[var(--fab-bg)] px-3.5 text-[12px] font-medium text-[var(--fab-fg)]">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Cartão
          </span>
        </button>
      ) : (
        <>
          <div
            ref={carouselRef}
            onScroll={handleCarouselScroll}
            className="-mx-[14px] flex snap-x snap-mandatory gap-3 overflow-x-auto px-[14px] py-0.5 scrollbar-none sm:mx-0 sm:px-0"
          >
            {cardSummaries.map(({ raw, summary }, idx) => {
              const pct = Math.min(100, Math.max(0, summary.limitUsagePct));
              const dueParts = summary.dueDateIso.split("-");
              const dueShort = `${dueParts[2]}/${dueParts[1]}`;
              const isBest =
                bestCard?.card.id === raw.id && activeCards.length > 1;
              const surfaceColor = resolveBankSurfaceColor(raw.name, raw.color);
              const palette = getReadableCardColors(surfaceColor);
              const isCentered =
                cardSummaries.length === 1 || idx === activeCardIdx;

              return (
                <button
                  key={raw.id}
                  type="button"
                  onClick={() => {
                    setSelectedCard(raw);
                    setLastSelectedCard(raw);
                  }}
                  className={`card-interactive relative flex w-[78%] shrink-0 snap-start flex-col justify-between gap-2.5 overflow-hidden rounded-[24px] border-[0.5px] border-white/12 p-4 text-left transition-[transform,opacity] duration-200 sm:w-[276px] ${
                    isCentered
                      ? "opacity-100"
                      : "opacity-90 sm:opacity-95"
                  }`}
                  style={{
                    backgroundColor: surfaceColor,
                    color: palette.textColor,
                  }}
                >
                  {/* Marca d'água grande da logo branca do banco (ou formas arredondadas abstratas) */}
                  <BankWatermark
                    bankName={raw.name}
                    inkColor={palette.textColor}
                  />

                  {/* Topo: nome do banco, vencimento e selo "Melhor" */}
                  <div className="relative z-10 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium leading-tight">
                        {raw.name}
                      </p>
                      <p
                        className="mt-0.5 text-[12px] font-normal tabular-nums"
                        style={{ color: palette.mutedTextColor }}
                      >
                        Vence {dueShort}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {summary.effectiveAlertLevel !== "none" && (
                        <span
                          className="inline-flex h-6 w-6 items-center justify-center rounded-full"
                          style={{ backgroundColor: palette.chipBg }}
                          title="Atenção ao limite"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      )}
                      {isBest && (
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[12px] font-medium"
                          style={{ backgroundColor: palette.chipBg }}
                        >
                          Melhor
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Meio: valor da fatura em 28px */}
                  <div className="relative z-10">
                    <p
                      className="text-[12px] font-normal"
                      style={{ color: palette.mutedTextColor }}
                    >
                      Fatura de {formatStatementMonthPt(statementMonth)}
                    </p>
                    <p className="mt-0.5 text-[28px] font-medium leading-[1.1] tracking-tight tabular-nums">
                      <MoneyValue cents={summary.statementTotalCents} />
                    </p>
                  </div>

                  {/* Base: barra de limite + "X% usado" e disponível */}
                  <div className="relative z-10 space-y-1.5">
                    <AnimatedProgressBar
                      percent={pct}
                      ariaLabel={`Uso de limite do cartão ${raw.name}`}
                      trackClassName="h-1.5 bg-transparent"
                      trackStyle={{ backgroundColor: palette.trackBg }}
                      fillClassName="bg-transparent"
                      fillStyle={{
                        backgroundColor:
                          summary.limitAlertLevel === "exceeded_100"
                            ? "#F0716B"
                            : palette.fillColor,
                      }}
                    />
                    <div
                      className="flex items-center justify-between gap-2 text-[12px] font-normal tabular-nums"
                      style={{ color: palette.mutedTextColor }}
                    >
                      <span>{summary.limitUsagePct}% usado</span>
                      <span>
                        Disponível{" "}
                        <span
                          className="font-medium"
                          style={{ color: palette.textColor }}
                        >
                          <MoneyValue cents={summary.availableLimitCents} />
                        </span>
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {cardSummaries.length > 1 && (
            <div
              className="flex items-center justify-center gap-1.5 pt-0.5 sm:hidden"
              aria-label="Indicador de cartões"
            >
              {cardSummaries.map(({ raw }, idx) => {
                const active = idx === activeCardIdx;
                return (
                  <button
                    key={raw.id}
                    type="button"
                    aria-label={`Ver cartão ${raw.name}`}
                    onClick={() => scrollToCard(idx)}
                    className={`h-1.5 rounded-full transition-all duration-200 ${
                      active
                        ? "w-5 bg-[var(--accent)]"
                        : "w-1.5 bg-[var(--border-strong)]"
                    }`}
                  />
                );
              })}
            </div>
          )}
        </>
      )}

      {detailCard && (
        <CardDetailModal
          key={detailCard.id}
          open={Boolean(selectedCard)}
          planId={planId}
          todayIso={todayIso}
          initialStatementMonth={statementMonth}
          card={detailCard}
          accounts={accounts}
          statements={statements}
          transactions={transactions}
          onClose={() => setSelectedCard(null)}
        />
      )}

      <CreditCardFormModal
        open={showNewCardModal}
        planId={planId}
        onClose={() => setShowNewCardModal(false)}
      />
    </section>
  );
}
