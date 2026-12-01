package com.saviocsta.meubolso;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;

/**
 * Receiver de lembretes locais agendados para vencimento de contas e faturas.
 */
public class ReminderReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "meubolso_reminders";
    public static final String EXTRA_ID = "reminder_id";
    public static final String EXTRA_TITLE = "reminder_title";
    public static final String EXTRA_BODY = "reminder_body";
    public static final String EXTRA_ROUTE = "reminder_route";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        int notificationId = intent.getIntExtra(EXTRA_ID, 2000);
        String title = intent.getStringExtra(EXTRA_TITLE);
        String body = intent.getStringExtra(EXTRA_BODY);
        String route = intent.getStringExtra(EXTRA_ROUTE);
        if (title == null || title.trim().isEmpty()) {
            title = "Lembrete Meu Bolso";
        }
        if (body == null || body.trim().isEmpty()) {
            body = "Você tem uma conta ou fatura próxima do vencimento.";
        }
        String safeRoute = (route != null && route.startsWith("/")) ? route : "/lancamentos";

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Lembretes de contas e faturas",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("Avisos configuráveis antes do vencimento de contas e faturas.");
            nm.createNotificationChannel(channel);
        }

        Intent openIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("meubolso://app" + safeRoute));
        openIntent.setClass(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
            context,
            notificationId,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setContentIntent(pi);

        try {
            nm.notify(notificationId, builder.build());
        } catch (SecurityException ignored) {
            // Sem permissão POST_NOTIFICATIONS no Android 13+
        }
    }
}
