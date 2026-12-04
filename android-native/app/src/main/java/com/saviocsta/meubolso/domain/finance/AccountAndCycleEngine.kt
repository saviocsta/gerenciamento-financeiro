package com.saviocsta.meubolso.domain.finance

import com.saviocsta.meubolso.data.local.AccountEntity
import com.saviocsta.meubolso.data.local.HolidayEntity
import com.saviocsta.meubolso.data.local.PayEventEntity
import com.saviocsta.meubolso.data.local.PayScheduleEntity
import com.saviocsta.meubolso.data.local.TransactionEntity
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import java.time.YearMonth

object AccountAndCycleEngine {
    private val json = Json { ignoreUnknownKeys = true }

    data class AccountBalanceSummary(
        val account: AccountEntity,
        val currentBalanceCents: Long,
        val projectedBalanceCents: Long,
        val paidInflowsCents: Long,
        val paidOutflowsCents: Long,
        val pendingNetCents: Long,
        val pendingTransactions: List<TransactionEntity>,
    )

    data class AccountsOverview(
        val summaries: List<AccountBalanceSummary>,
        val totalCurrentBalanceCents: Long,
        val totalProjectedBalanceCents: Long,
    )

    data class ResolvedPlanBalanceBase(
        val initialBalanceCents: Long,
        val initialBalanceDate: String,
        val inAccountsTodayCents: Long,
        val usesAccounts: Boolean,
        val accountsOverview: AccountsOverview,
    )

    fun computeAccountBalance(
        account: AccountEntity,
        transactions: List<TransactionEntity>,
    ): AccountBalanceSummary {
        var paidIn = 0L
        var paidOut = 0L
        var pendingNet = 0L
        val pendingList = mutableListOf<TransactionEntity>()

        for (tx in transactions) {
            if (tx.deletedAt != null) continue
            if (tx.accountId != account.id) continue
            if (!tx.creditCardId.isNullOrBlank() && tx.statementPaymentId.isNullOrBlank()) continue
            if (tx.date < account.balanceDate) continue

            val delta = if (tx.type == "income") tx.amountCents else -tx.amountCents
            if (tx.status == "paid") {
                if (tx.type == "income") paidIn += tx.amountCents else paidOut += tx.amountCents
            } else {
                pendingNet += delta
                pendingList.add(tx)
            }
        }
        val current = account.initialBalanceCents + paidIn - paidOut
        return AccountBalanceSummary(
            account = account,
            currentBalanceCents = current,
            projectedBalanceCents = current + pendingNet,
            paidInflowsCents = paidIn,
            paidOutflowsCents = paidOut,
            pendingNetCents = pendingNet,
            pendingTransactions = pendingList.sortedBy { it.date },
        )
    }

    fun computeAccountsOverview(
        accounts: List<AccountEntity>,
        transactions: List<TransactionEntity>,
    ): AccountsOverview {
        val active = accounts.filter { it.isActive }
        val summaries = active.map { computeAccountBalance(it, transactions) }
        return AccountsOverview(
            summaries = summaries,
            totalCurrentBalanceCents = summaries.sumOf { it.currentBalanceCents },
            totalProjectedBalanceCents = summaries.sumOf { it.projectedBalanceCents },
        )
    }

    fun resolvePlanBalanceBase(
        planInitialBalanceCents: Long,
        planInitialBalanceDate: String,
        accounts: List<AccountEntity>,
        transactions: List<TransactionEntity>,
    ): ResolvedPlanBalanceBase {
        val active = accounts.filter { it.isActive }
        val overview = computeAccountsOverview(active, transactions)
        if (active.isEmpty()) {
            return ResolvedPlanBalanceBase(
                initialBalanceCents = planInitialBalanceCents,
                initialBalanceDate = planInitialBalanceDate,
                inAccountsTodayCents = planInitialBalanceCents,
                usesAccounts = false,
                accountsOverview = overview,
            )
        }
        val initialSum = active.sumOf { it.initialBalanceCents }
        val earliestDate = active.minOf { it.balanceDate }
        return ResolvedPlanBalanceBase(
            initialBalanceCents = initialSum,
            initialBalanceDate = earliestDate,
            inAccountsTodayCents = overview.totalCurrentBalanceCents,
            usesAccounts = true,
            accountsOverview = overview,
        )
    }

