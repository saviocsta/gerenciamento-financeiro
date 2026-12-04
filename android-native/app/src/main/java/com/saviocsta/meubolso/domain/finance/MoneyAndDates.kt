package com.saviocsta.meubolso.domain.finance

import com.saviocsta.meubolso.data.local.HolidayEntity
import java.text.Normalizer
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import kotlin.math.abs

object MoneyAndDates {
    val SAO_PAULO_ZONE: ZoneId = ZoneId.of("America/Sao_Paulo")
    private val ISO_FMT: DateTimeFormatter = DateTimeFormatter.ISO_LOCAL_DATE
    private val SHORT_MONTHS_PT = arrayOf(
        "jan", "fev", "mar", "abr", "mai", "jun",
        "jul", "ago", "set", "out", "nov", "dez",
    )
    private val FULL_MONTHS_PT = arrayOf(
        "janeiro", "fevereiro", "março", "abril", "maio", "junho",
        "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
    )

    fun todayIso(): String = LocalDate.now(SAO_PAULO_ZONE).format(ISO_FMT)

    fun parseIso(iso: String): LocalDate = LocalDate.parse(iso.take(10), ISO_FMT)

    fun formatIsoBr(iso: String): String {
        val parts = iso.take(10).split("-")
        return if (parts.size == 3) "${parts[2]}/${parts[1]}/${parts[0]}" else iso
    }

    /**
     * Converte data digitada em `dd/mm/aaaa` para ISO `YYYY-MM-DD`, validando dias reais do mês.
     */
    fun parseBrDateToIso(br: String): String? {
        val match = Regex("^(\\d{2})/(\\d{2})/(\\d{4})$").matchEntire(br.trim()) ?: return null
        val day = match.groupValues[1].toIntOrNull() ?: return null
        val month = match.groupValues[2].toIntOrNull() ?: return null
        val year = match.groupValues[3].toIntOrNull() ?: return null
        if (year !in 1900..2100 || month !in 1..12) return null
        return runCatching {
            LocalDate.of(year, month, day).format(ISO_FMT)
        }.getOrNull()
    }

    /**
     * Formata dígitos digitados progressivamente no padrão `dd/mm/aaaa`.
     */
    fun formatBrDateInput(raw: String): String {
        val digits = raw.filter { it.isDigit() }.take(8)
        return buildString {
            digits.forEachIndexed { idx, c ->
                if (idx == 2 || idx == 4) append('/')
                append(c)
            }
        }
    }

    fun formatShortDayMonth(iso: String): String {
        val parts = iso.take(10).split("-")
        return if (parts.size == 3) "${parts[2]}/${parts[1]}" else iso
    }

    fun formatYearMonthPt(ym: String): String {
        val parts = ym.split("-")
        if (parts.size != 2) return ym
        val idx = (parts[1].toIntOrNull() ?: 1).coerceIn(1, 12) - 1
        return "${SHORT_MONTHS_PT[idx]}/${parts[0].takeLast(2)}"
    }

    fun formatMonthShort(ym: String): String = formatYearMonthPt(ym)

    fun formatMonthLabel(ym: String): String {
        val parts = ym.split("-")
        if (parts.size != 2) return ym
        val idx = (parts[1].toIntOrNull() ?: 1).coerceIn(1, 12) - 1
        return "${FULL_MONTHS_PT[idx]} de ${parts[0]}"
    }

    fun addYearMonths(ym: String, deltaMonths: Int): String {
        val parsed = YearMonth.parse(ym)
        val next = parsed.plusMonths(deltaMonths.toLong())
        return "%04d-%02d".format(next.year, next.monthValue)
    }

    fun addDaysIso(iso: String, days: Long): String = parseIso(iso).plusDays(days).format(ISO_FMT)

    fun diffDaysIso(fromIso: String, toIso: String): Long =
        ChronoUnit.DAYS.between(parseIso(fromIso), parseIso(toIso))

    fun daysInMonth(year: Int, month: Int): Int = YearMonth.of(year, month).lengthOfMonth()

    fun clampDate(year: Int, month: Int, day: Int): String {
        val safeDay = day.coerceIn(1, daysInMonth(year, month))
        return "%04d-%02d-%02d".format(year, month, safeDay)
    }

    fun formatBrl(
        cents: Long,
        hideValues: Boolean = false,
        prefix: String = "",
    ): String {
        if (hideValues) return "R$ •••••"
        val negative = cents < 0L
        val absVal = abs(cents)
        val reais = absVal / 100L
        val centavos = absVal % 100L
        val reaisStr = reais.toString().reversed().chunked(3).joinToString(".").reversed()
        val sign = when {
            negative -> "-"
            prefix.isNotEmpty() -> prefix
            else -> ""
        }
        return "${sign}R$ $reaisStr,${"%02d".format(centavos)}"
    }

    fun centsToInput(cents: Long): String {
        val absVal = abs(cents)
        val reais = absVal / 100L
        val centavos = absVal % 100L
        val reaisStr = reais.toString().reversed().chunked(3).joinToString(".").reversed()
        return "${if (cents < 0) "-" else ""}$reaisStr,${"%02d".format(centavos)}"
    }

