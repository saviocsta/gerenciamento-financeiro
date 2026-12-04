package com.saviocsta.meubolso.nativefeatures

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import com.saviocsta.meubolso.data.local.TransactionEntity
import com.saviocsta.meubolso.domain.finance.CreditCardEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime

object ReminderScheduler {
    private const val PREFS = "meubolso_reminders"
    private const val KEY_ENABLED = "reminders_enabled"
    private const val KEY_IDS = "scheduled_ids"

    fun isEnabled(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ENABLED, false)

    fun setEnabled(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_ENABLED, enabled).apply()
        if (!enabled) cancelAll(context)
    }

    fun scheduleUpcomingBills(
        context: Context,
        transactions: List<TransactionEntity>,
        statementBills: List<CreditCardEngine.CardStatementBillEntry>,
        hideValues: Boolean,
    ): Int {
        cancelAll(context)
        if (!isEnabled(context)) return 0

        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return 0
        val nowMs = System.currentTimeMillis()
        val today = MoneyAndDates.todayIso()
        val maxIso = MoneyAndDates.addDaysIso(today, 14)

        val scheduledIds = mutableSetOf<String>()
        var nextId = 4100

        fun scheduleItem(title: String, body: String, dueIso: String) {
            runCatching {
                val dueDate = LocalDate.parse(dueIso)
                // Lembrete às 09:00 do dia anterior (ou no próprio dia se vencer amanhã/hoje)
                val targetDate = if (dueDate.minusDays(1).isBefore(LocalDate.now(MoneyAndDates.SAO_PAULO_ZONE))) {
                    dueDate
                } else {
                    dueDate.minusDays(1)
                }
                val triggerMs = ZonedDateTime.of(targetDate, LocalTime.of(9, 0), MoneyAndDates.SAO_PAULO_ZONE)
                    .toInstant()
                    .toEpochMilli()
                if (triggerMs <= nowMs) return

                val id = nextId++
                val intent = Intent(context, ReminderReceiver::class.java).apply {
                    putExtra(ReminderReceiver.EXTRA_ID, id)
                    putExtra(ReminderReceiver.EXTRA_TITLE, title)
                    putExtra(ReminderReceiver.EXTRA_BODY, body)
                }
                val pi = PendingIntent.getBroadcast(
                    context,
                    id,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMs, pi)
                scheduledIds.add(id.toString())
            }
        }

        transactions
            .filter {
                it.deletedAt == null &&
                    it.type == "expense" &&
                    it.status == "pending" &&
                    it.creditCardId == null &&
                    it.date in today..maxIso
            }
            .take(15)
            .forEach { tx ->
                val valStr = MoneyAndDates.formatBrl(tx.amountCents, hideValues = hideValues)
                scheduleItem(
                    title = "Conta próxima: ${tx.description}",
                    body = "Vence em ${MoneyAndDates.formatIsoBr(tx.date)} · $valStr",
                    dueIso = tx.date,
                )
            }

        statementBills
            .filter { it.pendingCents > 0L && it.dueDateIso in today..maxIso }
            .take(10)
            .forEach { bill ->
                val valStr = MoneyAndDates.formatBrl(bill.pendingCents, hideValues = hideValues)
                scheduleItem(
                    title = bill.description,
                    body = "Vence em ${MoneyAndDates.formatIsoBr(bill.dueDateIso)} · $valStr",
                    dueIso = bill.dueDateIso,
                )
            }

        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putStringSet(KEY_IDS, scheduledIds)
            .apply()
        return scheduledIds.size
    }

    fun cancelAll(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val ids = prefs.getStringSet(KEY_IDS, emptySet()).orEmpty()
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
        if (alarmManager != null) {
            for (raw in ids) {
                val id = raw.toIntOrNull() ?: continue
                val pi = PendingIntent.getBroadcast(
                    context,
                    id,
                    Intent(context, ReminderReceiver::class.java),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
                alarmManager.cancel(pi)
            }
        }
        prefs.edit().remove(KEY_IDS).apply()
    }
}
