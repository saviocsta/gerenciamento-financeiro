package com.saviocsta.meubolso.domain.finance

import com.saviocsta.meubolso.data.local.CreditCardEntity
import com.saviocsta.meubolso.data.local.CreditCardStatementEntity
import com.saviocsta.meubolso.data.local.TransactionEntity

object CreditCardEngine {
    const val MANUAL_STATEMENT_TAG = "[fatura-manual]"
    const val SUBSCRIPTION_TAG = "[assinatura]"
    const val INCLUDED_IN_STATEMENT_TAG = "[incluida-na-fatura]"
    const val PIX_CREDIT_TAG = "[pix-no-credito]"
    const val CARD_CREDIT_TAG = "[estorno-cartao]"

    /**
     * Regra do dia exato de fechamento:
     * true (padrão) -> compra no dia do fechamento (day <= closingDay) entra na fatura que fecha nesse dia;
     *                  a partir do dia seguinte (day > closingDay) vai para a próxima fatura.
     * false -> compra no dia do fechamento (day >= closingDay) já entra na próxima fatura.
     */
    const val DEFAULT_CLOSING_DAY_INCLUDES_PURCHASE = true

    fun isManualStatement(notes: String?): Boolean = notes?.contains(MANUAL_STATEMENT_TAG) == true
    fun isSubscription(notes: String?): Boolean = notes?.contains(SUBSCRIPTION_TAG) == true
    fun isIncludedInManual(notes: String?): Boolean = notes?.contains(INCLUDED_IN_STATEMENT_TAG) == true
    fun isPixCredit(notes: String?): Boolean = notes?.contains(PIX_CREDIT_TAG) == true
    fun isCardCredit(notes: String?): Boolean = notes?.contains(CARD_CREDIT_TAG) == true

    fun stripMetaTags(notes: String?): String {
        if (notes.isNullOrBlank()) return ""
        return notes
            .replace(MANUAL_STATEMENT_TAG, "")
            .replace(SUBSCRIPTION_TAG, "")
            .replace(INCLUDED_IN_STATEMENT_TAG, "")
            .replace(PIX_CREDIT_TAG, "")
            .replace(CARD_CREDIT_TAG, "")
            .replace(Regex("\\s{2,}"), " ")
            .trim()
    }

    fun isCardPurchaseTx(tx: TransactionEntity): Boolean {
        if (tx.creditCardId.isNullOrBlank()) return false
        if (tx.type != "expense") return false
        if (!tx.statementPaymentId.isNullOrBlank()) return false
        if (isManualStatement(tx.notes)) return false
        return true
    }

    fun isNeutralForBudgetTotals(tx: TransactionEntity): Boolean {
        return !tx.transferGroupId.isNullOrBlank() ||
            !tx.statementPaymentId.isNullOrBlank() ||
            isIncludedInManual(tx.notes) ||
            isCardCredit(tx.notes)
    }

    fun computeStatementMonth(
        purchaseDateIso: String,
        closingDay: Int,
        dueDay: Int? = null,
        closingDayIncludesPurchase: Boolean = DEFAULT_CLOSING_DAY_INCLUDES_PURCHASE,
    ): String {
        val dt = MoneyAndDates.parseIso(purchaseDateIso)
        val purchaseYm = "%04d-%02d".format(dt.year, dt.monthValue)
        val goesToNextClosing = if (closingDayIncludesPurchase) {
            dt.dayOfMonth > closingDay
        } else {
            dt.dayOfMonth >= closingDay
        }
        val closingYm = if (goesToNextClosing) {
            MoneyAndDates.addYearMonths(purchaseYm, 1)
        } else {
            purchaseYm
        }
        return if (dueDay != null && dueDay < closingDay) {
            MoneyAndDates.addYearMonths(closingYm, 1)
        } else {
            closingYm
        }
    }

    data class StatementDates(
        val closingDateIso: String,
        val dueDateIso: String,
    )

    fun computeDueDateIso(statementMonth: String, dueDay: Int): String {
        val parts = statementMonth.split("-")
        val year = parts[0].toInt()
        val month = parts[1].toInt()
        return MoneyAndDates.clampDate(year, month, dueDay)
    }

    fun getStatementDates(statementMonth: String, closingDay: Int, dueDay: Int): StatementDates {
        val parts = statementMonth.split("-")
        val year = parts[0].toInt()
        val month = parts[1].toInt()
        val dueDateIso = MoneyAndDates.clampDate(year, month, dueDay)
        val closingDateIso = if (dueDay < closingDay) {
            val prevYm = MoneyAndDates.addYearMonths(statementMonth, -1)
            val prevParts = prevYm.split("-")
            MoneyAndDates.clampDate(prevParts[0].toInt(), prevParts[1].toInt(), closingDay)
        } else {
            MoneyAndDates.clampDate(year, month, closingDay)
        }
        return StatementDates(closingDateIso = closingDateIso, dueDateIso = dueDateIso)
    }