    fun parseBrlToCents(raw: String): Long {
        val cleaned = raw.trim()
            .replace("R$", "", ignoreCase = true)
            .replace(" ", "")
        if (cleaned.isEmpty()) return 0L
        val negative = cleaned.startsWith("-")
        val unsigned = cleaned.removePrefix("-").removePrefix("+")

        val normalized = when {
            unsigned.contains(",") -> unsigned.replace(".", "").replace(",", ".")
            unsigned.count { it == '.' } == 1 && unsigned.substringAfter(".").length <= 2 -> unsigned
            else -> unsigned.replace(".", "")
        }

        val value = normalized.toBigDecimalOrNull() ?: return 0L
        val cents = value.movePointRight(2).setScale(0, java.math.RoundingMode.HALF_UP).toLong()
        return if (negative) -cents else cents
    }

    fun stripAccents(text: String): String {
        val normalized = Normalizer.normalize(text, Normalizer.Form.NFD)
        return normalized.replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "").lowercase().trim()
    }

    /** Calcula domingo de Páscoa (algoritmo de Meeus/Jones/Butcher) para feriados móveis BR. */
    private fun easterDate(year: Int): LocalDate {
        val a = year % 19
        val b = year / 100
        val c = year % 100
        val d = b / 4
        val e = b % 4
        val f = (b + 8) / 25
        val g = (b - f + 1) / 3
        val h = (19 * a + b - d - g + 15) % 30
        val i = c / 4
        val k = c % 4
        val l = (32 + 2 * e + 2 * i - h - k) % 7
        val m = (a + 11 * h + 22 * l) / 451
        val month = (h + l - 7 * m + 114) / 31
        val day = ((h + l - 7 * m + 114) % 31) + 1
        return LocalDate.of(year, month, day)
    }

    fun buildHolidaySetForYear(year: Int, customHolidays: List<HolidayEntity>): Set<LocalDate> {
        val easter = easterDate(year)
        val set = mutableSetOf(
            LocalDate.of(year, 1, 1),   // Confraternização
            LocalDate.of(year, 4, 21),  // Tiradentes
            LocalDate.of(year, 5, 1),   // Trabalho
            LocalDate.of(year, 9, 7),   // Independência
            LocalDate.of(year, 10, 12), // Aparecida
            LocalDate.of(year, 11, 2),  // Finados
            LocalDate.of(year, 11, 15), // Proclamação
            LocalDate.of(year, 11, 20), // Consciência Negra
            LocalDate.of(year, 12, 25), // Natal
            easter.minusDays(48),       // Carnaval seg
            easter.minusDays(47),       // Carnaval ter
            easter.minusDays(2),        // Sexta-feira Santa
            easter.plusDays(60),        // Corpus Christi
        )
        for (h in customHolidays) {
            runCatching {
                val dt = parseIso(h.date)
                if (h.isRecurringAnnual) {
                    set.add(LocalDate.of(year, dt.monthValue, dt.dayOfMonth.coerceAtMost(daysInMonth(year, dt.monthValue))))
                } else if (dt.year == year) {
                    set.add(dt)
                }
            }
        }
        return set
    }

    fun isBusinessDay(
        date: LocalDate,
        holidays: Set<LocalDate>,
        countSaturday: Boolean = false,
    ): Boolean {
        if (date.dayOfWeek == DayOfWeek.SUNDAY) return false
        if (!countSaturday && date.dayOfWeek == DayOfWeek.SATURDAY) return false
        if (date in holidays) return false
        return true
    }

    fun nthBusinessDayOfMonth(
        year: Int,
        month: Int,
        n: Int,
        customHolidays: List<HolidayEntity>,
        countSaturday: Boolean = false,
        postponeIfSaturday: Boolean = false,
    ): String {
        val holidays = buildHolidaySetForYear(year, customHolidays)
        val totalDays = daysInMonth(year, month)
        var count = 0
        var chosen = LocalDate.of(year, month, totalDays)
        for (d in 1..totalDays) {
            val dt = LocalDate.of(year, month, d)
            if (isBusinessDay(dt, holidays, countSaturday)) {
                count += 1
                if (count == n) {
                    chosen = dt
                    break
                }
            }
        }
        if (postponeIfSaturday && chosen.dayOfWeek == DayOfWeek.SATURDAY) {
            var next = chosen.plusDays(1)
            val nextHolidays = buildHolidaySetForYear(next.year, customHolidays)
            while (!isBusinessDay(next, nextHolidays, countSaturday = false)) {
                next = next.plusDays(1)
            }
            chosen = next
        }
        return chosen.format(ISO_FMT)
    }

    fun adjustFixedDayOfMonth(
        year: Int,
        month: Int,
        fixedDay: Int,
        customHolidays: List<HolidayEntity>,
        anticipateNonBusinessDay: Boolean = true,
    ): String {
        var dt = LocalDate.of(year, month, fixedDay.coerceIn(1, daysInMonth(year, month)))
        val holidays = buildHolidaySetForYear(year, customHolidays)
        if (!isBusinessDay(dt, holidays, countSaturday = false)) {
            val step = if (anticipateNonBusinessDay) -1L else 1L
            while (!isBusinessDay(dt, buildHolidaySetForYear(dt.year, customHolidays), countSaturday = false)) {
                dt = dt.plusDays(step)
            }
        }
        return dt.format(ISO_FMT)
    }
}
