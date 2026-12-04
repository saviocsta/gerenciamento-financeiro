package com.saviocsta.meubolso.domain.finance

import com.saviocsta.meubolso.data.local.CategoryEntity
import com.saviocsta.meubolso.data.local.CreditCardEntity
import com.saviocsta.meubolso.data.local.TransactionEntity
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.math.roundToLong

object CltAndExtrasEngine {

    data class CltCalculationResult(
        val grossCents: Long,
        val inssCents: Long,
        val irrfCents: Long,
        val otherDiscountsCents: Long,
        val netMonthlyCents: Long,
        val q1NetCents: Long,
        val q2NetCents: Long,
    )

    /**
     * Calculadora CLT (tabela progressiva INSS + IRRF 2025/2026 com opção automática
     * pelo menor imposto entre dedução legal + dependentes e desconto simplificado).
     */
    fun calculateCltNet(
        grossCents: Long,
        dependents: Int = 0,
        otherDiscountsCents: Long = 0L,
        cltLoanQ1Cents: Long = 0L,
        cltLoanQ2Cents: Long = 0L,
        isBiweekly: Boolean = false,
        q1Percentage: Int = 40,
        q1ExactCents: Long? = null,
    ): CltCalculationResult {
        val gross = grossCents.coerceAtLeast(0L)
        val inss = calculateInssCents(gross)
        val depDeduction = dependents.coerceAtLeast(0) * 18_959L // R$ 189,59 por dependente

        val legalBase = (gross - inss - depDeduction).coerceAtLeast(0L)
        val simplifiedBase = (gross - 56_480L).coerceAtLeast(0L) // R$ 564,80 simplificado
        val irrf = minOf(calculateIrrfFromBase(legalBase), calculateIrrfFromBase(simplifiedBase))

        val baseNet = (gross - inss - irrf - otherDiscountsCents.coerceAtLeast(0L)).coerceAtLeast(0L)
        val netAfterLoans = (baseNet - cltLoanQ1Cents.coerceAtLeast(0L) - cltLoanQ2Cents.coerceAtLeast(0L)).coerceAtLeast(0L)

        if (!isBiweekly) {
            return CltCalculationResult(
                grossCents = gross,
                inssCents = inss,
                irrfCents = irrf,
                otherDiscountsCents = otherDiscountsCents.coerceAtLeast(0L),
                netMonthlyCents = netAfterLoans,
                q1NetCents = netAfterLoans,
                q2NetCents = 0L,
            )
        }

        val rawQ1 = if (q1ExactCents != null && q1ExactCents > 0L) {
            q1ExactCents
        } else {
            ((gross * q1Percentage.coerceIn(10, 70)) / 100.0).roundToLong()
        }
        val q1 = (rawQ1 - cltLoanQ1Cents.coerceAtLeast(0L)).coerceAtLeast(0L)
        val q2 = (baseNet - rawQ1 - cltLoanQ2Cents.coerceAtLeast(0L)).coerceAtLeast(0L)

        return CltCalculationResult(
            grossCents = gross,
            inssCents = inss,
            irrfCents = irrf,
            otherDiscountsCents = otherDiscountsCents.coerceAtLeast(0L),
            netMonthlyCents = q1 + q2,
            q1NetCents = q1,
            q2NetCents = q2,
        )
    }

    private fun calculateInssCents(grossCents: Long): Long {
        val brackets = listOf(
            151_800L to 0.075,
            279_388L to 0.09,
            419_083L to 0.12,
            815_741L to 0.14,
        )
        var prev = 0L
        var total = 0.0
        for ((limit, rate) in brackets) {
            if (grossCents <= prev) break
            val slice = minOf(grossCents, limit) - prev
            if (slice > 0L) total += slice * rate
            prev = limit
        }
        return total.roundToLong()
    }

    private fun calculateIrrfFromBase(baseCents: Long): Long {
        return when {
            baseCents <= 225_920L -> 0L
            baseCents <= 282_665L -> ((baseCents * 0.075) - 16_944.0).roundToLong().coerceAtLeast(0L)
            baseCents <= 375_105L -> ((baseCents * 0.15) - 38_144.0).roundToLong().coerceAtLeast(0L)
            baseCents <= 466_468L -> ((baseCents * 0.225) - 66_277.0).roundToLong().coerceAtLeast(0L)
            else -> ((baseCents * 0.275) - 89_600.0).roundToLong().coerceAtLeast(0L)
        }
    }

