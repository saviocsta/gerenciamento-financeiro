package com.saviocsta.meubolso;

import android.Manifest;
import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.biometric.BiometricManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONObject;

/**
 * Plugin nativo do Meu Bolso para:
 * - Sincronizar e limpar o widget da tela inicial (respeitando "ocultar valores")
 * - Ativar/desativar bloqueio por biometria na abertura do app
 * - Agendar e cancelar lembretes locais de contas e faturas (pedindo permissão só ao ativar)
 */
@CapacitorPlugin(
    name = "MeuBolsoNative",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class MeuBolsoNativePlugin extends Plugin {
    public static final String SECURITY_PREFS = "meubolso_security_prefs";
    public static final String KEY_BIOMETRIC_ENABLED = "biometric_enabled";
    private static final String REMINDERS_PREFS = "meubolso_reminders_prefs";
    private static final String KEY_SCHEDULED_IDS = "scheduled_ids";

    @PluginMethod
    public void syncWidget(PluginCall call) {
        Context ctx = getContext();
        String valueText = call.getString("availablePerDayText", "");
        String cycleLabel = call.getString("cycleLabel", "Meu Bolso");
        boolean hidden = Boolean.TRUE.equals(call.getBoolean("hidden", false));

        SharedPreferences prefs = ctx.getSharedPreferences(
            AvailablePerDayWidgetProvider.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        prefs.edit()
            .putString(AvailablePerDayWidgetProvider.KEY_VALUE_TEXT, valueText)
            .putString(AvailablePerDayWidgetProvider.KEY_SUBTITLE, cycleLabel)
            .putBoolean(AvailablePerDayWidgetProvider.KEY_HIDDEN, hidden)
            .apply();

        AvailablePerDayWidgetProvider.refreshAllWidgets(ctx);
        call.resolve();
    }

    @PluginMethod
    public void clearWidget(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(
            AvailablePerDayWidgetProvider.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        prefs.edit().clear().apply();
        AvailablePerDayWidgetProvider.refreshAllWidgets(ctx);
        call.resolve();
    }

    /**
     * Verifica de forma compatível com Android 9..15 se há impressão digital,
     * reconhecimento facial ou bloqueio de tela (PIN/padrão/senha) configurado.
     */
    public static boolean isDeviceAuthenticationAvailable(Context ctx) {
        if (ctx == null) {
            return false;
        }
        try {
            BiometricManager bm = BiometricManager.from(ctx);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                if (
                    bm.canAuthenticate(
                        BiometricManager.Authenticators.BIOMETRIC_STRONG |
                        BiometricManager.Authenticators.BIOMETRIC_WEAK |
                        BiometricManager.Authenticators.DEVICE_CREDENTIAL
                    ) == BiometricManager.BIOMETRIC_SUCCESS
                ) {
                    return true;
                }
                if (
                    bm.canAuthenticate(
                        BiometricManager.Authenticators.BIOMETRIC_WEAK |
                        BiometricManager.Authenticators.DEVICE_CREDENTIAL
                    ) == BiometricManager.BIOMETRIC_SUCCESS
                ) {
                    return true;
                }
                if (
                    bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) ==
                    BiometricManager.BIOMETRIC_SUCCESS
                ) {
                    return true;
                }
                if (
                    bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) ==
                    BiometricManager.BIOMETRIC_SUCCESS
                ) {
                    return true;
                }
                if (
                    bm.canAuthenticate(BiometricManager.Authenticators.DEVICE_CREDENTIAL) ==
                    BiometricManager.BIOMETRIC_SUCCESS
                ) {
                    return true;
                }
            } else {
                if (
                    bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) ==
                    BiometricManager.BIOMETRIC_SUCCESS
                ) {
                    return true;
                }
                if (
                    bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) ==
                    BiometricManager.BIOMETRIC_SUCCESS
                ) {
                    return true;
                }
            }
        } catch (Exception ignored) {
            // Segue para a verificação do KeyguardManager como fallback seguro
        }

        try {
            KeyguardManager km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null && km.isDeviceSecure()) {
                return true;
            }
        } catch (Exception ignored) {
        }

        return false;
    }

    @PluginMethod
    public void getBiometricStatus(PluginCall call) {
        Context ctx = getContext();
        boolean available = isDeviceAuthenticationAvailable(ctx);
        SharedPreferences prefs = ctx.getSharedPreferences(SECURITY_PREFS, Context.MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(KEY_BIOMETRIC_ENABLED, false);

        JSObject ret = new JSObject();
        ret.put("available", available);
        ret.put("enabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void setBiometricEnabled(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        SharedPreferences prefs = getContext().getSharedPreferences(SECURITY_PREFS, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_BIOMETRIC_ENABLED, enabled).apply();

        JSObject ret = new JSObject();
        ret.put("enabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void getNotificationPermissionStatus(PluginCall call) {
        boolean granted = isNotificationPermissionGranted();
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        if (isNotificationPermissionGranted()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("notifications", call, "onNotificationPermissionResult");
    }

    @PermissionCallback
    private void onNotificationPermissionResult(PluginCall call) {
        boolean granted = getPermissionState("notifications") == PermissionState.GRANTED;
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void scheduleReminders(PluginCall call) {
        Context ctx = getContext();
        cancelAllScheduledAlarms(ctx);

        JSArray items = call.getArray("items");
        if (items == null) {
            call.resolve();
            return;
        }

        AlarmManager alarmManager = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            call.resolve();
            return;
        }

        long now = System.currentTimeMillis();
        Set<String> newIds = new HashSet<>();

        for (int i = 0; i < items.length(); i++) {
            try {
                JSONObject obj = items.getJSONObject(i);
                int id = obj.optInt("id", 3000 + i);
                long triggerAtMs = obj.optLong("triggerAtMs", 0L);
                String title = obj.optString("title", "Lembrete Meu Bolso");
                String body = obj.optString("body", "");
                String route = obj.optString("route", "/lancamentos");

                if (triggerAtMs <= now) continue;

                Intent intent = new Intent(ctx, ReminderReceiver.class);
                intent.putExtra(ReminderReceiver.EXTRA_ID, id);
                intent.putExtra(ReminderReceiver.EXTRA_TITLE, title);
                intent.putExtra(ReminderReceiver.EXTRA_BODY, body);
                intent.putExtra(ReminderReceiver.EXTRA_ROUTE, route);

                PendingIntent pi = PendingIntent.getBroadcast(
                    ctx,
                    id,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );

                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                newIds.add(String.valueOf(id));
            } catch (Exception ignored) {
                // Ignora item malformado individual sem interromper os demais
            }
        }

        SharedPreferences prefs = ctx.getSharedPreferences(REMINDERS_PREFS, Context.MODE_PRIVATE);
        prefs.edit().putStringSet(KEY_SCHEDULED_IDS, newIds).apply();

        JSObject ret = new JSObject();
        ret.put("scheduledCount", newIds.size());
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelAllReminders(PluginCall call) {
        cancelAllScheduledAlarms(getContext());
        call.resolve();
    }

    private boolean isNotificationPermissionGranted() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return true;
        }
        return (
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    private static void cancelAllScheduledAlarms(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(REMINDERS_PREFS, Context.MODE_PRIVATE);
        Set<String> oldIds = prefs.getStringSet(KEY_SCHEDULED_IDS, null);
        AlarmManager alarmManager = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (oldIds != null && alarmManager != null) {
            for (String idStr : oldIds) {
                try {
                    int id = Integer.parseInt(idStr);
                    Intent intent = new Intent(ctx, ReminderReceiver.class);
                    PendingIntent pi = PendingIntent.getBroadcast(
                        ctx,
                        id,
                        intent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    );
                    alarmManager.cancel(pi);
                } catch (Exception ignored) {
                }
            }
        }
        prefs.edit().remove(KEY_SCHEDULED_IDS).apply();
    }
}
