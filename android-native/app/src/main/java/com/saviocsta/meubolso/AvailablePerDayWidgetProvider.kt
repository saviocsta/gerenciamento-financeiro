package com.saviocsta.meubolso

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

class AvailablePerDayWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        for (widgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, widgetId)
        }
    }

    companion object {
        private const val PREFS_NAME = "meubolso_widget_prefs"
        private const val KEY_VALUE = "available_per_day"
        private const val KEY_SUBTITLE = "subtitle"
        private const val KEY_HIDDEN = "hidden"

        fun updateWidgetData(
            context: Context,
            valueText: String,
            subtitle: String,
            hidden: Boolean,
        ) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit()
                .putString(KEY_VALUE, valueText)
                .putString(KEY_SUBTITLE, subtitle)
                .putBoolean(KEY_HIDDEN, hidden)
                .apply()

            val manager = AppWidgetManager.getInstance(context)
            val component = ComponentName(context, AvailablePerDayWidgetProvider::class.java)
            val ids = manager.getAppWidgetIds(component)
            for (id in ids) {
                updateAppWidget(context, manager, id)
            }
        }

        private fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int,
        ) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val rawValue = prefs.getString(KEY_VALUE, "") ?: ""
            val subtitle = prefs.getString(KEY_SUBTITLE, "Meu Bolso") ?: "Meu Bolso"
            val hidden = prefs.getBoolean(KEY_HIDDEN, false)

            val displayValue = when {
                rawValue.isBlank() -> "Abra o Meu Bolso"
                hidden -> "R$ •••••"
                else -> rawValue
            }

            val views = RemoteViews(context.packageName, R.layout.widget_available_per_day)
            views.setTextViewText(R.id.widget_value, displayValue)
            views.setTextViewText(R.id.widget_subtitle, subtitle)

            val openAppIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val openAppPending = PendingIntent.getActivity(
                context,
                1001,
                openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.widget_root, openAppPending)

            val quickAddIntent = Intent(Intent.ACTION_VIEW, Uri.parse("meubolso://app/lancamentos?novo=1")).apply {
                setClass(context, MainActivity::class.java)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val quickAddPending = PendingIntent.getActivity(
                context,
                1002,
                quickAddIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.widget_add_button, quickAddPending)

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