    data class BestCardRecommendation(
        val card: CreditCardEntity,
        val statementMonth: String,
        val dueDateIso: String,
        val daysUntilDue: Int,
    )

    fun computeBestCardToday(
        cards: List<CreditCardEntity>,
        todayIso: String,
    ): BestCardRecommendation? {
        return cards
            .filter { it.isActive }
            .map { card ->
                val stmtYm = CreditCardEngine.computeStatementMonth(todayIso, card.closingDay, card.dueDay)
                val dueIso = CreditCardEngine.computeDueDateIso(stmtYm, card.dueDay)
                val days = MoneyAndDates.diffDaysIso(todayIso, dueIso).toInt().coerceAtLeast(0)
                BestCardRecommendation(card, stmtYm, dueIso, days)
            }
            .maxByOrNull { it.daysUntilDue }
    }

    data class CategorySlice(
        val categoryId: String?,
        val name: String,
        val colorHex: String,
        val amountCents: Long,
        val prevMonthCents: Long,
        val monthlyLimitCents: Long?,
        val sharePct: Float,
    )

    data class MonthlyCategoryReport(
        val month: String,
        val totalIncomeCents: Long,
        val totalExpenseCents: Long,
        val totalSavingsCents: Long,
        val savingsRatePct: Int,
        val slices: List<CategorySlice>,
    )

    fun computeCategoryReport(
        month: String,
        categories: List<CategoryEntity>,
        transactions: List<TransactionEntity>,
        autoPayIncomesCents: Long,
    ): MonthlyCategoryReport {
        val prevMonth = MoneyAndDates.addYearMonths(month, -1)
        val catById = categories.associateBy { it.id }

        val active = transactions.filter { it.deletedAt == null && !it.isCltPayrollLoan && !CreditCardEngine.isNeutralForBudgetTotals(it) }
        val curMonthTxs = active.filter { it.date.startsWith(month) }
        val prevMonthTxs = active.filter { it.date.startsWith(prevMonth) && it.type == "expense" }

        val manualIn = curMonthTxs.filter { it.type == "income" }.sumOf { it.amountCents }
        val totalIn = manualIn + autoPayIncomesCents
        val totalExp = curMonthTxs.filter { it.type == "expense" }.sumOf { it.amountCents }
        val totalSav = curMonthTxs.filter { it.type == "savings" }.sumOf { it.amountCents }

        val prevByCat = prevMonthTxs.groupBy { it.categoryId }.mapValues { (_, list) -> list.sumOf { it.amountCents } }
        val curByCat = curMonthTxs.filter { it.type == "expense" }.groupBy { it.categoryId }

        val slices = curByCat.map { (catId, list) ->
            val sum = list.sumOf { it.amountCents }
            val cat = catId?.let { catById[it] }
            CategorySlice(
                categoryId = catId,
                name = cat?.name ?: "Sem categoria",
                colorHex = cat?.color ?: "#64748B",
                amountCents = sum,
                prevMonthCents = prevByCat[catId] ?: 0L,
                monthlyLimitCents = cat?.monthlyLimitCents,
                sharePct = if (totalExp > 0L) (sum.toFloat() / totalExp.toFloat()) else 0f,
            )
        }.sortedByDescending { it.amountCents }

        val rate = if (totalIn > 0L) {
            (((totalIn - totalExp).toDouble() / totalIn.toDouble()) * 100.0).roundToLong().toInt().coerceIn(-100, 100)
        } else {
            0
        }

        return MonthlyCategoryReport(
            month = month,
            totalIncomeCents = totalIn,
            totalExpenseCents = totalExp,
            totalSavingsCents = totalSav,
            savingsRatePct = rate,
            slices = slices,
        )
    }

    @Serializable
    data class ImportedRow(
        val date: String,
        val description: String,
        val amountCents: Long,
        val type: String = "expense",
    )

    fun exportTransactionsCsv(
        transactions: List<TransactionEntity>,
        categories: List<CategoryEntity>,
    ): String {
        val catById = categories.associateBy { it.id }
        val sb = StringBuilder()
        sb.appendLine("Data;Tipo;Descricao;Categoria;Valor;Status;Forma")
        for (tx in transactions.filter { it.deletedAt == null }.sortedByDescending { it.date }) {
            val cat = tx.categoryId?.let { catById[it]?.name } ?: ""
            val valor = MoneyAndDates.centsToInput(tx.amountCents)
            val desc = tx.description.replace(";", ",")
            sb.appendLine("${tx.date};${tx.type};$desc;$cat;$valor;${tx.status};${tx.paymentMethod}")
        }
        return sb.toString()
    }

