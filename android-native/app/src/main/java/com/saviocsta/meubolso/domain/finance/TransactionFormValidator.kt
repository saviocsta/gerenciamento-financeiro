package com.saviocsta.meubolso.domain.finance

/**
 * Formas de pagamento disponíveis no formulário "Novo lançamento".
 * "Pix no crédito" foi removido conforme regra de UX v2.3.0.
 */
val FORM_PAYMENT_METHODS: List<Pair<String, String>> = listOf(
    "pix" to "Pix",
    "debit" to "Débito",
    "credit" to "Cartão de crédito",
    "cash" to "Dinheiro",
    "boleto" to "Boleto",
)

data class TransactionFormValidationResult(
    val amountError: String? = null,
    val descriptionError: String? = null,
    val dateError: String? = null,
    val cardError: String? = null,
    val installmentError: String? = null,
    val billingDayError: String? = null,
    val parsedAmountCents: Long = 0L,
    val parsedDateIso: String? = null,
) {
    val isValid: Boolean
        get() = amountError == null &&
            descriptionError == null &&
            dateError == null &&
            cardError == null &&
            installmentError == null &&
            billingDayError == null &&
            parsedAmountCents > 0L &&
            parsedDateIso != null
}

fun validateTransactionForm(
    amountText: String,
    description: String,
    dateBr: String,
    usesCard: Boolean,
    selectedCardId: String?,
    isInstallment: Boolean,
    installmentsText: String,
    isSubscription: Boolean,
    billingDayText: String,
): TransactionFormValidationResult {
    val cents = MoneyAndDates.parseBrlToCents(amountText)
    val amountErr = if (cents <= 0L) "Informe um valor maior que zero." else null
    val descErr = if (description.isBlank()) "Digite uma descrição." else null
    val iso = MoneyAndDates.parseBrDateToIso(dateBr)
    val dateErr = if (iso == null) "Use uma data válida (dd/mm/aaaa)." else null
    val cardErr = if (usesCard && selectedCardId.isNullOrBlank()) "Selecione um cartão de crédito." else null

    val instErr = if (isInstallment) {
        val n = installmentsText.toIntOrNull()
        if (n == null || n !in 2..420) "Informe de 2 a 420 parcelas." else null
    } else null

    val dayErr = if (isSubscription) {
        val d = billingDayText.toIntOrNull()
        if (d == null || d !in 1..31) "Informe o dia (1 a 31)." else null
    } else null

    return TransactionFormValidationResult(
        amountError = amountErr,
        descriptionError = descErr,
        dateError = dateErr,
        cardError = cardErr,
        installmentError = instErr,
        billingDayError = dayErr,
        parsedAmountCents = cents,
        parsedDateIso = iso,
    )
}
