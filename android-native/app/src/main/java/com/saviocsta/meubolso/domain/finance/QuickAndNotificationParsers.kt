package com.saviocsta.meubolso.domain.finance

import com.saviocsta.meubolso.data.local.AccountEntity
import com.saviocsta.meubolso.data.local.CategoryEntity
import com.saviocsta.meubolso.data.local.CreditCardEntity

data class ParsedQuickEntry(
    val type: String, // "expense" | "income" | "savings"
    val description: String,
    val amountCents: Long?,
    val date: String,
    val status: String, // "paid" | "pending"
    val paymentMethod: String, // "pix" | "debit" | "credit" | "pix_credit" | "cash" | "boleto" | "other"
    val creditCardId: String?,
    val creditCardName: String?,
    val accountId: String?,
    val accountName: String?,
    val categoryId: String?,
    val categoryName: String?,
    val isSubscription: Boolean,
    val subscriptionBillingDay: Int?,
)

object QuickEntryParser {
    private val CATEGORY_HINTS: List<Pair<List<String>, List<String>>> = listOf(
        listOf("mercado", "supermercado", "atacadao", "padaria", "ifood", "restaurante", "lanche", "cafe", "acougue") to listOf("alimentacao", "mercado"),
        listOf("aluguel", "condominio", "energia", "luz", "agua", "gas", "internet", "vivo", "claro") to listOf("moradia", "casa", "contas"),
        listOf("uber", "99", "gasolina", "posto", "combustivel", "estacionamento", "onibus", "metro", "moto") to listOf("transporte", "carro"),
        listOf("farmacia", "drogasil", "medico", "dentista", "exame", "academia", "consulta") to listOf("saude"),
        listOf("netflix", "spotify", "disney", "prime", "hbo", "cinema", "steam", "jogo", "viagem") to listOf("lazer", "assinaturas"),
        listOf("curso", "faculdade", "escola", "livro", "ingles") to listOf("educacao"),
    )

    private fun compact(s: String): String =
        MoneyAndDates.stripAccents(s).replace(Regex("[^a-z0-9]"), "")