    fun filterTransactionsRespectingAccountBalanceDates(
        transactions: List<TransactionEntity>,
        accounts: List<AccountEntity>,
    ): List<TransactionEntity> {
        val minDateByAccount = accounts.filter { it.isActive }.associate { it.id to it.balanceDate }
        if (minDateByAccount.isEmpty()) return transactions
        return transactions.filter { tx ->
            val accId = tx.accountId ?: return@filter true
            val minDate = minDateByAccount[accId] ?: return@filter true
            tx.date >= minDate
        }
    }

    data class EffectivePayEvent(
        val id: String,
        val payScheduleId: String?,
        val referenceMonth: String,
        val eventType: String,
        val label: String,
        val adjustedDate: String,
        val amountCents: Long,
        val status: String, // "expected" | "received"
        val scheduledDate: String = adjustedDate,
        val notes: String = "",
    )

    private fun resolveScheduleMonthAmounts(
        schedule: PayScheduleEntity,
        ym: String,
    ): Pair<Long, Long> {
        // Verifica se empréstimo CLT já encerrou neste mês
        val loanEnded = !schedule.cltLoanEndMonth.isNullOrBlank() && ym > schedule.cltLoanEndMonth
        val baseQ1 = schedule.q1NetCents ?: (schedule.defaultAmountCents / 2L)
        val baseQ2 = schedule.q2NetCents ?: (schedule.defaultAmountCents - baseQ1)

        val q1 = if (loanEnded && schedule.cltLoanQ1Cents > 0L) baseQ1 + schedule.cltLoanQ1Cents else baseQ1
        val q2 = if (loanEnded && schedule.cltLoanQ2Cents > 0L) baseQ2 + schedule.cltLoanQ2Cents else baseQ2

        // Verifica ajustes futuros de salário se houver
        val adjBoost = runCatching {
            val arr = json.parseToJsonElement(schedule.salaryAdjustmentsJson).jsonArray
            var extra = 0L
            for (el in arr) {
                val obj = el.jsonObject
                val eff = obj["effectiveMonth"]?.jsonPrimitive?.content ?: continue
                if (ym >= eff) {
                    val newNet = obj["newNetCents"]?.jsonPrimitive?.longOrNull
                    if (newNet != null && newNet > 0L) {
                        extra = newNet - schedule.defaultAmountCents
                    }
                }
            }
            extra
        }.getOrDefault(0L)

        if (schedule.frequency == "biweekly") {
            val halfBoost = adjBoost / 2L
            return (q1 + halfBoost).coerceAtLeast(0L) to (q2 + (adjBoost - halfBoost)).coerceAtLeast(0L)
        }
        val monthly = (schedule.defaultAmountCents + (if (loanEnded) schedule.cltLoanQ1Cents + schedule.cltLoanQ2Cents else 0L) + adjBoost).coerceAtLeast(0L)
        return monthly to 0L
    }