    fun formatStatementEntryLabel(statementMonth: String, closingDay: Int, dueDay: Int): String {
        val dates = getStatementDates(statementMonth, closingDay, dueDay)
        val ymPt = MoneyAndDates.formatYearMonthPt(statementMonth)
        return "Entra na fatura de $ymPt · fecha ${MoneyAndDates.formatShortDayMonth(dates.closingDateIso)} · vence ${MoneyAndDates.formatShortDayMonth(dates.dueDateIso)}"
    }

    fun resolveTransactionStatementMonth(tx: TransactionEntity, card: CreditCardEntity): String {
        val saved = tx.statementMonth
        if (!saved.isNullOrBlank() && Regex("^\\d{4}-\\d{2}$").matches(saved)) {
            return saved
        }
        if (isManualStatement(tx.notes)) {
            return tx.date.take(7)
        }
        return computeStatementMonth(tx.date, card.closingDay, card.dueDay)
    }

    data class CardStatementSummary(
        val card: CreditCardEntity,
        val statementMonth: String,
        val closingDateIso: String,
        val dueDateIso: String,
        val statementStatus: String, // "open" | "closed" | "paid" | "overdue"
        val statementTotalCents: Long,
        val statementPaidCents: Long,
        val statementPendingCents: Long,
        val usedLimitCents: Long,
        val availableLimitCents: Long,
        val limitUsagePct: Int,
        val transactionCount: Int,
    )

    fun computeCardStatementSummary(
        card: CreditCardEntity,
        statementMonth: String,
        transactions: List<TransactionEntity>,
        statements: List<CreditCardStatementEntity>,
        referenceDateIso: String,
    ): CardStatementSummary {
        val dates = getStatementDates(statementMonth, card.closingDay, card.dueDay)
        val stmtByMonth = statements
            .filter { it.creditCardId == card.id }
            .associateBy { it.statementMonth }

        val pendingByMonth = mutableMapOf<String, Long>()
        val creditByMonth = mutableMapOf<String, Long>()
        var statementTotalCents = 0L
        var statementCreditsCents = 0L
        var statementTxPaidCents = 0L
        var txCount = 0

        for (tx in transactions) {
            if (tx.deletedAt != null) continue
            if (tx.creditCardId != card.id) continue
            if (!tx.statementPaymentId.isNullOrBlank()) continue

            if (isCardCredit(tx.notes)) {
                val ym = resolveTransactionStatementMonth(tx, card)
                creditByMonth[ym] = (creditByMonth[ym] ?: 0L) + tx.amountCents
                if (ym == statementMonth) {
                    txCount += 1
                    statementCreditsCents += tx.amountCents
                }
                continue
            }

            if (tx.type != "expense") continue
            val ym = resolveTransactionStatementMonth(tx, card)
            if (ym == statementMonth) txCount += 1
            if (isIncludedInManual(tx.notes)) continue

            val isFutureSub = isSubscription(tx.notes) && tx.status == "pending" && tx.date > referenceDateIso
            if (isFutureSub) {
                if (ym == statementMonth) {
                    statementTotalCents += tx.amountCents
                }
                continue
            }

            if (tx.status == "pending") {
                pendingByMonth[ym] = (pendingByMonth[ym] ?: 0L) + tx.amountCents
            }
            if (ym == statementMonth) {
                statementTotalCents += tx.amountCents
                if (tx.status == "paid") statementTxPaidCents += tx.amountCents
            }
        }

        statementTotalCents = (statementTotalCents - statementCreditsCents).coerceAtLeast(0L)

        var usedLimitCents = 0L
        for ((ym, pending) in pendingByMonth) {
            val recPaid = (stmtByMonth[ym]?.paidAmountCents ?: 0L).coerceAtLeast(0L)
            val credits = creditByMonth[ym] ?: 0L
            usedLimitCents += (pending - credits - recPaid).coerceAtLeast(0L)
        }

        val currentRec = stmtByMonth[statementMonth]
        val paidCents = maxOf(statementTxPaidCents, currentRec?.paidAmountCents ?: 0L)
            .coerceAtMost(statementTotalCents)
        val pendingCents = (statementTotalCents - paidCents).coerceAtLeast(0L)

        val status = when {
            currentRec?.status == "paid" || (statementTotalCents > 0L && pendingCents == 0L) -> "paid"
            statementTotalCents > 0L && referenceDateIso > dates.dueDateIso -> "overdue"
            referenceDateIso > dates.closingDateIso -> "closed"
            else -> "open"
        }

        val availableLimitCents = card.limitCents - usedLimitCents
        val usagePct = if (card.limitCents > 0L) ((usedLimitCents * 100L) / card.limitCents).toInt() else 0

        return CardStatementSummary(
            card = card,
            statementMonth = statementMonth,
            closingDateIso = dates.closingDateIso,
            dueDateIso = dates.dueDateIso,
            statementStatus = status,
            statementTotalCents = statementTotalCents,
            statementPaidCents = paidCents,
            statementPendingCents = pendingCents,
            usedLimitCents = usedLimitCents,
            availableLimitCents = availableLimitCents,
            limitUsagePct = usagePct,
            transactionCount = txCount,
        )
    }

