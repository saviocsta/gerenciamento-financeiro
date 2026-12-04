package com.saviocsta.meubolso

import com.saviocsta.meubolso.data.local.AccountEntity
import com.saviocsta.meubolso.data.local.CategoryEntity
import com.saviocsta.meubolso.data.local.CreditCardEntity
import com.saviocsta.meubolso.data.local.PayEventEntity
import com.saviocsta.meubolso.data.local.TransactionEntity
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.domain.finance.BankNotificationParser
import com.saviocsta.meubolso.domain.finance.CltAndExtrasEngine
import com.saviocsta.meubolso.domain.finance.CreditCardEngine
import com.saviocsta.meubolso.domain.finance.FORM_PAYMENT_METHODS
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.domain.finance.QuickEntryParser
import com.saviocsta.meubolso.domain.finance.validateTransactionForm
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FinanceEngineTest {

    private val nubankCard = CreditCardEntity(
        id = "card-nu",
        userId = "u1",
        planId = "p1",
        name = "Nubank",
        limitCents = 80000L,
        closingDay = 25,
        dueDay = 1,
        isActive = true,
    )

    private val nubankAccount = AccountEntity(
        id = "acc-nu",
        userId = "u1",
        planId = "p1",
        name = "Nubank",
        initialBalanceCents = 10201L, // R$ 102,01
        balanceDate = "2026-12-01",
        isActive = true,
    )

    @Test
    fun closingDay25DueDay1RulesIncludingExactClosingDayAndNextDay() {
        assertEquals("2027-01", CreditCardEngine.computeStatementMonth("2026-12-01", 25, 1))
        assertEquals("2027-01", CreditCardEngine.computeStatementMonth("2026-12-24", 25, 1))
        assertEquals("2027-01", CreditCardEngine.computeStatementMonth("2026-12-25", 25, 1, closingDayIncludesPurchase = true))
        assertEquals("2027-02", CreditCardEngine.computeStatementMonth("2026-12-25", 25, 1, closingDayIncludesPurchase = false))
        assertEquals("2027-02", CreditCardEngine.computeStatementMonth("2026-12-26", 25, 1))
        assertEquals(
            "Entra na fatura de jan/27 · fecha 25/12 · vence 01/01",
            CreditCardEngine.formatStatementEntryLabel("2027-01", 25, 1),
        )
    }

    @Test
    fun accountBalance10201WithNextPayIn2DaysGives51PerDayAndDeductsInCyclePending() {
        val payDec05 = listOf(
            PayEventEntity(
                id = "ev1",
                userId = "u1",
                planId = "p1",
                referenceMonth = "2026-12",
                eventType = "salary",
                label = "Salário CLT",
                scheduledDate = "2026-12-05",
                adjustedDate = "2026-12-05",
                amountCents = 68900L,
                status = "expected",
            ),
        )

        val base = AccountAndCycleEngine.resolvePlanBalanceBase(
            planInitialBalanceCents = 0L,
            planInitialBalanceDate = "2026-12-01",
            accounts = listOf(nubankAccount),
            transactions = emptyList(),
        )
        assertEquals(10201L, base.inAccountsTodayCents)
        assertEquals(10201L, base.initialBalanceCents)

        val cycleNoBills = AccountAndCycleEngine.calculatePayCycleSummary(
            initialBalanceCents = base.initialBalanceCents,
            initialBalanceDate = base.initialBalanceDate,
            referenceDate = "2026-12-03",
            schedules = emptyList(),
            manualEvents = payDec05,
            transactions = emptyList(),
            holidays = emptyList(),
        )
        assertEquals(2, cycleNoBills.remainingDays)
        assertEquals(10201L, cycleNoBills.remainingCents)
        assertEquals(5100L, cycleNoBills.availablePerDayCents)

        // Com pendência de R$ 42,01 em 04/12 -> sobra R$ 60,00 -> R$ 30,00/dia
        val cycleWithBill = AccountAndCycleEngine.calculatePayCycleSummary(
            initialBalanceCents = base.initialBalanceCents,
            initialBalanceDate = base.initialBalanceDate,
            referenceDate = "2026-12-03",
            schedules = emptyList(),
            manualEvents = payDec05,
            transactions = listOf(
                CreditCardEngine.BudgetTransaction(
                    id = "t1",
                    type = "expense",
                    amountCents = 4201L,
                    date = "2026-12-04",
                    status = "pending",
                ),
            ),
            holidays = emptyList(),
        )
        assertEquals(6000L, cycleWithBill.remainingCents)
        assertEquals(3000L, cycleWithBill.availablePerDayCents)
    }

    @Test
    fun cardCreditReducesStatementTotalAndReleasesLimit() {
        val txs = listOf(
            TransactionEntity(
                id = "t1",
                userId = "u1",
                planId = "p1",
                creditCardId = nubankCard.id,
                statementMonth = "2027-01",
                type = "expense",
                description = "Loja",
                amountCents = 15000L,
                date = "2026-12-02",
                status = "pending",
            ),
            TransactionEntity(
                id = "t2",
                userId = "u1",
                planId = "p1",
                creditCardId = nubankCard.id,
                statementMonth = "2027-01",
                type = "income",
                description = "Estorno",
                amountCents = 5000L,
                date = "2026-12-03",
                status = "paid",
                notes = CreditCardEngine.CARD_CREDIT_TAG,
            ),
        )
        val summary = CreditCardEngine.computeCardStatementSummary(
            card = nubankCard,
            statementMonth = "2027-01",
            transactions = txs,
            statements = emptyList(),
            referenceDateIso = "2026-12-03",
        )
        assertEquals(10000L, summary.statementTotalCents)
        assertEquals(10000L, summary.usedLimitCents)
        assertEquals(70000L, summary.availableLimitCents)
        assertTrue(CreditCardEngine.isNeutralForBudgetTotals(txs[1]))
        assertFalse(CreditCardEngine.isCardPurchaseTx(txs[1]))
    }

    @Test
    fun quickEntryAndBankNotificationParsersWorkOffline() {
        val cats = listOf(
            CategoryEntity(id = "c1", userId = "u1", planId = "p1", name = "Alimentação"),
            CategoryEntity(id = "c2", userId = "u1", planId = "p1", name = "Assinaturas"),
        )
        val parsed = QuickEntryParser.parse(
            rawInput = "Mercado 87,50 no Nubank",
            todayIso = "2026-12-03",
            categories = cats,
            creditCards = listOf(nubankCard),
            accounts = listOf(nubankAccount),
        )
        assertEquals(8750L, parsed.amountCents)
        assertEquals("Mercado", parsed.description)
        assertEquals("credit", parsed.paymentMethod)
        assertEquals(nubankCard.id, parsed.creditCardId)
        assertEquals("c1", parsed.categoryId)

        val notif = BankNotificationParser.parseNotification(
            packageName = "com.nu.production",
            title = "Compra aprovada",
            text = "Compra de R$ 42,90 aprovada em Padaria Central no cartão de crédito.",
        )
        assertNotNull(notif)
        assertEquals("Nubank", notif!!.bankLabel)
        assertEquals(4290L, notif.amountCents)
        assertEquals("credit", notif.paymentMethod)
        assertEquals("expense", notif.type)
    }

    @Test
    fun cltCalculatorBestCardAndOfxImportWorkCorrectly() {
        val clt = CltAndExtrasEngine.calculateCltNet(
            grossCents = 400_000L, // R$ 4.000,00
            dependents = 0,
            otherDiscountsCents = 10_000L,
            isBiweekly = true,
            q1Percentage = 40,
        )
        assertTrue(clt.inssCents > 0L)
        assertTrue(clt.netMonthlyCents in 300_000L..390_000L)
        assertEquals(clt.netMonthlyCents, clt.q1NetCents + clt.q2NetCents)

        val otherCard = nubankCard.copy(id = "card-2", name = "PicPay", closingDay = 10, dueDay = 17)
        val best = CltAndExtrasEngine.computeBestCardToday(listOf(nubankCard, otherCard), "2026-12-11")
        assertNotNull(best)
        assertEquals("PicPay", best!!.card.name)

        val ofx = """
            <OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
            <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261202<TRNAMT>-87.50<MEMO>Supermercado Extra</STMTTRN>
            <STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261203<TRNAMT>250.00<MEMO>Pix Recebido</STMTTRN>
            </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>
        """.trimIndent()
        val imported = CltAndExtrasEngine.parseImportedFileContent(ofx, "2026-12-03")
        assertEquals(2, imported.size)
        assertEquals(8750L, imported[0].amountCents)
        assertEquals("expense", imported[0].type)
        assertEquals(25000L, imported[1].amountCents)
        assertEquals("income", imported[1].type)
    }

    @Test
    fun transactionFormValidationAndBrDateFormattingWorkCorrectly() {
        assertEquals("03/12/2026", MoneyAndDates.formatBrDateInput("03122026"))
        assertEquals("2026-12-03", MoneyAndDates.parseBrDateToIso("03/12/2026"))
        assertNull(MoneyAndDates.parseBrDateToIso("31/02/2026"))

        assertTrue(FORM_PAYMENT_METHODS.none { it.first == "pix_credit" })

        val invalid = validateTransactionForm(
            amountText = "",
            description = " ",
            dateBr = "31/02/2026",
            usesCard = true,
            selectedCardId = null,
            isInstallment = true,
            installmentsText = "1",
            isSubscription = true,
            billingDayText = "35",
        )
        assertFalse(invalid.isValid)
        assertNotNull(invalid.amountError)
        assertNotNull(invalid.descriptionError)
        assertNotNull(invalid.dateError)
        assertNotNull(invalid.cardError)
        assertNotNull(invalid.installmentError)
        assertNotNull(invalid.billingDayError)

        val valid = validateTransactionForm(
            amountText = "87,50",
            description = "Supermercado",
            dateBr = "03/12/2026",
            usesCard = true,
            selectedCardId = "card-nu",
            isInstallment = true,
            installmentsText = "3",
            isSubscription = false,
            billingDayText = "",
        )
        assertTrue(valid.isValid)
        assertEquals(8750L, valid.parsedAmountCents)
        assertEquals("2026-12-03", valid.parsedDateIso)
        assertTrue(MoneyAndDates.formatBrl(8750L, hideValues = true).contains("••"))
    }

    @Test
    fun newAccountInFreshPlanReflectsImmediatelyInCurrentBalance() {
        val base = AccountAndCycleEngine.resolvePlanBalanceBase(
            planInitialBalanceCents = 0L,
            planInitialBalanceDate = "2026-12-03",
            accounts = listOf(nubankAccount),
            transactions = emptyList(),
        )
        assertTrue(base.usesAccounts)
        assertEquals(10201L, base.inAccountsTodayCents)
        assertEquals(1, base.accountsOverview.summaries.size)
        assertEquals("Nubank", base.accountsOverview.summaries.first().account.name)
    }

    @Test
    fun compactDateConversionAndOfflineAiGuardWorkAsExpected() {
        assertEquals("03/12/2026", MoneyAndDates.formatIsoBr("2026-12-03"))
        assertEquals("2026-12-03", MoneyAndDates.parseBrDateToIso("03/12/2026"))
        assertNull(MoneyAndDates.parseBrDateToIso("31/02/2026"))
        assertEquals("2026-02-28", MoneyAndDates.clampDate(2026, 2, 31))
        assertTrue(com.saviocsta.meubolso.ui.MainViewModel.AI_OFFLINE_UNAVAILABLE_MESSAGE.contains("sem internet", ignoreCase = true))
    }
}
