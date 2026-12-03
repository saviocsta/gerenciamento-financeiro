package com.saviocsta.meubolso.nativefeatures

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.saviocsta.meubolso.data.local.BankNotificationDraftEntity
import com.saviocsta.meubolso.data.local.MeuBolsoDatabase
import com.saviocsta.meubolso.domain.finance.BankNotificationParser
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.security.MessageDigest

class BankNotificationListenerService : NotificationListenerService() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val notification = sbn?.notification ?: return
        val pkg = sbn.packageName ?: return
        if (pkg !in BankNotificationParser.SUPPORTED_BANK_PACKAGES) return

        val extras = notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
        val text = (bigText ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()).orEmpty()
        if (title.isBlank() && text.isBlank()) return

        val parsed = BankNotificationParser.parseNotification(pkg, title, text) ?: return

        val minuteBucket = System.currentTimeMillis() / 60_000L
        val rawKey = "$pkg|$title|$text|$minuteBucket"
        val draftId = sha256Short(rawKey)

        val draft = BankNotificationDraftEntity(
            id = draftId,
            bankPackage = pkg,
            bankLabel = parsed.bankLabel,
            rawTitle = title.take(140),
            rawText = text.take(280),
            suggestedDescription = parsed.description,
            suggestedAmountCents = parsed.amountCents,
            suggestedType = parsed.type,
            suggestedPaymentMethod = parsed.paymentMethod,
            suggestedDate = MoneyAndDates.todayIso(),
            capturedAtMs = System.currentTimeMillis(),
            status = "pending",
        )

        serviceScope.launch {
            runCatching {
                MeuBolsoDatabase.getInstance(applicationContext)
                    .dao()
                    .insertBankDraft(draft)
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        serviceScope.cancel()
    }

    companion object {
        fun isNotificationAccessEnabled(context: Context): Boolean {
            val flat = Settings.Secure.getString(
                context.contentResolver,
                "enabled_notification_listeners",
            ) ?: return false
            val target = ComponentName(context, BankNotificationListenerService::class.java).flattenToString()
            return flat.split(":").any { it.equals(target, ignoreCase = true) || it.contains(context.packageName) }
        }

        private fun sha256Short(input: String): String {
            val bytes = MessageDigest.getInstance("SHA-256").digest(input.toByteArray())
            return bytes.take(12).joinToString("") { "%02x".format(it) }
        }
    }
}