    fun parse(
        rawInput: String,
        todayIso: String,
        categories: List<CategoryEntity>,
        creditCards: List<CreditCardEntity>,
        accounts: List<AccountEntity>,
    ): ParsedQuickEntry {
        val original = rawInput.trim()
        val norm = MoneyAndDates.stripAccents(original)
        val today = MoneyAndDates.parseIso(todayIso)

        val type = when {
            Regex("\\b(guardei|guardar|reserva|poupanca|caixinha|cofrinho|investi)\\b").containsMatchIn(norm) -> "savings"
            Regex("\\b(recebi|recebido|pix recebido|entrou|salario|freela|freelance|renda extra|ganhei|venda|deposito|cashback)\\b").containsMatchIn(norm) -> "income"
            else -> "expense"
        }

        var working = original
        var date = todayIso
        var billingDay: Int? = null
        var foundDate = false

        Regex("\\btodo\\s+(?:o\\s+)?dia\\s+(\\d{1,2})\\b", RegexOption.IGNORE_CASE).find(working)?.let { m ->
            val d = m.groupValues[1].toIntOrNull()
            if (d != null && d in 1..31) {
                billingDay = d
                date = MoneyAndDates.clampDate(today.year, today.monthValue, d)
                foundDate = true
                working = working.replace(m.value, " ")
            }
        }

        if (!foundDate) {
            Regex("\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b").find(working)?.let { m ->
                val d = m.groupValues[1].toIntOrNull() ?: 1
                val mo = m.groupValues[2].toIntOrNull() ?: today.monthValue
                val yRaw = m.groupValues[3].toIntOrNull()
                val y = when {
                    yRaw == null -> today.year
                    yRaw < 100 -> 2000 + yRaw
                    else -> yRaw
                }
                if (mo in 1..12 && d in 1..31) {
                    date = MoneyAndDates.clampDate(y, mo, d)
                    foundDate = true
                    working = working.replace(m.value, " ")
                }
            }
        }

        if (!foundDate) {
            when {
                Regex("\\banteontem\\b").containsMatchIn(norm) -> {
                    date = MoneyAndDates.addDaysIso(todayIso, -2); foundDate = true
                    working = working.replace(Regex("\\banteontem\\b", RegexOption.IGNORE_CASE), " ")
                }
                Regex("\\bontem\\b").containsMatchIn(norm) -> {
                    date = MoneyAndDates.addDaysIso(todayIso, -1); foundDate = true
                    working = working.replace(Regex("\\bontem\\b", RegexOption.IGNORE_CASE), " ")
                }
                Regex("\\bamanha\\b").containsMatchIn(norm) -> {
                    date = MoneyAndDates.addDaysIso(todayIso, 1); foundDate = true
                    working = working.replace(Regex("\\bamanh[aã]\\b", RegexOption.IGNORE_CASE), " ")
                }
                Regex("\\bhoje\\b").containsMatchIn(norm) -> {
                    date = todayIso; foundDate = true
                    working = working.replace(Regex("\\bhoje\\b", RegexOption.IGNORE_CASE), " ")
                }
                else -> {
                    Regex("\\bdia\\s+(\\d{1,2})\\b", RegexOption.IGNORE_CASE).find(working)?.let { m ->
                        val d = m.groupValues[1].toIntOrNull()
                        if (d != null && d in 1..31) {
                            date = MoneyAndDates.clampDate(today.year, today.monthValue, d)
                            foundDate = true
                            working = working.replace(m.value, " ")
                        }
                    }
                }
            }
        }

        // Remove parcelas ("3x", "6 vezes") antes de extrair valor
        working = working.replace(Regex("\\b(?:em\\s+)?\\d{1,2}\\s*(?:x|vezes)\\b", RegexOption.IGNORE_CASE), " ")

        // Extrai valor monetário
        var amountCents: Long? = null
        val amountPatterns = listOf(
            Regex("R\\$\\s*(\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)", RegexOption.IGNORE_CASE),
            Regex("\\b(\\d{1,3}(?:\\.\\d{3})*,\\d{1,2}|\\d+,\\d{1,2})\\b"),
            Regex("\\b(\\d+\\.\\d{2})\\b"),
            Regex("\\b(\\d{1,6})\\s*(?:reais|real|contos?)\\b", RegexOption.IGNORE_CASE),
            Regex("\\b(\\d{1,6})\\b"),
        )
        for (regex in amountPatterns) {
            val match = regex.find(working)
            if (match != null) {
                val parsed = MoneyAndDates.parseBrlToCents(match.groupValues[1])
                if (parsed > 0L) {
                    amountCents = parsed
                    working = working.replaceFirst(match.value, " ")
                    break
                }
            }
        }

        val isSubscription = type == "expense" && (
            billingDay != null ||
                Regex("\\b(assinatura|mensalidade|mensal|recorrente)\\b").containsMatchIn(norm)
            )
        val effectiveBillingDay = if (isSubscription) {
            billingDay ?: MoneyAndDates.parseIso(date).dayOfMonth
        } else {
            null
        }

        val hasPixCredit = Regex("\\bpix\\s+(?:no\\s+)?credito\\b").containsMatchIn(norm)
        val hasCreditKw = Regex("\\b(credito|cartao|fatura)\\b").containsMatchIn(norm)
        val hasDebitKw = Regex("\\bdebito\\b").containsMatchIn(norm)
        val hasCashKw = Regex("\\b(dinheiro|especie)\\b").containsMatchIn(norm)
        val hasBoletoKw = Regex("\\bboleto\\b").containsMatchIn(norm)
        val hasPixKw = Regex("\\bpix\\b").containsMatchIn(norm)

        val compactOriginal = compact(original)
        val matchedCard = creditCards.filter { it.isActive }
            .sortedByDescending { it.name.length }
            .firstOrNull { c ->
                val cn = compact(c.name)
                cn.length >= 2 && (norm.contains(MoneyAndDates.stripAccents(c.name)) || (cn.length >= 4 && compactOriginal.contains(cn)))
            }
        val matchedAccount = accounts.filter { it.isActive }
            .sortedByDescending { it.name.length }
            .firstOrNull { a ->
                val an = compact(a.name)
                an.length >= 2 && (norm.contains(MoneyAndDates.stripAccents(a.name)) || (an.length >= 4 && compactOriginal.contains(an)))
            }

        var paymentMethod = "pix"
        var creditCardId: String? = null
        var creditCardName: String? = null
        var accountId: String? = null
        var accountName: String? = null

        if (type == "expense") {
            val prefersAccount = !hasCreditKw && (hasDebitKw || hasPixKw || hasCashKw || hasBoletoKw) && matchedAccount != null
            if (hasPixCredit) {
                paymentMethod = "pix_credit"
            } else if (!prefersAccount && (hasCreditKw || matchedCard != null)) {
                paymentMethod = "credit"
            }
            if (paymentMethod == "credit" || paymentMethod == "pix_credit") {
                val chosenCard = matchedCard ?: creditCards.filter { it.isActive }.singleOrNull()
                if (chosenCard != null) {
                    creditCardId = chosenCard.id
                    creditCardName = chosenCard.name
                    val escaped = Regex.escape(chosenCard.name)
                    working = working.replace(Regex("\\b(?:no|na|do|da|cart[aã]o)?\\s*$escaped\\b", RegexOption.IGNORE_CASE), " ")
                    val compactCard = compact(chosenCard.name)
                    if (compactCard.length >= 4) {
                        working = working.replace(Regex("\\b(?:no|na)?\\s*${compactCard.toCharArray().joinToString("\\s*")}\\b", RegexOption.IGNORE_CASE), " ")
                    }
                }
            }
        }

        if (paymentMethod != "credit" && paymentMethod != "pix_credit") {
            paymentMethod = when {
                hasDebitKw -> "debit"
                hasCashKw -> "cash"
                hasBoletoKw -> "boleto"
                else -> "pix"
            }
            if (matchedAccount != null) {
                accountId = matchedAccount.id
                accountName = matchedAccount.name
                val escaped = Regex.escape(matchedAccount.name)
                working = working.replace(Regex("\\b(?:no|na|do|da)?\\s*$escaped\\b", RegexOption.IGNORE_CASE), " ")
            }
        }

        val cleanDesc = working
            .replace(Regex("\\bpix\\s+(?:no\\s+)?cr[eé]dito\\b", RegexOption.IGNORE_CASE), " ")
            .replace(Regex("\\bpix\\s+(?:recebido|enviado)\\b", RegexOption.IGNORE_CASE), " ")
            .replace(
                Regex("\\b(gastei|paguei|comprei|compra|aprovada|recebi|recebido|entrou|guardei|guardar|assinatura|mensal|recorrente|cr[eé]dito|d[eé]bito|cart[aã]o|dinheiro|boleto|pix|reais|real|pago|paga|pendente)\\b", RegexOption.IGNORE_CASE),
                " ",
            )
            .replace(Regex("[-–—•·:;()]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
            .replace(Regex("^(?:de|do|da|em|no|na|com|para|pra|por|via|o|a)\\s+", RegexOption.IGNORE_CASE), "")
            .replace(Regex("\\s+(?:de|do|da|em|no|na|com|para|pra|por|via)$", RegexOption.IGNORE_CASE), "")
            .trim()

        val description = if (cleanDesc.isNotBlank()) {
            cleanDesc.replaceFirstChar { it.uppercase() }
        } else {
            when (type) {
                "income" -> "Entrada rápida"
                "savings" -> "Reserva"
                else -> "Compra rápida"
            }
        }

        var categoryId: String? = null
        var categoryName: String? = null
        if (isSubscription) {
            val subCat = categories.firstOrNull { MoneyAndDates.stripAccents(it.name).contains("assinatura") }
            categoryId = subCat?.id
            categoryName = subCat?.name ?: "Assinaturas"
        } else {
            val descNorm = MoneyAndDates.stripAccents("$description $original")
            for ((kws, catHints) in CATEGORY_HINTS) {
                if (kws.any { descNorm.contains(it) }) {
                    val cat = categories.firstOrNull { c ->
                        val cn = MoneyAndDates.stripAccents(c.name)
                        catHints.any { cn.contains(it) }
                    }
                    if (cat != null) {
                        categoryId = cat.id
                        categoryName = cat.name
                        break
                    }
                }
            }
        }

        val status = when {
            paymentMethod == "credit" || paymentMethod == "pix_credit" -> "pending"
            date > todayIso -> "pending"
            else -> "paid"
        }

        return ParsedQuickEntry(
            type = type,
            description = description,
            amountCents = amountCents,
            date = date,
            status = status,
            paymentMethod = paymentMethod,
            creditCardId = creditCardId,
            creditCardName = creditCardName,
            accountId = accountId,
            accountName = accountName,
            categoryId = categoryId,
            categoryName = categoryName,
            isSubscription = isSubscription,
            subscriptionBillingDay = effectiveBillingDay,
        )
    }
}

data class ParsedBankNotification(
    val bankLabel: String,
    val description: String,
    val amountCents: Long,
    val type: String, // "expense" | "income"
    val paymentMethod: String, // "credit" | "pix" | "debit"
)

/**
 * Parser local de notificações bancárias brasileiras (Nubank, PicPay, Inter, Itaú, Bradesco,
 * Santander, BB, Caixa, C6, Mercado Pago, XP). Roda 100% no celular, sem enviar nada a terceiros.
 */
object BankNotificationParser {
    val SUPPORTED_BANK_PACKAGES: Map<String, String> = mapOf(
        "com.nu.production" to "Nubank",
        "com.picpay" to "PicPay",
        "br.com.intermedium" to "Inter",
        "com.itau" to "Itaú",
        "com.bradesco" to "Bradesco",
        "com.santander.app" to "Santander",
        "br.com.bb.android" to "Banco do Brasil",
        "br.gov.caixa.tem" to "Caixa",
        "com.c6bank.app" to "C6 Bank",
        "com.mercadopago.wallet" to "Mercado Pago",
        "br.com.xp.carteira" to "XP",
    )

    fun parseNotification(
        packageName: String,
        title: String,
        text: String,
    ): ParsedBankNotification? {
        val bankLabel = SUPPORTED_BANK_PACKAGES[packageName] ?: return null
        val combined = "$title $text".trim()
        val norm = MoneyAndDates.stripAccents(combined)

        // Ignora notificações promocionais/faturas/lembretes sem movimentação real
        if (Regex("\\b(fatura fechou|fatura vence|promocao|oferta|limite disponivel|codigo de verificacao|token|senha)\\b").containsMatchIn(norm)) {
            return null
        }

        // Precisa ter valor em R$
        val amountMatch = Regex("R\\$\\s*(\\d{1,3}(?:\\.\\d{3})*(?:,\\d{2})|\\d+,\\d{2})", RegexOption.IGNORE_CASE)
            .find(combined) ?: return null
        val amountCents = MoneyAndDates.parseBrlToCents(amountMatch.groupValues[1])
        if (amountCents <= 0L) return null

        val isIncome = Regex("\\b(recebeu|recebido|transferencia recebida|pix recebido|deposito recebido|cashback recebido)\\b")
            .containsMatchIn(norm)
        val isExpense = Regex("\\b(compra|aprovada|passou|pagou|enviou|pix enviado|transferencia enviada|debito|credito|gastou)\\b")
            .containsMatchIn(norm)

        if (!isIncome && !isExpense) return null

        val paymentMethod = when {
            Regex("\\b(credito|cartao de credito|compra no credito|compra aprovada)\\b").containsMatchIn(norm) -> "credit"
            Regex("\\b(debito|cartao de debito)\\b").containsMatchIn(norm) -> "debit"
            else -> "pix"
        }

        // Tenta extrair o nome do estabelecimento após "em ", "no ", "na ", "para ", "de "
        val merchantMatch = Regex("(?:\\bem\\s+|\\bpara\\s+|\\bde\\s+)([A-Za-zÀ-ÿ0-9*&'\\- ]{2,40})", RegexOption.IGNORE_CASE)
            .find(text)
        val rawMerchant = merchantMatch?.groupValues?.get(1)
            ?.replace(Regex("\\s+(no|na|com|em|via|pelo|pela)\\s+.*$", RegexOption.IGNORE_CASE), "")
            ?.trim()
            .orEmpty()

        val description = when {
            rawMerchant.length >= 2 -> rawMerchant.replaceFirstChar { it.uppercase() }
            isIncome -> "Pix recebido ($bankLabel)"
            paymentMethod == "credit" -> "Compra no $bankLabel"
            else -> "Pagamento $bankLabel"
        }

        return ParsedBankNotification(
            bankLabel = bankLabel,
            description = description,
            amountCents = amountCents,
            type = if (isIncome) "income" else "expense",
            paymentMethod = if (isIncome) "pix" else paymentMethod,
        )
    }
}