    data class CardStatementBillEntry(
        val id: String,
        val cardId: String,
        val cardName: String,
        val cardColor: String,
        val statementMonth: String,
        val closingDateIso: String,
        val dueDateIso: String,
        val description: String,
        val totalCents: Long,
        val paidCents: Long,
        val pendingCents: Long,
        val status: String, // "paid" | "pending"
        val statementStatus: String,
        val transactionCount: Int,
    )

    fun buildCardStatementBills(
        cards: List<CreditCardEntity>,
        transactions: List<TransactionEntity>,
        statements: List<CreditCardStatementEntity>,
        referenceDateIso: String,
    ): List<CardStatementBillEntry> {
        if (cards.isEmpty()) return emptyList()
        val cardById = cards.associateBy { it.id }
        val monthsByCard = mutableMapOf<String, MutableSet<String>>()

        for (tx in transactions) {
            if (tx.deletedAt != null || tx.type != "expense" || !tx.statementPaymentId.isNullOrBlank()) continue
            val cid = tx.creditCardId ?: continue
            val card = cardById[cid] ?: continue
            val ym = resolveTransactionStatementMonth(tx, card)
            monthsByCard.getOrPut(cid) { mutableSetOf() }.add(ym)
        }
        for (st in statements) {
            if (st.creditCardId in cardById) {
                monthsByCard.getOrPut(st.creditCardId) { mutableSetOf() }.add(st.statementMonth)
            }
        }

        val bills = mutableListOf<CardStatementBillEntry>()
        for (card in cards) {
            val months = monthsByCard[card.id]?.sorted() ?: continue
            for (ym in months) {
                val summary = computeCardStatementSummary(card, ym, transactions, statements, referenceDateIso)
                if (summary.statementTotalCents <= 0L) continue
                bills.add(
                    CardStatementBillEntry(
                        id = "card-statement:${card.id}:$ym",
                        cardId = card.id,
                        cardName = card.name,
                        cardColor = card.color,
                        statementMonth = ym,
                        closingDateIso = summary.closingDateIso,
                        dueDateIso = summary.dueDateIso,
                        description = "Fatura ${card.name} (${MoneyAndDates.formatYearMonthPt(ym)})",
                        totalCents = summary.statementTotalCents,
                        paidCents = summary.statementPaidCents,
                        pendingCents = summary.statementPendingCents,
                        status = if (summary.statementPendingCents <= 0L) "paid" else "pending",
                        statementStatus = summary.statementStatus,
                        transactionCount = summary.transactionCount,
                    ),
                )
            }
        }
        return bills.sortedWith(compareBy({ it.dueDateIso }, { it.cardName }))
    }

    data class BudgetTransaction(
        val id: String,
        val type: String, // "income" | "expense" | "savings"
        val amountCents: Long,
        val date: String,
        val status: String,
        val isCltPayrollLoan: Boolean = false,
        val isNeutral: Boolean = false,
    )

    data class BudgetTransactionsBundle(
        val budgetTransactions: List<BudgetTransaction>,
        val statementBills: List<CardStatementBillEntry>,
    )

    fun buildBudgetTransactionsWithCardStatements(
        cards: List<CreditCardEntity>,
        transactions: List<TransactionEntity>,
        statements: List<CreditCardStatementEntity>,
        referenceDateIso: String,
    ): BudgetTransactionsBundle {
        val cardIds = cards.map { it.id }.toSet()
        val bills = buildCardStatementBills(cards, transactions, statements, referenceDateIso)
        val nonCard = transactions.mapNotNull { tx ->
            if (tx.deletedAt != null) return@mapNotNull null
            if (tx.type == "expense" && tx.creditCardId != null && tx.creditCardId in cardIds) {
                return@mapNotNull null
            }
            BudgetTransaction(
                id = tx.id,
                type = tx.type,
                amountCents = tx.amountCents,
                date = tx.date,
                status = tx.status,
                isCltPayrollLoan = tx.isCltPayrollLoan,
                isNeutral = isNeutralForBudgetTotals(tx),
            )
        }
        val billTxs = bills.map { b ->
            BudgetTransaction(
                id = b.id,
                type = "expense",
                amountCents = b.totalCents,
                date = b.dueDateIso,
                status = b.status,
                isCltPayrollLoan = false,
                isNeutral = false,
            )
        }
        return BudgetTransactionsBundle(
            budgetTransactions = nonCard + billTxs,
            statementBills = bills,
        )
    }
}