    fun buildEffectivePayEvents(
        schedules: List<PayScheduleEntity>,
        manualEvents: List<PayEventEntity>,
        months: List<String>, // YYYY-MM
        holidays: List<HolidayEntity>,
    ): List<EffectivePayEvent> {
        val result = mutableListOf<EffectivePayEvent>()
        val manualByMonth = manualEvents.groupBy { it.referenceMonth }

        for (ym in months.distinct().sorted()) {
            val parts = ym.split("-")
            val year = parts[0].toInt()
            val month = parts[1].toInt()
            val monthManual = manualByMonth[ym].orEmpty()

            val hasNoSalary = monthManual.any { it.eventType == "no_salary" }
            val hasManualSalaryForSchedule = monthManual
                .filter { it.eventType == "salary" && it.payScheduleId != null && SalaryReceipt.parse(it.notes) == null }
                .mapNotNull { it.payScheduleId }
                .toSet()
            // "Já recebi" substitui só aquele pagamento (a outra quinzena continua prevista)
            val receivedAutoIds = monthManual.mapNotNull { ev ->
                val receipt = SalaryReceipt.parse(ev.notes) ?: return@mapNotNull null
                val scheduleId = ev.payScheduleId ?: return@mapNotNull null
                when (receipt.key) {
                    "m" -> "auto:$scheduleId:$ym"
                    "manual" -> null
                    else -> "auto:$scheduleId:$ym:${receipt.key}"
                }
            }.toSet()
            val firstAutoIndex = result.size

            for (ev in monthManual) {
                if (ev.eventType == "no_salary") continue
                result.add(
                    EffectivePayEvent(
                        id = ev.id,
                        payScheduleId = ev.payScheduleId,
                        referenceMonth = ev.referenceMonth,
                        eventType = ev.eventType,
                        label = ev.label,
                        adjustedDate = ev.adjustedDate,
                        amountCents = ev.amountCents,
                        status = ev.status,
                        scheduledDate = ev.scheduledDate,
                        notes = ev.notes,
                    ),
                )
            }

            if (!hasNoSalary) {
                for (s in schedules) {
                    if (!s.isActive) continue
                    if (ym < s.effectiveFrom.take(7)) continue
                    if (!s.effectiveTo.isNullOrBlank() && ym > s.effectiveTo.take(7)) continue
                    if (s.id in hasManualSalaryForSchedule) continue

                    val (q1Amount, q2Amount) = resolveScheduleMonthAmounts(s, ym)
                    if (s.frequency == "biweekly") {
                        val date1 = if (s.ruleType == "nth_business_day") {
                            MoneyAndDates.nthBusinessDayOfMonth(
                                year = year,
                                month = month,
                                n = s.dayValue.coerceAtLeast(1),
                                customHolidays = holidays,
                                countSaturday = s.countSaturday,
                                postponeIfSaturday = s.postponeIfSaturday,
                            )
                        } else {
                            MoneyAndDates.adjustFixedDayOfMonth(
                                year = year,
                                month = month,
                                fixedDay = s.dayValue,
                                customHolidays = holidays,
                                anticipateNonBusinessDay = s.anticipateNonBusinessDay,
                            )
                        }
                        val day2 = s.secondDayValue ?: 20
                        val date2 = MoneyAndDates.adjustFixedDayOfMonth(
                            year = year,
                            month = month,
                            fixedDay = day2,
                            customHolidays = holidays,
                            anticipateNonBusinessDay = s.anticipateNonBusinessDay,
                        )
                        if (q1Amount > 0L) {
                            result.add(
                                EffectivePayEvent(
                                    id = "auto:${s.id}:$ym:q1",
                                    payScheduleId = s.id,
                                    referenceMonth = ym,
                                    eventType = "salary",
                                    label = "${s.name} (1ª quinzena)",
                                    adjustedDate = date1,
                                    amountCents = q1Amount,
                                    status = "expected",
                                ),
                            )
                        }
                        if (q2Amount > 0L) {
                            result.add(
                                EffectivePayEvent(
                                    id = "auto:${s.id}:$ym:q2",
                                    payScheduleId = s.id,
                                    referenceMonth = ym,
                                    eventType = "salary",
                                    label = "${s.name} (2ª quinzena)",
                                    adjustedDate = date2,
                                    amountCents = q2Amount,
                                    status = "expected",
                                ),
                            )
                        }
                    } else {
                        val date = if (s.ruleType == "nth_business_day") {
                            MoneyAndDates.nthBusinessDayOfMonth(
                                year = year,
                                month = month,
                                n = s.dayValue.coerceAtLeast(1),
                                customHolidays = holidays,
                                countSaturday = s.countSaturday,
                                postponeIfSaturday = s.postponeIfSaturday,
                            )
                        } else {
                            MoneyAndDates.adjustFixedDayOfMonth(
                                year = year,
                                month = month,
                                fixedDay = s.dayValue,
                                customHolidays = holidays,
                                anticipateNonBusinessDay = s.anticipateNonBusinessDay,
                            )
                        }
                        if (q1Amount > 0L) {
                            result.add(
                                EffectivePayEvent(
                                    id = "auto:${s.id}:$ym",
                                    payScheduleId = s.id,
                                    referenceMonth = ym,
                                    eventType = "salary",
                                    label = s.name,
                                    adjustedDate = date,
                                    amountCents = q1Amount,
                                    status = "expected",
                                ),
                            )
                        }
                    }
                }
            }
            result.subList(firstAutoIndex, result.size).removeAll { it.id in receivedAutoIds }
        }
        return result.sortedBy { it.adjustedDate }
    }

    fun isUnconfirmedPastExpected(ev: EffectivePayEvent, todayIso: String): Boolean {
        return !ev.id.startsWith("auto:") && ev.status == "expected" && ev.adjustedDate < todayIso
    }

    data class PayCycleSummary(
        val cycleStartDate: String,
        val cycleEndDate: String,
        val nextPayDate: String,
        val totalDays: Int,
        val remainingDays: Int,
        val openingBalanceCents: Long,
        val totalInflowsCents: Long,
        val totalOutflowsCents: Long,
        val remainingCents: Long,
        val availablePerDayCents: Long,
    )

