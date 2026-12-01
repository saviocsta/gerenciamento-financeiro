"use client";

import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { AlertTriangle, Plus, Sparkles } from "lucide-react";
import { CardDetailModal } from "@/components/cards/card-detail-modal";
import { CreditCardFormModal } from "@/components/cards/credit-card-form-modal";
import { AnimatedProgressBar } from "@/components/motion/primitives";
import { MoneyValue } from "@/components/privacy/privacy-provider";
import { getEntityInitials } from "@/lib/finance/accounts";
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
  const [lastSelectedCard, setLastSelectedCard] = useState<CreditCardRow | null>(null);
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
    child.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    setActiveCardIdx(idx);
  }

  const detailCard = selectedCard ?? lastSelectedCard;

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-xs font-semibold text-[var(--fg-muted)]">
            Cartões
          </h2>
          {bestCard && activeCards.length > 1 && (
            <span className="inline-flex items-center gap-1 truncate rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              <Sparkles className="h-3 w-3 shrink-0" />
              Melhor hoje: {bestCard.card.name}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewCardModal(true)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Cartão
          </button>
          <Link
            href="/categorias?aba=cartoes"
            className="text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            Ver todos
          </Link>
        </div>
      </div>

      {cardSummaries.length === 0 ? (
        <button
          type="button"
          onClick={() => setShowNewCardModal(true)}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left transition hover:bg-[var(--surface-muted)]/60"
        >
          <div>
            <p className="text-xs font-semibold text-[var(--fg)]">
              Acompanhe suas faturas de cartão aqui
            </p>
            <p className="text-[11px] text-[var(--fg-muted)]">
              Cadastre nome, cor, limite, fechamento e vencimento.
            </p>
          </div>
          <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-fg)]">
            <Plus className="h-3.5 w-3.5" />
            Cartão
          </span>
        </button>
      ) : (
        <>
          <div
            ref={carouselRef}
            onScroll={handleCarouselScroll}
            className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 py-1 scrollbar-none"
          >
            {cardSummaries.map(({ raw, summary }, idx) => {
              const pct = Math.min(100, Math.max(0, summary.limitUsagePct));
              const dueParts = summary.dueDateIso.split("-");
              const dueShort = `${dueParts[2]}/${dueParts[1]}`;
              const isBest =
                bestCard?.card.id === raw.id && activeCards.length > 1;
              const palette = getReadableCardColors(raw.color);
              const isCentered = cardSummaries.length === 1 || idx === activeCardIdx;

              return (
                <button
                  key={raw.id}
                  type="button"
                  onClick={() => {
                    setSelectedCard(raw);
                    setLastSelectedCard(raw);
                  }}
                  className={`flex w-[82%] shrink-0 snap-center flex-col justify-between gap-3 rounded-2xl border p-4 text-left transition-[transform,opacity,box-shadow] duration-200 sm:w-[278px] ${
                    isCentered
                      ? "scale-100 border-white/25 opacity-100 shadow-lg shadow-black/15"
                      : "scale-[0.96] border-white/10 opacity-85 shadow-xs sm:scale-100 sm:opacity-95"
                  }`}
                  style={{
                    backgroundColor: raw.color,
                    color: palette.textColor,
                  }}
                >
                  {/* Topo: avatar iniciais + nome + vencimento */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
                        style={{ backgroundColor: palette.chipBg }}
                      >
                        {getEntityInitials(raw.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{raw.name}</p>
                        <p
                          className="text-[11px]"
                          style={{ color: palette.mutedTextColor }}
                        >
                          Vence {dueShort}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {summary.effectiveAlertLevel !== "none" && (
                        <span
                          className="inline-flex h-6 w-6 items-center justify-center rounded-full"
                          style={{ backgroundColor: palette.chipBg }}
                          title="Atenção ao limite ou teto pessoal"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" />
                        </span>
                      )}
                      {isBest && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                          style={{ backgroundColor: palette.chipBg }}
                        >
                          Melhor
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Valores: fatura + limite livre */}
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <p
                        className="text-[11px]"
                        style={{ color: palette.mutedTextColor }}
                      >
                        Fatura de {formatStatementMonthPt(statementMonth)}
                      </p>
                      <p className="text-base font-extrabold tabular-nums">
                        <MoneyValue cents={summary.statementTotalCents} />
                      </p>
                    </div>
                    <div className="text-right">
                      <p
                        className="text-[11px]"
                        style={{ color: palette.mutedTextColor }}
                      >
                        Disponível
                      </p>
                      <p className="text-xs font-bold tabular-nums">
                        <MoneyValue cents={summary.availableLimitCents} />
                      </p>
                    </div>
                  </div>

                  {/* Barra de limite usado e disponível */}
                  <div className="space-y-1">
                    <AnimatedProgressBar
                      percent={pct}
                      ariaLabel={`Uso de limite do cartão ${raw.name}`}
                      trackClassName="h-2 bg-transparent"
                      trackStyle={{ backgroundColor: palette.trackBg }}
                      fillClassName="bg-transparent"
                      fillStyle={{
                        backgroundColor:
                          summary.limitAlertLevel === "exceeded_100"
                            ? "#FCA5A5"
                            : palette.fillColor,
                      }}
                    />
                    <div
                      className="flex items-center justify-between text-[10px] tabular-nums"
                      style={{ color: palette.mutedTextColor }}
                    >
                      <span>
                        Usado: <MoneyValue cents={summary.usedLimitCents} /> (
                        {summary.limitUsagePct}%)
                      </span>
                      <span>
                        Limite: <MoneyValue cents={raw.limit_cents} />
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
                        : "w-1.5 bg-[var(--border)]"
                    }`}
                  />
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Modal de detalhes ao tocar no cartão (mantém animação de saída suave) */}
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

      {/* Formulário único "+ Cartão" */}
      <CreditCardFormModal
        open={showNewCardModal}
        planId={planId}
        onClose={() => setShowNewCardModal(false)}
      />
    </section>
  );
}