    /**
     * Parser offline universal para arquivos CSV, OFX bancário ou JSON exportado.
     */
    fun parseImportedFileContent(rawContent: String, fallbackDateIso: String): List<ImportedRow> {
        val trimmed = rawContent.trim()
        if (trimmed.isEmpty()) return emptyList()

        // 1) JSON
        if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
            val json = Json { ignoreUnknownKeys = true }
            runCatching {
                if (trimmed.startsWith("[")) {
                    return json.decodeFromString<List<ImportedRow>>(trimmed)
                        .filter { it.amountCents > 0L && it.description.isNotBlank() }
                }
            }
        }

        // 2) OFX (extratos de bancos brasileiros)
        if (trimmed.contains("<STMTTRN>", ignoreCase = true)) {
            val rows = mutableListOf<ImportedRow>()
            val blocks = trimmed.split(Regex("<STMTTRN>", RegexOption.IGNORE_CASE)).drop(1)
            for (block in blocks) {
                val amtStr = Regex("<TRNAMT>\\s*([-+]?\\d+(?:[.,]\\d+)?)", RegexOption.IGNORE_CASE)
                    .find(block)?.groupValues?.get(1) ?: continue
                val signedCents = MoneyAndDates.parseBrlToCents(amtStr)
                if (signedCents == 0L) continue
                val dtRaw = Regex("<DTPOSTED>\\s*(\\d{8})", RegexOption.IGNORE_CASE)
                    .find(block)?.groupValues?.get(1)
                val dateIso = if (dtRaw != null && dtRaw.length == 8) {
                    "${dtRaw.substring(0, 4)}-${dtRaw.substring(4, 6)}-${dtRaw.substring(6, 8)}"
                } else {
                    fallbackDateIso
                }
                val memo = Regex("<MEMO>\\s*([^<\\r\\n]+)", RegexOption.IGNORE_CASE)
                    .find(block)?.groupValues?.get(1)?.trim()
                    ?: Regex("<NAME>\\s*([^<\\r\\n]+)", RegexOption.IGNORE_CASE)
                        .find(block)?.groupValues?.get(1)?.trim()
                    ?: "Movimentação OFX"
                rows.add(
                    ImportedRow(
                        date = dateIso,
                        description = memo.take(120),
                        amountCents = kotlin.math.abs(signedCents),
                        type = if (signedCents > 0L) "income" else "expense",
                    ),
                )
            }
            if (rows.isNotEmpty()) return rows
        }

        // 3) CSV (separado por ; ou ,)
        val lines = trimmed.lines().filter { it.isNotBlank() }
        if (lines.size < 2) return emptyList()
        val sep = if (lines.first().count { it == ';' } >= lines.first().count { it == ',' }) ';' else ','
        val rows = mutableListOf<ImportedRow>()
        for (line in lines.drop(1)) {
            val cols = line.split(sep).map { it.trim().trim('"') }
            if (cols.size < 3) continue
            val rawDate = cols.firstOrNull { Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(it) || Regex("^\\d{2}/\\d{2}/\\d{4}$").matches(it) }
            val dateIso = when {
                rawDate == null -> fallbackDateIso
                rawDate.contains("/") -> {
                    val p = rawDate.split("/")
                    "${p[2]}-${p[1]}-${p[0]}"
                }
                else -> rawDate
            }
            val amountCol = cols.lastOrNull { it.any { c -> c.isDigit() } && !it.contains("/") && !Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(it) }
                ?: continue
            val signed = MoneyAndDates.parseBrlToCents(amountCol)
            if (signed == 0L) continue
            val desc = cols.firstOrNull { it.length >= 2 && it != rawDate && it != amountCol && it !in listOf("expense", "income", "savings", "paid", "pending") }
                ?: "Lançamento importado"
            val explicitType = cols.firstOrNull { it == "income" || it == "expense" || it == "savings" }
            rows.add(
                ImportedRow(
                    date = dateIso,
                    description = desc.take(120),
                    amountCents = kotlin.math.abs(signed),
                    type = explicitType ?: if (signed > 0L && cols.none { it == "expense" }) "expense" else "expense",
                ),
            )
        }
        return rows
    }
}
