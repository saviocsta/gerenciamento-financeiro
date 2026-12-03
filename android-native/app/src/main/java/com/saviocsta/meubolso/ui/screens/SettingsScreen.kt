package com.saviocsta.meubolso.ui.screens

import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.BuildConfig
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.data.local.PlanEntity
import com.saviocsta.meubolso.data.sync.SyncStatus
import com.saviocsta.meubolso.nativefeatures.BankNotificationListenerService
import com.saviocsta.meubolso.nativefeatures.BiometricLockManager
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.StatusPill
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun SettingsScreen(
    email: String,
    plans: List<PlanEntity>,
    activePlan: PlanEntity?,
    syncStatus: SyncStatus,
    pendingSyncCount: Int,
    lastSyncAtMs: Long,
    hideValues: Boolean,
    biometricEnabled: Boolean,
    onSelectPlan: (String) -> Unit,
    onSyncNow: () -> Unit,
    onToggleHideValues: () -> Unit,
    onSetBiometricEnabled: (Boolean) -> Unit,
    onSignOut: () -> Unit,
) {
    val context = LocalContext.current
    val canUseBiometric = remember(context) { BiometricLockManager.canAuthenticate(context) }
    val notifAccessGranted = BankNotificationListenerService.isNotificationAccessEnabled(context)

    val lastSyncLabel = remember(lastSyncAtMs) {
        if (lastSyncAtMs <= 0L) {
            "Ainda não sincronizado"
        } else {
            val fmt = SimpleDateFormat("dd/MM HH:mm", Locale("pt", "BR"))
            "Última sincronização: ${fmt.format(Date(lastSyncAtMs))}"
        }
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        // Sincronização & Modo Offline
        item {
            MbCard(cornerRadius = 22.dp, contentPadding = 18.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        val isError = syncStatus is SyncStatus.Error
                        val isSyncing = syncStatus is SyncStatus.Syncing
                        Icon(
                            imageVector = if (pendingSyncCount == 0 && !isError) {
                                Icons.Rounded.CloudDone
                            } else {
                                Icons.Rounded.CloudOff
                            },
                            contentDescription = null,
                            tint = if (pendingSyncCount == 0 && !isError) MbColors.Accent else MbColors.Warning,
                            modifier = Modifier.size(22.dp),
                        )
                        Spacer(Modifier.width(10.dp))
                        Column {
                            Text(
                                text = when {
                                    isSyncing -> "Sincronizando..."
                                    pendingSyncCount > 0 -> "$pendingSyncCount alteração(ões) offline"
                                    isError -> "Modo offline ativo"
                                    else -> "100% sincronizado"
                                },
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Medium,
                                color = MbColors.Fg,
                            )
                            Text(lastSyncLabel, fontSize = 12.sp, color = MbColors.FgMuted)
                        }
                    }
                }
                Spacer(Modifier.height(12.dp))
                Button(
                    onClick = onSyncNow,
                    enabled = syncStatus !is SyncStatus.Syncing,
                    modifier = Modifier.fillMaxWidth().height(44.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MbColors.ActiveSurface,
                        contentColor = MbColors.Accent,
                    ),
                ) {
                    Icon(Icons.Rounded.Sync, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Sincronizar agora", fontSize = 13.sp, fontWeight = FontWeight.Medium)
                }
            }
        }

        // Planejamento ativo
        if (plans.isNotEmpty()) {
            item {
                MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                    Text("Planejamento ativo", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                    Spacer(Modifier.height(10.dp))
                    plans.forEachIndexed { idx, plan ->
                        if (idx > 0) {
                            Spacer(Modifier.height(8.dp))
                        }
                        val selected = plan.id == activePlan?.id
                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onSelectPlan(plan.id) },
                            shape = RoundedCornerShape(14.dp),
                            color = if (selected) MbColors.ActiveSurface else MbColors.Background,
                            border = BorderStroke(
                                if (selected) 1.dp else 0.5.dp,
                                if (selected) MbColors.Accent else MbColors.Border,
                            ),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(plan.name, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                                    Text(
                                        plan.description.ifBlank { "Planejamento financeiro" },
                                        fontSize = 11.sp,
                                        color = MbColors.FgMuted,
                                    )
                                }
                                if (selected) {
                                    Icon(Icons.Rounded.Check, contentDescription = "Ativo", tint = MbColors.Accent)
                                }
                            }
                        }
                    }
                }
            }
        }

        // Segurança e recursos nativos Android
        item {
            MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                Text("Privacidade e recursos nativos", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                Spacer(Modifier.height(12.dp))

                // Biometria
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Rounded.Fingerprint, contentDescription = null, tint = MbColors.Accent, modifier = Modifier.size(22.dp))
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Bloqueio por biometria", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                        Text(
                            if (canUseBiometric) "Exigir digital, rosto ou PIN ao abrir o app"
                            else "Configure biometria ou bloqueio de tela no Android",
                            fontSize = 12.sp,
                            color = MbColors.FgMuted,
                        )
                    }
                    Switch(
                        checked = biometricEnabled,
                        enabled = canUseBiometric,
                        onCheckedChange = onSetBiometricEnabled,
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = MbColors.AccentFg,
                            checkedTrackColor = MbColors.Accent,
                        ),
                    )
                }

                Spacer(Modifier.height(12.dp))
                HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                Spacer(Modifier.height(12.dp))

                // Ocultar valores
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Rounded.VisibilityOff, contentDescription = null, tint = MbColors.Accent, modifier = Modifier.size(22.dp))
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Ocultar valores", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                        Text("Esconde saldos, faturas e widget na tela inicial", fontSize = 12.sp, color = MbColors.FgMuted)
                    }
                    Switch(
                        checked = hideValues,
                        onCheckedChange = { onToggleHideValues() },
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = MbColors.AccentFg,
                            checkedTrackColor = MbColors.Accent,
                        ),
                    )
                }

                Spacer(Modifier.height(12.dp))
                HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                Spacer(Modifier.height(12.dp))

                // Leitor local de notificações bancárias
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Rounded.NotificationsActive, contentDescription = null, tint = MbColors.Accent, modifier = Modifier.size(22.dp))
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text("Notificações bancárias", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                            StatusPill(
                                text = if (notifAccessGranted) "Ativo" else "Opcional",
                                color = if (notifAccessGranted) MbColors.Success else MbColors.FgMuted,
                                backgroundColor = if (notifAccessGranted) MbColors.Success.copy(alpha = 0.14f) else MbColors.Background,
                            )
                        }
                        Text(
                            "Detecta compras e Pix de Nubank, PicPay, Inter, Itaú e outros 100% no celular para você aprovar com 1 toque.",
                            fontSize = 12.sp,
                            color = MbColors.FgMuted,
                        )
                    }
                }
                Spacer(Modifier.height(10.dp))
                OutlinedButton(
                    onClick = {
                        runCatching {
                            context.startActivity(
                                Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                            )
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(42.dp),
                    shape = RoundedCornerShape(50),
                    border = BorderStroke(0.5.dp, MbColors.Border),
                ) {
                    Text(
                        if (notifAccessGranted) "Gerenciar acesso a notificações" else "Ativar captura automática",
                        fontSize = 13.sp,
                        color = MbColors.Fg,
                    )
                }
            }
        }

        // Conta & Versão
        item {
            MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                Text("Conta conectada", fontSize = 12.sp, color = MbColors.FgMuted)
                Spacer(Modifier.height(4.dp))
                Text(email.ifBlank { "Usuário autenticado" }, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                Spacer(Modifier.height(4.dp))
                Text(
                    "Meu Bolso Nativo v${BuildConfig.VERSION_NAME} (Kotlin + Jetpack Compose + Offline-First)",
                    fontSize = 11.sp,
                    color = MbColors.FgMuted,
                )
                Spacer(Modifier.height(14.dp))
                OutlinedButton(
                    onClick = onSignOut,
                    modifier = Modifier.fillMaxWidth().height(44.dp),
                    shape = RoundedCornerShape(50),
                    border = BorderStroke(0.5.dp, MbColors.Danger.copy(alpha = 0.5f)),
                ) {
                    Icon(Icons.Rounded.Logout, contentDescription = null, tint = MbColors.Danger, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Sair da conta", color = MbColors.Danger, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}
