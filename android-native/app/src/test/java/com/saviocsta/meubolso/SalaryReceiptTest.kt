package com.saviocsta.meubolso

import com.saviocsta.meubolso.data.local.PayEventEntity
import com.saviocsta.meubolso.data.local.PayScheduleEntity
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.domain.finance.SalaryReceipt
import org.junit.Assert.assertEquals
import org.junit.Test

class SalaryReceiptTest {

    private val schedule = PayScheduleEntity(
        id = "s1", userId = "u1", planId = "p1", name = "Salário",
        frequency = "biweekly", ruleType = "fixed_day", dayValue = 7, secondDayValue = 21,
        defaultAmountCents = 200000L, q1NetCents = 80000L, q2NetCents = 120000L,
        effectiveFrom = "2026-01-01",
    )

    private fun received(startsNewCycle: Boolean) = PayEventEntity(
        id = "r1", userId = "u1", planId = "p1", payScheduleId = "s1",
        referenceMonth = "2026-12", eventType = "salary", label = "Salário (1ª quinzena)",
        scheduledDate = "2026-12-07", adjustedDate = "2026-12-04", amountCents = 81000L,
        status = "received", notes = SalaryReceipt("q1", startsNewCycle, 80000L).encode(),
    )

    private fun cycle(events: List<PayEventEntity>) = AccountAndCycleEngine.calculatePayCycleSummary(
        initialBalanceCents = 10000L, initialBalanceDate = "2026-12-01", referenceDate = "2026-12-04",
        schedules = listOf(schedule), manualEvents = events, transactions = emptyList(), holidays = emptyList(),
    )

    @Test
    fun receiptReplacesOnlyThatPaymentAndKeepsNextMonth() {
        val events = AccountAndCycleEngine.buildEffectivePayEvents(
            listOf(schedule), listOf(received(true)), listOf("2026-12", "2027-01"), emptyList(),
        )
        val december = events.filter { it.referenceMonth == "2026-12" }
        assertEquals(listOf("r1", "auto:s1:2026-12:q2"), december.map { it.id })
        assertEquals(201000L, december.sumOf { it.amountCents })
        assertEquals(2, events.count { it.referenceMonth == "2027-01" })
    }

    @Test
    fun earlyReceiptCanStartNewCycle() {
        val summary = cycle(listOf(received(true)))
        assertEquals("2026-12-04", summary.cycleStartDate)
        assertEquals(91000L, summary.remainingCents)
    }

    @Test
    fun earlyReceiptCanStayInCurrentCycle() {
        val summary = cycle(listOf(received(false)))
        assertEquals("2026-12-07", summary.nextPayDate)
        assertEquals(91000L, summary.remainingCents)
    }

    @Test
    fun notesRoundTripAndEventKeys() {
        val receipt = SalaryReceipt("q2", false, 123L)
        assertEquals(receipt, SalaryReceipt.parse(receipt.encode()))
        assertEquals(null, SalaryReceipt.parse("anotação comum"))
        assertEquals("q1", SalaryReceipt.keyForEventId("auto:s1:2026-12:q1"))
        assertEquals("m", SalaryReceipt.keyForEventId("auto:s1:2026-12"))
        assertEquals("manual", SalaryReceipt.keyForEventId("abc"))
    }
}