    fun calculatePayCycleSummary(
        initialBalanceCents: Long,
        initialBalanceDate: String,
        referenceDate: String,
        schedules: List<PayScheduleEntity>,
        manualEvents: List<PayEventEntity>,
        transactions: List<CreditCardEngine.BudgetTransaction>,
        holidays: List<HolidayEntity>,
    ): PayCycleSummary {
        val refYm = referenceDate.take(7)
        val windowMonths = listOf(
            MoneyAndDates.addYearMonths(refYm, -1),
            refYm,
            MoneyAndDates.addYearMonths(refYm, 1),
        )
        val events = buildEffectivePayEvents(schedules, manualEvents, windowMonths, holidays)
            .filter { it.amountCents > 0L && !isUnconfirmedPastExpected(it, referenceDate) }

        // Recebido sem iniciar novo ciclo: o limite do ciclo continua na data prevista
        val boundaryDates = events.map {
            if (SalaryReceipt.parse(it.notes)?.startsNewCycle == false) it.scheduledDate else it.adjustedDate
        }.distinct().sorted()
        val pastOrToday = boundaryDates.filter { it <= referenceDate }
        val future = boundaryDates.filter { it > referenceDate }

        val cycleStartDate: String
        val nextPayDate: String
        if (pastOrToday.isNotEmpty() && future.isNotEmpty()) {
            cycleStartDate = pastOrToday.last()
            nextPayDate = future.first()
        } else if (future.isNotEmpty()) {
            cycleStartDate = "$refYm-01"
            nextPayDate = future.first()
        } else {
            cycleStartDate = "$refYm-01"
            nextPayDate = "${MoneyAndDates.addYearMonths(refYm, 1)}-01"
        }

        val cycleEndDate = MoneyAndDates.addDaysIso(nextPayDate, -1)
        val totalDays = MoneyAndDates.diffDaysIso(cycleStartDate, nextPayDate).toInt().coerceAtLeast(1)
        val remainingDays = MoneyAndDates.diffDaysIso(referenceDate, nextPayDate).toInt().coerceAtLeast(1)

        var openingBalance = if (initialBalanceDate <= cycleEndDate) initialBalanceCents else 0L
        if (initialBalanceDate < cycleStartDate) {
            val preMonths = enumerateMonths(initialBalanceDate.take(7), cycleStartDate.take(7))
            val preEvents = buildEffectivePayEvents(schedules, manualEvents, preMonths, holidays)
            for (ev in preEvents) {
                if (isUnconfirmedPastExpected(ev, referenceDate)) continue
                if (ev.adjustedDate >= initialBalanceDate && ev.adjustedDate < cycleStartDate) {
                    openingBalance += ev.amountCents
                }
            }
            for (tx in transactions) {
                if (tx.isCltPayrollLoan || tx.isNeutral) continue
                if (tx.date >= initialBalanceDate && tx.date < cycleStartDate) {
                    openingBalance += if (tx.type == "income") tx.amountCents else -tx.amountCents
                }
            }
        }

        val cycleInflowsFromEvents = events
            .filter { it.adjustedDate >= cycleStartDate && it.adjustedDate <= cycleEndDate && it.adjustedDate >= initialBalanceDate }
            .sumOf { it.amountCents }

        var cycleTxInflows = 0L
        var cycleTxOutflows = 0L
        for (tx in transactions) {
            if (tx.isCltPayrollLoan || tx.isNeutral) continue
            if (tx.date < cycleStartDate || tx.date > cycleEndDate) continue
            if (tx.date < initialBalanceDate) continue
            if (tx.type == "income") cycleTxInflows += tx.amountCents else cycleTxOutflows += tx.amountCents
        }

        val totalInflows = cycleInflowsFromEvents + cycleTxInflows
        val totalOutflows = cycleTxOutflows
        val remaining = openingBalance + totalInflows - totalOutflows
        val perDay = kotlin.math.floor(remaining.toDouble() / remainingDays.toDouble()).toLong()

        return PayCycleSummary(
            cycleStartDate = cycleStartDate,
            cycleEndDate = cycleEndDate,
            nextPayDate = nextPayDate,
            totalDays = totalDays,
            remainingDays = remainingDays,
            openingBalanceCents = openingBalance,
            totalInflowsCents = totalInflows,
            totalOutflowsCents = totalOutflows,
            remainingCents = remaining,
            availablePerDayCents = perDay,
        )
    }

