package com.saviocsta.meubolso.data.repository

import com.saviocsta.meubolso.core.auth.SessionManager
import com.saviocsta.meubolso.data.local.AccountEntity
import com.saviocsta.meubolso.data.local.BankNotificationDraftEntity
import com.saviocsta.meubolso.data.local.CategoryEntity
import com.saviocsta.meubolso.data.local.CreditCardEntity
import com.saviocsta.meubolso.data.local.CreditCardStatementEntity
import com.saviocsta.meubolso.data.local.HolidayEntity
import com.saviocsta.meubolso.data.local.MeuBolsoDao
import com.saviocsta.meubolso.data.local.PayEventEntity
import com.saviocsta.meubolso.domain.finance.SalaryReceipt
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.data.local.PayScheduleEntity
import com.saviocsta.meubolso.data.local.PlanEntity
import com.saviocsta.meubolso.data.local.TransactionEntity
import com.saviocsta.meubolso.data.remote.AccountDto
import com.saviocsta.meubolso.data.remote.CategoryDto
import com.saviocsta.meubolso.data.remote.CreditCardDto
import com.saviocsta.meubolso.data.remote.CreditCardStatementDto
import com.saviocsta.meubolso.data.remote.HolidayDto
import com.saviocsta.meubolso.data.remote.PayEventDto
import com.saviocsta.meubolso.data.remote.PayScheduleDto
import com.saviocsta.meubolso.data.remote.PlanDto
import com.saviocsta.meubolso.data.remote.SupabaseClient
import com.saviocsta.meubolso.data.remote.TransactionDto
import com.saviocsta.meubolso.data.remote.toDto
import com.saviocsta.meubolso.data.sync.SyncEngine
import com.saviocsta.meubolso.domain.finance.CltAndExtrasEngine
import com.saviocsta.meubolso.domain.finance.CreditCardEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import kotlinx.serialization.json.JsonNull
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

        val isInstallment = existingId == null && !isSubscription && occurrences > 1
        val totalCount = when {
            existingId != null -> 1
            isSubscription -> occurrences.coerceIn(2, 24)
            isInstallment -> occurrences.coerceIn(2, 420)
            else -> 1
        }
        val recurrenceGroupId = if (totalCount > 1) UUID.randomUUID().toString() else null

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
                recurrenceId = recurrenceGroupId,
                installmentNumber = if (isInstallment) i + 1 else null,
                installmentTotal = if (isInstallment) totalCount else null,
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
            when {
                isSubscription && totalCount > 1 -> "Assinatura salva ($totalCount meses previstos)."
                isInstallment -> "Compra parcelada salva em ${totalCount}x."
                else -> "Lançamento salvo."
            },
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

    suspend fun restoreTransaction(txId: String): Result<String> {
        dao.restoreTransaction(txId)
        val patchJson = buildJsonObject { put("deleted_at", JsonNull) }.toString()
        syncEngine.enqueueOperation("transactions", txId, "update", patchJson)
        return Result.success("Lançamento restaurado.")
    }

    suspend fun hardDeleteTransaction(txId: String): Result<String> {
        dao.hardDeleteTransaction(txId)
        syncEngine.enqueueOperation("transactions", txId, "delete", "{}")
        return Result.success("Lançamento excluído permanentemente.")
    }

    suspend fun deleteAccount(accountId: String): Result<String> {
        dao.deleteAccountById(accountId)
        syncEngine.enqueueOperation("accounts", accountId, "delete", "{}")
        return Result.success("Conta removida.")
    }

    suspend fun adjustAccountBalance(
        planId: String,
        account: AccountEntity,
        currentBalanceCents: Long,
        targetBalanceCents: Long,
        todayIso: String,
    ): Result<String> {
        val diff = targetBalanceCents - currentBalanceCents
        if (diff == 0L) return Result.success("Saldo já está atualizado.")
        return saveTransactionOfflineFirst(
            planId = planId,
            type = if (diff > 0L) "income" else "expense",
            description = "Ajuste de saldo (${account.name})",
            amountCents = kotlin.math.abs(diff),
            date = todayIso,
            status = "paid",
            paymentMethod = "other",
            categoryId = null,
            accountId = account.id,
            creditCardId = null,
            isSubscription = false,
            subscriptionBillingDay = null,
            notes = "Ajuste manual de saldo",
        )
    }

    suspend fun transferBetweenAccounts(
        planId: String,
        fromAccount: AccountEntity,
        toAccount: AccountEntity,
        amountCents: Long,
        dateIso: String,
        note: String = "",
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        if (fromAccount.id == toAccount.id) {
            return Result.failure(IllegalStateException("Escolha contas diferentes."))
        }
        val groupId = UUID.randomUUID().toString()
        val outTx = TransactionEntity(
            id = UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            accountId = fromAccount.id,
            transferGroupId = groupId,
            paymentMethod = "pix",
            type = "expense",
            description = "Transferência para ${toAccount.name}",
            amountCents = amountCents,
            date = dateIso,
            status = "paid",
            notes = note.ifBlank { "Transferência entre contas" },
        )
        val inTx = TransactionEntity(
            id = UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            accountId = toAccount.id,
            transferGroupId = groupId,
            paymentMethod = "pix",
            type = "income",
            description = "Transferência de ${fromAccount.name}",
            amountCents = amountCents,
            date = dateIso,
            status = "paid",
            notes = note.ifBlank { "Transferência entre contas" },
        )
        dao.upsertTransaction(outTx)
        dao.upsertTransaction(inTx)
        syncEngine.enqueueOperation("transactions", outTx.id, "upsert", json.encodeToString(TransactionDto.serializer(), outTx.toDto()))
        syncEngine.enqueueOperation("transactions", inTx.id, "upsert", json.encodeToString(TransactionDto.serializer(), inTx.toDto()))
        return Result.success("Transferência registrada sem duplicar gastos.")
    }

    suspend fun linkOldTransactionsToAccount(planId: String, account: AccountEntity): Result<String> {
        val txs = dao.getActiveTransactionsOnce(planId).filter {
            it.accountId == null && it.creditCardId == null && it.date >= account.balanceDate
        }
        if (txs.isEmpty()) return Result.success("Nenhum lançamento solto encontrado a partir de ${MoneyAndDates.formatIsoBr(account.balanceDate)}.")
        dao.linkUnassignedTransactionsToAccount(planId, account.id, account.balanceDate)
        val patchJson = buildJsonObject { put("account_id", account.id) }.toString()
        for (tx in txs) {
            syncEngine.enqueueOperation("transactions", tx.id, "update", patchJson)
        }
        return Result.success("${txs.size} lançamento(s) vinculado(s) a ${account.name}.")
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
        personalLimitCents: Long? = null,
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
            personalLimitCents = personalLimitCents?.takeIf { it > 0L },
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

    suspend fun deleteCreditCard(cardId: String): Result<String> {
        dao.deleteCreditCardById(cardId)
        syncEngine.enqueueOperation("credit_cards", cardId, "delete", "{}")
        return Result.success("Cartão removido.")
    }

    suspend fun saveManualCardStatement(
        planId: String,
        card: CreditCardEntity,
        statementMonth: String,
        amountCents: Long,
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val dueIso = CreditCardEngine.computeDueDateIso(statementMonth, card.dueDay)
        val tx = TransactionEntity(
            id = UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            creditCardId = card.id,
            statementMonth = statementMonth,
            paymentMethod = "credit",
            type = "expense",
            description = "Fatura informada ${card.name} (${MoneyAndDates.formatYearMonthPt(statementMonth)})",
            amountCents = amountCents,
            date = dueIso,
            status = "pending",
            notes = CreditCardEngine.MANUAL_STATEMENT_TAG,
        )
        dao.upsertTransaction(tx)
        syncEngine.enqueueOperation("transactions", tx.id, "upsert", json.encodeToString(TransactionDto.serializer(), tx.toDto()))
        return Result.success("Fatura manual salva para ${MoneyAndDates.formatYearMonthPt(statementMonth)}.")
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

    suspend fun saveCategory(
        planId: String,
        existingId: String? = null,
        name: String,
        kind: String = "expense",
        color: String = "#3FB6A0",
        monthlyLimitCents: Long? = null,
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val entity = CategoryEntity(
            id = existingId ?: UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            name = name.trim(),
            kind = kind,
            color = color,
            monthlyLimitCents = monthlyLimitCents?.takeIf { it > 0L },
        )
        dao.upsertCategory(entity)
        syncEngine.enqueueOperation("categories", entity.id, "upsert", json.encodeToString(CategoryDto.serializer(), entity.toDto()))
        return Result.success("Categoria salva.")
    }

    suspend fun deleteCategory(categoryId: String): Result<String> {
        dao.deleteCategoryById(categoryId)
        syncEngine.enqueueOperation("categories", categoryId, "delete", "{}")
        return Result.success("Categoria removida.")
    }

    suspend fun savePaySchedule(
        planId: String,
        existingId: String? = null,
        name: String,
        frequency: String,
        ruleType: String,
        dayValue: Int,
        secondDayValue: Int?,
        defaultAmountCents: Long,
        grossAmountCents: Long?,
        isClt: Boolean,
        q1NetCents: Long?,
        q2NetCents: Long?,
        cltLoanQ1Cents: Long = 0L,
        cltLoanQ2Cents: Long = 0L,
        cltLoanEndMonth: String? = null,
        effectiveFrom: String,
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val entity = PayScheduleEntity(
            id = existingId ?: UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            name = name.trim(),
            frequency = frequency,
            ruleType = ruleType,
            dayValue = dayValue.coerceIn(1, 31),
            secondDayValue = if (frequency == "biweekly") (secondDayValue ?: 20).coerceIn(1, 31) else null,
            defaultAmountCents = defaultAmountCents,
            grossAmountCents = grossAmountCents,
            isClt = isClt,
            q1NetCents = q1NetCents,
            q2NetCents = q2NetCents,
            cltLoanQ1Cents = cltLoanQ1Cents,
            cltLoanQ2Cents = cltLoanQ2Cents,
            cltLoanEndMonth = cltLoanEndMonth?.takeIf { it.isNotBlank() },
            isActive = true,
            effectiveFrom = effectiveFrom,
        )
        dao.upsertPaySchedule(entity)
        syncEngine.enqueueOperation("pay_schedules", entity.id, "upsert", json.encodeToString(PayScheduleDto.serializer(), entity.toDto()))
        return Result.success("Regra de salário salva.")
    }

    suspend fun deletePaySchedule(id: String): Result<String> {
        dao.deletePayScheduleById(id)
        syncEngine.enqueueOperation("pay_schedules", id, "delete", "{}")
        return Result.success("Regra de salário removida.")
    }

    suspend fun confirmPayEventReceived(eventId: String): Result<String> {
        dao.updatePayEventStatus(eventId, "received")
        syncEngine.enqueueOperation("pay_events", eventId, "update", buildJsonObject { put("status", "received") }.toString())
        return Result.success("Recebimento confirmado!")
    }

    /** Grava o recebimento real sem duplicar o pagamento previsto. */
    suspend fun registerSalaryReceipt(
        planId: String,
        event: AccountAndCycleEngine.EffectivePayEvent,
        existing: PayEventEntity?,
        dateIso: String,
        amountCents: Long,
        startsNewCycle: Boolean,
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val receipt = SalaryReceipt(SalaryReceipt.keyForEventId(event.id), startsNewCycle, event.amountCents)
        val base = existing ?: PayEventEntity(
            id = UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            payScheduleId = event.payScheduleId,
            referenceMonth = event.referenceMonth,
            eventType = event.eventType,
            label = event.label.trim(),
            scheduledDate = event.adjustedDate,
            adjustedDate = dateIso,
            amountCents = amountCents,
        )
        upsertAndSyncPayEvent(
            base.copy(adjustedDate = dateIso, amountCents = amountCents, status = "received", notes = receipt.encode()),
        )
        return Result.success(
            "${event.label}: ${MoneyAndDates.formatBrl(amountCents, hideValues = false)} recebido em ${MoneyAndDates.formatIsoBr(dateIso)}.",
        )
    }

    suspend fun undoSalaryReceipt(event: PayEventEntity): Result<String> {
        val receipt = SalaryReceipt.parse(event.notes)
            ?: return Result.failure(IllegalStateException("Este pagamento não tem recebimento para desfazer."))
        if (receipt.key == "manual") {
            upsertAndSyncPayEvent(
                event.copy(adjustedDate = event.scheduledDate, amountCents = receipt.originalAmountCents, status = "expected", notes = ""),
            )
        } else {
            deletePayEvent(event.id)
        }
        return Result.success("Recebimento desfeito. ${event.label} voltou a ficar previsto.")
    }

    private suspend fun upsertAndSyncPayEvent(ev: PayEventEntity) {
        dao.upsertPayEvent(ev)
        syncEngine.enqueueOperation(
            tableName = "pay_events",
            recordId = ev.id,
            operation = "upsert",
            payloadJson = json.encodeToString(PayEventDto.serializer(), ev.toDto()),
        )
    }

    suspend fun deletePayEvent(eventId: String): Result<String> {
        dao.deletePayEventById(eventId)
        syncEngine.enqueueOperation("pay_events", eventId, "delete", "{}")
        return Result.success("Evento removido.")
    }

    suspend fun savePlan(
        existingId: String? = null,
        name: String,
        description: String,
        initialBalanceCents: Long,
        initialBalanceDate: String,
    ): Result<PlanEntity> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val entity = PlanEntity(
            id = existingId ?: UUID.randomUUID().toString(),
            userId = userId,
            name = name.trim(),
            description = description.trim(),
            initialBalanceCents = initialBalanceCents,
            initialBalanceDate = initialBalanceDate,
        )
        dao.upsertPlan(entity)
        syncEngine.enqueueOperation("plans", entity.id, "upsert", json.encodeToString(PlanDto.serializer(), entity.toDto()))
        return Result.success(entity)
    }

    suspend fun archivePlan(planId: String): Result<String> {
        dao.archivePlan(planId)
        syncEngine.enqueueOperation("plans", planId, "update", buildJsonObject { put("is_archived", true) }.toString())
        return Result.success("Planejamento arquivado.")
    }

    suspend fun saveHoliday(
        planId: String?,
        name: String,
        dateIso: String,
        isRecurringAnnual: Boolean,
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        val entity = HolidayEntity(
            id = UUID.randomUUID().toString(),
            userId = userId,
            planId = planId,
            date = dateIso,
            name = name.trim(),
            isRecurringAnnual = isRecurringAnnual,
        )
        dao.upsertHoliday(entity)
        syncEngine.enqueueOperation("holidays", entity.id, "upsert", json.encodeToString(HolidayDto.serializer(), entity.toDto()))
        return Result.success("Feriado adicionado.")
    }

    suspend fun deleteHoliday(holidayId: String): Result<String> {
        dao.deleteHolidayById(holidayId)
        syncEngine.enqueueOperation("holidays", holidayId, "delete", "{}")
        return Result.success("Feriado removido.")
    }

    suspend fun importRows(
        planId: String,
        rows: List<CltAndExtrasEngine.ImportedRow>,
    ): Result<String> {
        val userId = currentUserId() ?: return Result.failure(IllegalStateException("Sessão expirada."))
        var count = 0
        for (row in rows.take(500)) {
            val entity = TransactionEntity(
                id = UUID.randomUUID().toString(),
                userId = userId,
                planId = planId,
                paymentMethod = "other",
                type = row.type,
                description = row.description,
                amountCents = row.amountCents,
                date = row.date,
                status = "paid",
                notes = "Importado no app nativo",
            )
            dao.upsertTransaction(entity)
            syncEngine.enqueueOperation("transactions", entity.id, "upsert", json.encodeToString(TransactionDto.serializer(), entity.toDto()))
            count++
        }
        return Result.success("$count lançamento(s) importado(s) com sucesso!")
    }
}
