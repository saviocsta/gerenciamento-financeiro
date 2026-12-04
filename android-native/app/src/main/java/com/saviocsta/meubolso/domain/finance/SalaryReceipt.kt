package com.saviocsta.meubolso.domain.finance

/**
 * Marca gravada em `notes` de um pagamento confirmado com "Já recebi".
 * [key] identifica o pagamento automático substituído ("q1", "q2" ou "m"), ou "manual".
 */
data class SalaryReceipt(
    val key: String,
    val startsNewCycle: Boolean,
    val originalAmountCents: Long,
) {
    fun encode(): String = "$PREFIX|$key|${if (startsNewCycle) 1 else 0}|$originalAmountCents"

    companion object {
        private const val PREFIX = "recebido"

        fun parse(notes: String): SalaryReceipt? {
            val parts = notes.split("|")
            if (parts.size != 4 || parts[0] != PREFIX) return null
            val amount = parts[3].toLongOrNull() ?: return null
            return SalaryReceipt(parts[1], parts[2] == "1", amount)
        }

        /** "auto:<id>:<mês>:q1" vira "q1"; "auto:<id>:<mês>" vira "m". */
        fun keyForEventId(eventId: String): String =
            if (!eventId.startsWith("auto:")) "manual" else eventId.split(":").getOrNull(3) ?: "m"
    }
}