    data class ForecastMonthRow(
        val month: String,
        val openingBalanceCents: Long,
        val incomeCents: Long,
        val expenseCents: Long,
        val savingsCents: Long,
        val closingBalanceCents: Long,
    )

    fun enumerateMonths(startYm: String, endYm: String): List<String> {
        if (startYm > endYm) return emptyList()
        val list = mutableListOf<String>()
        var cur = YearMonth.parse(startYm)
        val end = YearMonth.parse(endYm)
        var guard = 0
        while (!cur.isAfter(end) && guard < 120) {
            list.add("%04d-%02d".format(cur.year, cur.monthValue))
            cur = cur.plusMonths(1)
            guard += 1
        }
        return list
    }

    fun calculateMonthlyForecast(
        initialBalanceCents: Long,
        initialBalanceDate: String,
        startMonth: String,
        monthsCount: Int,
        schedules: List<PayScheduleEntity>,
        manualEvents: List<PayEventEntity>,
        transactions: List<CreditCardEngine.BudgetTransaction>,
        holidays: List<HolidayEntity>,
        todayIso: String,
    ): List<ForecastMonthRow> {
        val endMonth = MoneyAndDates.addYearMonths(startMonth, (monthsCount - 1).coerceAtLeast(0))
        val targetMonths = enumerateMonths(startMonth, endMonth)
        val allStartYm = minOf(initialBalanceDate.take(7), startMonth)
        val allMonths = enumerateMonths(allStartYm, endMonth)
        val allEvents = buildEffectivePayEvents(schedules, manualEvents, allMonths, holidays)
            .filter { it.amountCents > 0L && !isUnconfirmedPastExpected(it, todayIso) }

        var running = initialBalanceCents
        val startIso = "$startMonth-01"
        if (initialBalanceDate < startIso) {
            for (ev in allEvents) {
                if (ev.adjustedDate >= initialBalanceDate && ev.adjustedDate < startIso) {
                    running += ev.amountCents
                }
            }
            for (tx in transactions) {
                if (tx.isCltPayrollLoan || tx.isNeutral) continue
                if (tx.date >= initialBalanceDate && tx.date < startIso) {
                    running += if (tx.type == "income") tx.amountCents else -tx.amountCents
                }
            }
        }

        val rows = mutableListOf<ForecastMonthRow>()
        for (ym in targetMonths) {
            val opening = running
            val autoIn = allEvents
                .filter { it.adjustedDate.startsWith(ym) && it.adjustedDate >= initialBalanceDate }
                .sumOf { it.amountCents }
            var manualIn = 0L
            var expense = 0L
            var savings = 0L
            for (tx in transactions) {
                if (tx.isCltPayrollLoan || tx.isNeutral) continue
                if (!tx.date.startsWith(ym) || tx.date < initialBalanceDate) continue
                when (tx.type) {
                    "income" -> manualIn += tx.amountCents
                    "savings" -> savings += tx.amountCents
                    else -> expense += tx.amountCents
                }
            }
            val totalIn = autoIn + manualIn
            val closing = opening + totalIn - expense - savings
            rows.add(
                ForecastMonthRow(
                    month = ym,
                    openingBalanceCents = opening,
                    incomeCents = totalIn,
                    expenseCents = expense,
                    savingsCents = savings,
                    closingBalanceCents = closing,
                ),
            )
            running = closing
        }
        return rows
    }

    fun calculateMonthOpeningBalanceCents(
        targetMonth: String,
        initialBalanceCents: Long,
        initialBalanceDate: String,
        schedules: List<PayScheduleEntity>,
        manualEvents: List<PayEventEntity>,
        transactions: List<CreditCardEngine.BudgetTransaction>,
        holidays: List<HolidayEntity>,
        todayIso: String,
    ): Long {
        if (initialBalanceDate.take(7) == targetMonth) return initialBalanceCents
        if (initialBalanceDate > "$targetMonth-01") return 0L
        val forecast = calculateMonthlyForecast(
            initialBalanceCents = initialBalanceCents,
            initialBalanceDate = initialBalanceDate,
            startMonth = targetMonth,
            monthsCount = 1,
            schedules = schedules,
            manualEvents = manualEvents,
            transactions = transactions,
            holidays = holidays,
            todayIso = todayIso,
        )
        return forecast.firstOrNull()?.openingBalanceCents ?: initialBalanceCents
    }
}
