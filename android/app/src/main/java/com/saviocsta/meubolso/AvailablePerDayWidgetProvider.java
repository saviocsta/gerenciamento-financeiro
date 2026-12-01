package com.saviocsta.meubolso;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

/**
 * Widget da tela inicial Android exibindo "Disponível por dia" + botão "+".
 * Respeita a preferência de ocultar valores ("•••••") e é limpo ao sair da conta.
 */
public class AvailablePerDayWidgetProvider extends AppWidgetProvider {
    public static final String PREFS_NAME = "meubolso_widget_prefs";
    public static final String KEY_VALUE_TEXT = "available_per_day_text";
    public static final String KEY_SUBTITLE = "cycle_label";
    public static final String KEY_HIDDEN = "values_hidden";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void refreshAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, AvailablePerDayWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateAppWidget(context, manager, id);
            }
        }
    }

    private static void updateAppWidget(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId
    ) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean hidden = prefs.getBoolean(KEY_HIDDEN, false);
        String rawValue = prefs.getString(KEY_VALUE_TEXT, "");
        String subtitle = prefs.getString(KEY_SUBTITLE, "Meu Bolso");

        String displayValue;
        if (rawValue == null || rawValue.trim().isEmpty()) {
            displayValue = "Abra o Meu Bolso";
        } else if (hidden) {
            displayValue = "•••••";
        } else {
            displayValue = rawValue;
        }

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_available_per_day);
        views.setTextViewText(R.id.widget_value, displayValue);
        views.setTextViewText(
            R.id.widget_subtitle,
            (subtitle != null && !subtitle.trim().isEmpty()) ? subtitle : "Meu Bolso"
        );

        // Toque no corpo do widget abre /inicio
        Intent openHomeIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("meubolso://app/inicio"));
        openHomeIntent.setClass(context, MainActivity.class);
        openHomeIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent homePi = PendingIntent.getActivity(
            context,
            1001,
            openHomeIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, homePi);

        // Toque no botão "+" abre /lancamentos?novo=1
        Intent quickAddIntent = new Intent(
            Intent.ACTION_VIEW,
            Uri.parse("meubolso://app/lancamentos?novo=1")
        );
        quickAddIntent.setClass(context, MainActivity.class);
        quickAddIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent addPi = PendingIntent.getActivity(
            context,
            1002,
            quickAddIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_add_button, addPi);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
