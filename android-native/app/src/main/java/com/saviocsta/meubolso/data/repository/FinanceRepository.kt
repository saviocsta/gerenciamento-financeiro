package com.saviocsta.meubolso.data.repository

import com.saviocsta.meubolso.core.auth.SessionManager
import com.saviocsta.meubolso.data.local.AccountEntity
import com.saviocsta.meubolso.data.local.BankNotificationDraftEntity
import com.saviocsta.meubolso.data.local.CategoryEntity
import com.saviocsta.meubolso.data.local.CreditCardEntity
import com.saviocsta.meubolso.data.local.CreditCardStatementEntity
import com.saviocsta.meubolso.data.local.MeuBolsoDao
import com.saviocsta.meubolso.data.local.PayEventEntity
import com.saviocsta.meubolso.data.local.TransactionEntity
import com.saviocsta.meubolso.data.remote.AccountDto
import com.saviocsta.meubolso.data.remote.CategoryDto
import com.saviocsta.meubolso.data.remote.CreditCardDto
import com.saviocsta.meubolso.data.remote.CreditCardStatementDto
import com.saviocsta.meubolso.data.remote.PayEventDto
import com.saviocsta.meubolso.data.remote.SupabaseClient
import com.saviocsta.meubolso.data.remote.TransactionDto
import com.saviocsta.meubolso.data.remote.toDto
import com.saviocsta.meubolso.data.sync.SyncEngine
import com.saviocsta.meubolso.domain.finance.CreditCardEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import java.util.UUID

