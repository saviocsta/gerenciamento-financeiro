import { describe, expect, it } from "vitest";
import {
  buildScheduledReminders,
  toSaoPauloTimestampMs,
  type BillReminderInput,
  type CardStatementReminderInput,
} from "@/lib/reminders/scheduler";

describe("Fase 3 — Lembretes locais de contas e faturas (#14)", () => {
  const nowMs = toSaoPauloTimestampMs("2026-12-01", "08:00");

  const bills: BillReminderInput[] = [
    {
      id: "bill-pending",
      description: "Energia elétrica",
      amountCents: 18500,
      dueDateIso: "2026-12-05",
      status: "pending",
    },
    {
      id: "bill-paid",
      description: "Internet fibra",
      amountCents: 11990,
      dueDateIso: "2026-12-06",
      status: "paid", // já paga -> deve ser cancelada/ignorada!
    },
  ];

  const cardStatements: CardStatementReminderInput[] = [
    {
      cardId: "card-nu",
      cardName: "Nubank",
      statementMonth: "2026-12",
      dueDateIso: "2026-12-10",
      pendingCents: 95000,
      statementStatus: "closed",
    },
    {
      cardId: "card-inter",
      cardName: "Inter",
      statementMonth: "2026-12",
      dueDateIso: "2026-12-12",
      pendingCents: 0,
      statementStatus: "paid", // fatura paga -> deve ser cancelada/ignorada!
    },
  ];

  it("não agenda nada quando lembretes estão desativados", () => {
    const items = buildScheduledReminders({
      bills,
      cardStatements,
      preferences: { enabled: false, leadDays: 1, timeHHMM: "09:00" },
      nowMs,
    });
    expect(items).toEqual([]);
  });

  it("agenda contas pendentes e faturas em aberto respeitando antecedência e horário, cancelando pagas", () => {
    const items = buildScheduledReminders({
      bills,
      cardStatements,
      preferences: { enabled: true, leadDays: 2, timeHHMM: "10:30" },
      nowMs,
    });

    expect(items).toHaveLength(2);
    // Energia vence 05/12 -> 2 dias antes = 03/12 às 10:30 America/Sao_Paulo
    expect(items[0]?.title).toContain("Energia elétrica");
    expect(items[0]?.triggerAtMs).toBe(
      toSaoPauloTimestampMs("2026-12-03", "10:30"),
    );
    expect(items[0]?.body).toContain("vence em 2 dias");

    // Fatura Nubank vence 10/12 -> 2 dias antes = 08/12 às 10:30 America/Sao_Paulo
    expect(items[1]?.title).toBe("Fatura Nubank");
    expect(items[1]?.triggerAtMs).toBe(
      toSaoPauloTimestampMs("2026-12-08", "10:30"),
    );

    // Garante que conta paga e fatura paga NÃO foram agendadas
    expect(items.some((i) => i.title.includes("Internet"))).toBe(false);
    expect(items.some((i) => i.title.includes("Inter"))).toBe(false);
  });

  it("não agenda avisos cuja data/hora de disparo já passou", () => {
    const lateNowMs = toSaoPauloTimestampMs("2026-12-04", "15:00");
    const items = buildScheduledReminders({
      bills,
      cardStatements,
      preferences: { enabled: true, leadDays: 1, timeHHMM: "09:00" },
      nowMs: lateNowMs,
    });
    // Energia (04/12 09:00) já passou; só sobra Nubank (09/12 09:00)
    expect(items).toHaveLength(1);
    expect(items[0]?.title).toBe("Fatura Nubank");
  });
});