class FinanceRepository(
    val dao: MeuBolsoDao,
    private val syncEngine: SyncEngine,
    private val supabase: SupabaseClient,
    private val sessionManager: SessionManager,
) {
    private val json get() = supabase.json

    private fun currentUserId(): String? = sessionManager.session.value?.userId

    suspend fun saveTransactionOfflineFirst(
        planId: String,
        existingId: String? = null,
        type: String,
        description: String,
        amountCents: Long,
        date: String,
        status: String,
        paymentMethod: String,
        categoryId: String?,
        accountId: String?,
        creditCardId: String?,
        isSubscription: Boolean,
        subscriptionBillingDay: Int?,
        occurrences: Int = 1,
        notes: String = "",
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val usesCard = type == "expense" && (paymentMethod == "credit" || paymentMethod == "pix_credit")
        val effectiveCardId = if (usesCard) creditCardId else null
        val effectiveAccountId = if (usesCard) null else accountId
        val dbPm = when {
            usesCard -> "credit"
            paymentMethod == "pix_credit" -> "pix"
            else -> paymentMethod
        }

        // Garante categoria "Assinaturas" automática quando for assinatura sem categoria escolhida
        var resolvedCategoryId = categoryId?.takeIf { it.isNotBlank() }
        if (type == "expense" && isSubscription && resolvedCategoryId == null) {
            val cats = dao.getCategoriesOnce(planId)
            val existingSub = cats.firstOrNull {
                MoneyAndDates.stripAccents(it.name).contains("assinatura")
            }
            if (existingSub != null) {
                resolvedCategoryId = existingSub.id
            } else {
                val newCat = CategoryEntity(
                    id = UUID.randomUUID().toString(),
                    userId = userId,
                    planId = planId,
                    name = "Assinaturas",
                    kind = "expense",
                    color = "#3FB6A0",
                    icon = "repeat",
                    sortOrder = cats.size,
                )
                dao.upsertCategory(newCat)
                syncEngine.enqueueOperation(
                    tableName = "categories",
                    recordId = newCat.id,
                    operation = "upsert",
                    payloadJson = json.encodeToString(CategoryDto.serializer(), newCat.toDto()),
                )
                resolvedCategoryId = newCat.id
            }
        }

        val card = effectiveCardId?.let { cid ->
            dao.getCreditCardsOnce(planId).firstOrNull { it.id == cid }
        }

        val cleanNotes = CreditCardEngine.stripMetaTags(notes)
        val tags = buildList {
            if (usesCard && paymentMethod == "pix_credit") add(CreditCardEngine.PIX_CREDIT_TAG)
            if (type == "expense" && isSubscription) add(CreditCardEngine.SUBSCRIPTION_TAG)
        }
        val finalNotes = (tags + listOf(cleanNotes)).filter { it.isNotBlank() }.joinToString(" ").take(500)

        val totalCount = if (existingId == null && isSubscription) {
            occurrences.coerceIn(2, 24)
        } else {
            1
        }

        val baseDate = if (isSubscription && subscriptionBillingDay != null) {
            val parsed = MoneyAndDates.parseIso(date)
            MoneyAndDates.clampDate(parsed.year, parsed.monthValue, subscriptionBillingDay)
        } else {
            date
        }

        for (i in 0 until totalCount) {
            val occDate = if (i == 0) {
                baseDate
            } else {
                val ym = MoneyAndDates.addYearMonths(baseDate.take(7), i)
                val parts = ym.split("-")
                val day = subscriptionBillingDay ?: MoneyAndDates.parseIso(baseDate).dayOfMonth
                MoneyAndDates.clampDate(parts[0].toInt(), parts[1].toInt(), day)
            }
            val stmtMonth = if (card != null) {
                CreditCardEngine.computeStatementMonth(occDate, card.closingDay, card.dueDay)
            } else {
                null
            }
            val rowStatus = when {
                usesCard -> "pending"
                i == 0 -> status
                else -> "pending"
            }

            val id = if (i == 0 && !existingId.isNullOrBlank()) existingId else UUID.randomUUID().toString()
            val entity = TransactionEntity(
                id = id,
                userId = userId,
                planId = planId,
                categoryId = resolvedCategoryId,
                accountId = effectiveAccountId,
                creditCardId = effectiveCardId,
                installmentNumber = null,
                installmentTotal = null,
                statementMonth = stmtMonth,
                paymentMethod = dbPm,
                type = type,
                description = description.trim(),
                amountCents = amountCents,
                date = occDate,
                status = rowStatus,
                notes = finalNotes,
            )
            dao.upsertTransaction(entity)
            syncEngine.enqueueOperation(
                tableName = "transactions",
                recordId = entity.id,
                operation = "upsert",
                payloadJson = json.encodeToString(TransactionDto.serializer(), entity.toDto()),
            )
        }

        return Result.success(
            if (totalCount > 1) "Assinatura salva ($totalCount meses previstos)." else "Lançamento salvo.",
        )
    }

    suspend fun toggleTransactionStatus(txId: String): Result<Unit> {
        val tx = dao.getTransactionById(txId) ?: return Result.failure(IllegalStateException("Não encontrado."))
        if (CreditCardEngine.isCardPurchaseTx(tx)) {
            return Result.failure(IllegalStateException("Compras no cartão são pagas na fatura."))
        }
        val nextStatus = if (tx.status == "paid") "pending" else "paid"
        dao.updateTransactionStatus(txId, nextStatus)
        val patchJson = buildJsonObject { put("status", nextStatus) }.toString()
        syncEngine.enqueueOperation("transactions", txId, "update", patchJson)
        return Result.success(Unit)
    }

    suspend fun deleteTransaction(txId: String): Result<Unit> {
        val deletedAt = Instant.now().toString()
        dao.softDeleteTransaction(txId, deletedAt)
        val patchJson = buildJsonObject { put("deleted_at", deletedAt) }.toString()
        syncEngine.enqueueOperation("transactions", txId, "update", patchJson)
        return Result.success(Unit)
    }

    suspend fun saveAccount(
        planId: String,
        existingId: String? = null,
        name: String,
        initialBalanceCents: Long,
        balanceDate: String,
        color: String = "#3FB6A0",
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val entity = AccountEntity(
            id = existingId ?: UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            name = name.trim(),
            color = color,
            initialBalanceCents = initialBalanceCents,
            balanceDate = balanceDate,
            isActive = true,
        )
        dao.upsertAccount(entity)
        syncEngine.enqueueOperation(
            tableName = "accounts",
            recordId = entity.id,
            operation = "upsert",
            payloadJson = json.encodeToString(AccountDto.serializer(), entity.toDto()),
        )
        return Result.success("Conta salva.")
    }

    suspend fun saveCreditCard(
        planId: String,
        existingId: String? = null,
        name: String,
        limitCents: Long,
        closingDay: Int,
        dueDay: Int,
        color: String = "#8B5CF6",
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val entity = CreditCardEntity(
            id = existingId ?: UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            name = name.trim(),
            color = color,
            limitCents = limitCents,
            closingDay = closingDay.coerceIn(1, 31),
            dueDay = dueDay.coerceIn(1, 31),
            isActive = true,
        )
        dao.upsertCreditCard(entity)
        syncEngine.enqueueOperation(
            tableName = "credit_cards",
            recordId = entity.id,
            operation = "upsert",
            payloadJson = json.encodeToString(CreditCardDto.serializer(), entity.toDto()),
        )
        return Result.success("Cartão salvo.")
    }

    suspend fun payCardStatement(
        planId: String,
        card: CreditCardEntity,
        statementMonth: String,
        paidAmountCents: Long,
        paidAccountId: String?,
        todayIso: String,
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val existing = dao.getStatementsOnce(planId).firstOrNull {
            it.creditCardId == card.id && it.statementMonth == statementMonth
        }
        val txs = dao.getActiveTransactionsOnce(planId)
        val summary = CreditCardEngine.computeCardStatementSummary(
            card = card,
            statementMonth = statementMonth,
            transactions = txs,
            statements = dao.getStatementsOnce(planId),
            referenceDateIso = todayIso,
        )
        val totalPaid = (existing?.paidAmountCents ?: 0L) + paidAmountCents
        val fullyPaid = totalPaid >= summary.statementTotalCents

        val stmt = CreditCardStatementEntity(
            id = existing?.id ?: UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            creditCardId = card.id,
            statementMonth = statementMonth,
            status = if (fullyPaid) "paid" else "closed",
            paidAmountCents = totalPaid,
            paidAt = todayIso,
            paidAccountId = paidAccountId,
        )
        dao.upsertStatement(stmt)
        syncEngine.enqueueOperation(
            tableName = "credit_card_statements",
            recordId = stmt.id,
            operation = "upsert",
            payloadJson = json.encodeToString(CreditCardStatementDto.serializer(), stmt.toDto()),
        )

        if (fullyPaid) {
            for (tx in txs) {
                if (tx.creditCardId == card.id && tx.type == "expense" && tx.statementPaymentId == null) {
                    val ym = CreditCardEngine.resolveTransactionStatementMonth(tx, card)
                    if (ym == statementMonth && tx.status != "paid") {
                        dao.updateTransactionStatus(tx.id, "paid")
                        syncEngine.enqueueOperation(
                            "transactions",
                            tx.id,
                            "update",
                            buildJsonObject { put("status", "paid") }.toString(),
                        )
                    }
                }
            }
        }

        if (!paidAccountId.isNullOrBlank()) {
            val payTx = TransactionEntity(
                id = UUID.randomUUID().toString(),
                userId = userId,
                planId = planId,
                accountId = paidAccountId,
                creditCardId = card.id,
                statementMonth = statementMonth,
                statementPaymentId = stmt.id,
                paymentMethod = "debit",
                type = "expense",
                description = "Pagamento fatura ${card.name} (${MoneyAndDates.formatYearMonthPt(statementMonth)})",
                amountCents = paidAmountCents,
                date = todayIso,
                status = "paid",
                notes = "Pagamento de fatura registrado sem duplicar despesas.",
            )
            dao.upsertTransaction(payTx)
            syncEngine.enqueueOperation(
                tableName = "transactions",
                recordId = payTx.id,
                operation = "upsert",
                payloadJson = json.encodeToString(TransactionDto.serializer(), payTx.toDto()),
            )
        }

        return Result.success(
            if (fullyPaid) "Fatura marcada como paga." else "Pagamento parcial registrado.",
        )
    }

    suspend fun saveCardCredit(
        planId: String,
        card: CreditCardEntity,
        statementMonth: String,
        description: String,
        amountCents: Long,
        todayIso: String,
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val tx = TransactionEntity(
            id = UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            creditCardId = card.id,
            statementMonth = statementMonth,
            paymentMethod = "credit",
            type = "income",
            description = description.ifBlank { "Estorno na fatura" },
            amountCents = amountCents,
            date = todayIso,
            status = "paid",
            notes = CreditCardEngine.CARD_CREDIT_TAG,
        )
        dao.upsertTransaction(tx)
        syncEngine.enqueueOperation(
            tableName = "transactions",
            recordId = tx.id,
            operation = "upsert",
            payloadJson = json.encodeToString(TransactionDto.serializer(), tx.toDto()),
        )
        return Result.success("Estorno aplicado na fatura.")
    }

    suspend fun savePayEvent(
        planId: String,
        label: String,
        eventType: String,
        dateIso: String,
        amountCents: Long,
        status: String = "expected",
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val ev = PayEventEntity(
            id = UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            referenceMonth = dateIso.take(7),
            eventType = eventType,
            label = label.trim(),
            scheduledDate = dateIso,
            adjustedDate = dateIso,
            amountCents = amountCents,
            status = status,
        )
        dao.upsertPayEvent(ev)
        syncEngine.enqueueOperation(
            tableName = "pay_events",
            recordId = ev.id,
            operation = "upsert",
            payloadJson = json.encodeToString(PayEventDto.serializer(), ev.toDto()),
        )
        return Result.success("Evento salvo.")
    }

    suspend fun approveBankNotificationDraft(
        planId: String,
        draft: BankNotificationDraftEntity,
    ): Result<String> {
        val cards = dao.getCreditCardsOnce(planId).filter { it.isActive }
        val accounts = dao.getAccountsOnce(planId).filter { it.isActive }
        val matchedCard = cards.firstOrNull {
            MoneyAndDates.stripAccents(it.name).contains(MoneyAndDates.stripAccents(draft.bankLabel)) ||
                MoneyAndDates.stripAccents(draft.bankLabel).contains(MoneyAndDates.stripAccents(it.name))
        }
        val matchedAccount = accounts.firstOrNull {
            MoneyAndDates.stripAccents(it.name).contains(MoneyAndDates.stripAccents(draft.bankLabel)) ||
                MoneyAndDates.stripAccents(draft.bankLabel).contains(MoneyAndDates.stripAccents(it.name))
        }
        val useCard = draft.suggestedPaymentMethod == "credit" && matchedCard != null
        val res = saveTransactionOfflineFirst(
            planId = planId,
            type = draft.suggestedType,
            description = draft.suggestedDescription,
            amountCents = draft.suggestedAmountCents,
            date = draft.suggestedDate,
            status = if (useCard) "pending" else "paid",
            paymentMethod = if (useCard) "credit" else draft.suggestedPaymentMethod,
            categoryId = null,
            accountId = if (useCard) null else matchedAccount?.id,
            creditCardId = if (useCard) matchedCard?.id else null,
            isSubscription = false,
            subscriptionBillingDay = null,
            notes = "Capturado via notificação (${draft.bankLabel})",
        )
        if (res.isSuccess) {
            dao.updateBankDraftStatus(draft.id, "approved")
        }
        return res
    }

    suspend fun dismissBankNotificationDraft(id: String) {
        dao.updateBankDraftStatus(id, "dismissed")
    }
}
