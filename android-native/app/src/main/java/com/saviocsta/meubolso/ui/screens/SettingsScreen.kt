package com.saviocsta.meubolso.ui.screens

import android.Manifest
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Alarm
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Event
import androidx.compose.material.icons.rounded.FileDownload
import androidx.compose.material.icons.rounded.FileUpload
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.HelpOutline
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.BuildConfig
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.data.local.HolidayEntity
import com.saviocsta.meubolso.data.local.PlanEntity
import com.saviocsta.meubolso.data.sync.SyncStatus
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.nativefeatures.AppUpdateState
import com.saviocsta.meubolso.nativefeatures.BankNotificationListenerService
import com.saviocsta.meubolso.nativefeatures.BiometricLockManager
import com.saviocsta.meubolso.nativefeatures.RemoteAndroidVersion
import com.saviocsta.meubolso.ui.components.AnimatedProgressBar
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.MbDateField
import com.saviocsta.meubolso.ui.components.MbSegmentedControl
import com.saviocsta.meubolso.ui.components.StatusPill
import com.saviocsta.meubolso.ui.components.bounceClick
import com.saviocsta.meubolso.ui.components.mbTextFieldColors
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    email: String,
    plans: List<PlanEntity>,
    activePlan: PlanEntity?,
    holidays: List<HolidayEntity>,
    syncStatus: SyncStatus,
    pendingSyncCount: Int,
    lastSyncAtMs: Long,
    hideValues: Boolean,
    isLightTheme: Boolean = false,
    biometricEnabled: Boolean,
    remindersEnabled: Boolean,
    updateState: AppUpdateState,
    onSelectPlan: (String) -> Unit,
    onSavePlan: (existingId: String?, name: String, description: String, initialBalanceCents: Long) -> Unit,
    onArchivePlan: (String) -> Unit,
    onSaveHoliday: (name: String, dateIso: String, isRecurringAnnual: Boolean) -> Unit,
    onDeleteHoliday: (String) -> Unit,
    onExportCsv: () -> Unit,
    onImportFileContent: (String) -> Unit,
    onSyncNow: () -> Unit,
    onToggleHideValues: () -> Unit,
    onSetLightTheme: (Boolean) -> Unit = {},
    onSetBiometricEnabled: (Boolean) -> Unit,
    onSetRemindersEnabled: (Boolean) -> Unit,
    onCheckUpdate: () -> Unit,
    onDownloadUpdate: (RemoteAndroidVersion) -> Unit,
    onInstallReadyUpdate: () -> Unit,
    onReopenOnboarding: () -> Unit = {},
    onSignOut: () -> Unit,
) {
    val context = LocalContext.current
    val canUseBiometric = remember(context) { BiometricLockManager.canAuthenticate(context) }
    val notifAccessGranted = BankNotificationListenerService.isNotificationAccessEnabled(context)

    var showNewPlanModal by remember { mutableStateOf(false) }
    var showNewHolidayModal by remember { mutableStateOf(false) }

    val notifPermLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) onSetRemindersEnabled(true)
    }

    val importPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            runCatching {
                val text = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                if (!text.isNullOrBlank()) onImportFileContent(text)
            }
        }
    }

    val lastSyncLabel = remember(lastSyncAtMs) {
        if (lastSyncAtMs <= 0L) "Ainda não sincronizado"
        else {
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
                val isError = syncStatus is SyncStatus.Error
                val isSyncing = syncStatus is SyncStatus.Syncing
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = if (pendingSyncCount == 0 && !isError) Icons.Rounded.CloudDone else Icons.Rounded.CloudOff,
                        contentDescription = null,
                        tint = if (pendingSyncCount == 0 && !isError) MbColors.AccentBright else MbColors.Warning,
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
                            fontWeight = FontWeight.SemiBold,
                            color = MbColors.Fg,
                        )
                        Text(lastSyncLabel, fontSize = 12.sp, color = MbColors.FgMuted)
                    }
                }
                Spacer(Modifier.height(12.dp))
                Button(
                    onClick = onSyncNow,
                    enabled = !isSyncing,
                    modifier = Modifier.fillMaxWidth().height(44.dp).bounceClick(0.97f),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.ActiveSurface, contentColor = MbColors.AccentBright),
                ) {
                    Icon(Icons.Rounded.Sync, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Sincronizar agora", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        // Atualização nativa in-app
        item {
            MbCard(cornerRadius = 22.dp, contentPadding = 18.dp) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.SystemUpdate, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(22.dp))
                    Spacer(Modifier.width(10.dp))
                    Column {
                        Text("Atualização do aplicativo", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                        Text("Instalada: v${BuildConfig.VERSION_NAME} (build ${BuildConfig.VERSION_CODE})", fontSize = 12.sp, color = MbColors.FgMuted)
                    }
                }
                Spacer(Modifier.height(12.dp))
                when (updateState) {
                    is AppUpdateState.Downloading -> {
                        val pct = (updateState.progress * 100).toInt().coerceIn(0, 100)
                        Text("Baixando v${updateState.release.versionName}... $pct%", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.AccentBright)
                        Spacer(Modifier.height(8.dp))
                        AnimatedProgressBar(progress = updateState.progress, color = MbColors.AccentBright, height = 7.dp)
                    }

                    is AppUpdateState.ReadyToInstall -> {
                        Button(
                            onClick = onInstallReadyUpdate,
                            modifier = Modifier.fillMaxWidth().height(44.dp).bounceClick(0.97f),
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                        ) {
                            Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text("Instalar v${updateState.release.versionName} agora", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }

                    is AppUpdateState.Available -> {
                        Button(
                            onClick = { onDownloadUpdate(updateState.release) },
                            modifier = Modifier.fillMaxWidth().height(44.dp).bounceClick(0.97f),
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                        ) {
                            Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text("Baixar e instalar v${updateState.release.versionName}", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }

                    else -> {
                        if (updateState is AppUpdateState.UpToDate) {
                            Text("Você já está na versão mais recente.", fontSize = 12.sp, color = MbColors.Success)
                            Spacer(Modifier.height(8.dp))
                        } else if (updateState is AppUpdateState.Error) {
                            Text(updateState.message, fontSize = 12.sp, color = MbColors.Danger)
                            Spacer(Modifier.height(8.dp))
                        }
                        OutlinedButton(
                            onClick = onCheckUpdate,
                            enabled = updateState !is AppUpdateState.Checking,
                            modifier = Modifier.fillMaxWidth().height(42.dp).bounceClick(0.97f),
                            shape = RoundedCornerShape(50),
                            border = BorderStroke(0.6.dp, MbColors.Border),
                        ) {
                            Icon(Icons.Rounded.Refresh, contentDescription = null, tint = MbColors.Fg, modifier = Modifier.size(17.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(if (updateState is AppUpdateState.Checking) "Verificando..." else "Procurar atualizações", fontSize = 13.sp, color = MbColors.Fg)
                        }
                    }
                }
            }
        }

        // Planejamentos (trocar, criar e arquivar)
        item {
            MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Planejamentos (${plans.size})", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                    OutlinedButton(
                        onClick = { showNewPlanModal = true },
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(0.6.dp, MbColors.Accent.copy(alpha = 0.5f)),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 2.dp),
                        modifier = Modifier.height(32.dp),
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Novo", fontSize = 12.sp, color = MbColors.AccentBright)
                    }
                }
                Spacer(Modifier.height(10.dp))
                plans.forEachIndexed { idx, plan ->
                    if (idx > 0) Spacer(Modifier.height(8.dp))
                    val selected = plan.id == activePlan?.id
                    Surface(
                        onClick = { onSelectPlan(plan.id) },
                        modifier = Modifier.fillMaxWidth().bounceClick(0.98f),
                        shape = RoundedCornerShape(14.dp),
                        color = if (selected) MbColors.ActiveSurface else MbColors.Background,
                        border = BorderStroke(if (selected) 1.dp else 0.5.dp, if (selected) MbColors.Accent else MbColors.Border),
                    ) {
                        Row(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(plan.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                                Text(plan.description.ifBlank { "Planejamento financeiro" }, fontSize = 11.sp, color = MbColors.FgMuted)
                            }
                            if (selected) {
                                Icon(Icons.Rounded.Check, contentDescription = "Ativo", tint = MbColors.AccentBright)
                            } else if (plans.size > 1) {
                                IconButton(onClick = { onArchivePlan(plan.id) }, modifier = Modifier.size(28.dp)) {
                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Arquivar", tint = MbColors.FgMuted, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }
                }
            }
        }

        // Aparência, Privacidade, Lembretes e Recursos Nativos Android
        item {
            MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                Text("Aparência, privacidade e recursos nativos", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                Spacer(Modifier.height(12.dp))

                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = if (isLightTheme) Icons.Rounded.LightMode else Icons.Rounded.DarkMode,
                        contentDescription = null,
                        tint = MbColors.AccentBright,
                        modifier = Modifier.size(22.dp),
                    )
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Tema do aplicativo", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                        Text(
                            if (isLightTheme) "Modo claro ativado" else "Modo escuro esmeralda (padrão)",
                            fontSize = 12.sp,
                            color = MbColors.FgMuted,
                        )
                    }
                }
                Spacer(Modifier.height(10.dp))
                MbSegmentedControl(
                    options = listOf("dark" to "Escuro", "light" to "Claro"),
                    selected = if (isLightTheme) "light" else "dark",
                    onSelect = { onSetLightTheme(it == "light") },
                )

                Spacer(Modifier.height(12.dp))
                HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                Spacer(Modifier.height(12.dp))

                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Fingerprint, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(22.dp))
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
                        colors = SwitchDefaults.colors(checkedThumbColor = MbColors.AccentFg, checkedTrackColor = MbColors.Accent),
                    )
                }

                Spacer(Modifier.height(12.dp))
                HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                Spacer(Modifier.height(12.dp))

                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Alarm, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(22.dp))
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Lembretes de vencimento", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                        Text("Notifica 1 dia antes de vencer contas e faturas (respeita ocultar valores)", fontSize = 12.sp, color = MbColors.FgMuted)
                    }
                    Switch(
                        checked = remindersEnabled,
                        onCheckedChange = { enable ->
                            if (enable && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                            } else {
                                onSetRemindersEnabled(enable)
                            }
                        },
                        colors = SwitchDefaults.colors(checkedThumbColor = MbColors.AccentFg, checkedTrackColor = MbColors.Accent),
                    )
                }

                Spacer(Modifier.height(12.dp))
                HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                Spacer(Modifier.height(12.dp))

                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.VisibilityOff, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(22.dp))
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Ocultar valores", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                        Text("Esconde saldos, faturas, lembretes e widget", fontSize = 12.sp, color = MbColors.FgMuted)
                    }
                    Switch(
                        checked = hideValues,
                        onCheckedChange = { onToggleHideValues() },
                        colors = SwitchDefaults.colors(checkedThumbColor = MbColors.AccentFg, checkedTrackColor = MbColors.Accent),
                    )
                }

                Spacer(Modifier.height(12.dp))
                HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                Spacer(Modifier.height(12.dp))

                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.NotificationsActive, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(22.dp))
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Notificações bancárias", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                            StatusPill(
                                text = if (notifAccessGranted) "Ativo" else "Opcional",
                                color = if (notifAccessGranted) MbColors.Success else MbColors.FgMuted,
                                backgroundColor = if (notifAccessGranted) MbColors.Success.copy(alpha = 0.14f) else MbColors.Background,
                            )
                        }
                        Text("Detecta compras e Pix 100% no celular para aprovar com 1 toque.", fontSize = 12.sp, color = MbColors.FgMuted)
                    }
                }
                Spacer(Modifier.height(10.dp))
                OutlinedButton(
                    onClick = {
                        runCatching {
                            context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(42.dp).bounceClick(0.97f),
                    shape = RoundedCornerShape(50),
                    border = BorderStroke(0.6.dp, MbColors.Border),
                ) {
                    Text(if (notifAccessGranted) "Gerenciar acesso a notificações" else "Ativar captura automática", fontSize = 13.sp, color = MbColors.Fg)
                }
            }
        }

        // Importar e Exportar dados (CSV / OFX / JSON)
        item {
            MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                Text("Importar e exportar dados", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                Spacer(Modifier.height(4.dp))
                Text("Exporte lançamentos em CSV ou importe extratos bancários OFX, CSV ou JSON.", fontSize = 12.sp, color = MbColors.FgMuted)
                Spacer(Modifier.height(12.dp))
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = onExportCsv,
                        modifier = Modifier.weight(1f).height(42.dp).bounceClick(0.97f),
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(0.6.dp, MbColors.Border),
                    ) {
                        Icon(Icons.Rounded.FileDownload, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("Exportar CSV", fontSize = 12.sp, color = MbColors.Fg)
                    }
                    OutlinedButton(
                        onClick = { importPicker.launch(arrayOf("*/*")) },
                        modifier = Modifier.weight(1f).height(42.dp).bounceClick(0.97f),
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(0.6.dp, MbColors.Accent.copy(alpha = 0.5f)),
                    ) {
                        Icon(Icons.Rounded.FileUpload, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("Importar", fontSize = 12.sp, color = MbColors.AccentBright)
                    }
                }
            }
        }

        // Feriados personalizados
        item {
            MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.Event, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Feriados locais (${holidays.size})", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                    }
                    OutlinedButton(
                        onClick = { showNewHolidayModal = true },
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(0.6.dp, MbColors.Border),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp),
                        modifier = Modifier.height(30.dp),
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = null, tint = MbColors.Fg, modifier = Modifier.size(14.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Adicionar", fontSize = 11.sp, color = MbColors.Fg)
                    }
                }
                if (holidays.isEmpty()) {
                    Spacer(Modifier.height(6.dp))
                    Text("Feriados nacionais do Brasil já são calculados automaticamente. Adicione feriados municipais/estaduais se desejar.", fontSize = 11.sp, color = MbColors.FgMuted)
                } else {
                    Spacer(Modifier.height(8.dp))
                    holidays.forEach { h ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(h.name, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                                Text(
                                    "${MoneyAndDates.formatIsoBr(h.date)}${if (h.isRecurringAnnual) " · Anual" else ""}",
                                    fontSize = 11.sp,
                                    color = MbColors.FgMuted,
                                )
                            }
                            IconButton(onClick = { onDeleteHoliday(h.id) }, modifier = Modifier.size(28.dp)) {
                                Icon(Icons.Rounded.DeleteOutline, contentDescription = "Remover", tint = MbColors.FgMuted, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }
            }
        }

        // Conta & Versão
        item {
            MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                Text("Conta conectada", fontSize = 12.sp, color = MbColors.FgMuted)
                Spacer(Modifier.height(4.dp))
                Text(email.ifBlank { "Usuário autenticado" }, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                Spacer(Modifier.height(4.dp))
                Text(
                    "Meu Bolso Nativo v${BuildConfig.VERSION_NAME} (Kotlin + Jetpack Compose + Offline-First)",
                    fontSize = 11.sp,
                    color = MbColors.FgMuted,
                )
                Spacer(Modifier.height(12.dp))
                OutlinedButton(
                    onClick = onReopenOnboarding,
                    modifier = Modifier.fillMaxWidth().height(42.dp).bounceClick(0.97f),
                    shape = RoundedCornerShape(50),
                    border = BorderStroke(0.6.dp, MbColors.Border),
                ) {
                    Icon(Icons.Rounded.HelpOutline, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Rever guia de introdução", color = MbColors.Fg, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                }
                Spacer(Modifier.height(10.dp))
                OutlinedButton(
                    onClick = onSignOut,
                    modifier = Modifier.fillMaxWidth().height(44.dp).bounceClick(0.97f),
                    shape = RoundedCornerShape(50),
                    border = BorderStroke(0.6.dp, MbColors.Danger.copy(alpha = 0.5f)),
                ) {
                    Icon(Icons.Rounded.Logout, contentDescription = null, tint = MbColors.Danger, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Sair da conta", color = MbColors.Danger, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    // Modal Novo Planejamento
    if (showNewPlanModal) {
        var name by remember { mutableStateOf("") }
        var desc by remember { mutableStateOf("") }
        var initBal by remember { mutableStateOf("") }
        ModalBottomSheet(onDismissRequest = { showNewPlanModal = false }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Novo planejamento", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nome") }, placeholder = { Text("Ex.: Casa, Viagem, Empresa") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                OutlinedTextField(value = desc, onValueChange = { desc = it }, label = { Text("Descrição (opcional)") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                OutlinedTextField(value = initBal, onValueChange = { initBal = it }, label = { Text("Saldo inicial (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                Button(
                    onClick = {
                        if (name.isNotBlank()) {
                            onSavePlan(null, name.trim(), desc.trim(), MoneyAndDates.parseBrlToCents(initBal))
                            showNewPlanModal = false
                        }
                    },
                    enabled = name.isNotBlank(),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text("Criar planejamento", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    // Modal Novo Feriado
    if (showNewHolidayModal) {
        val todayIso = remember { MoneyAndDates.todayIso() }
        var name by remember { mutableStateOf("") }
        var dateBr by remember { mutableStateOf(MoneyAndDates.formatIsoBr(todayIso)) }
        var dateError by remember { mutableStateOf<String?>(null) }
        var annual by remember { mutableStateOf(true) }
        ModalBottomSheet(onDismissRequest = { showNewHolidayModal = false }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .imePadding()
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 28.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("Novo feriado local", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nome do feriado") }, placeholder = { Text("Ex.: Aniversário da cidade") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                MbDateField(
                    valueBr = dateBr,
                    onValueBrChange = {
                        dateBr = it
                        dateError = null
                    },
                    todayIso = todayIso,
                    label = "Data do feriado",
                    errorText = dateError,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Repete todos os anos", fontSize = 14.sp, color = MbColors.Fg)
                    Switch(checked = annual, onCheckedChange = { annual = it }, colors = SwitchDefaults.colors(checkedThumbColor = MbColors.AccentFg, checkedTrackColor = MbColors.Accent))
                }
                Button(
                    onClick = {
                        val validDate = MoneyAndDates.parseBrDateToIso(dateBr)
                        dateError = if (validDate == null) "Use dd/mm/aaaa." else null
                        if (name.isNotBlank() && validDate != null) {
                            onSaveHoliday(name.trim(), validDate, annual)
                            showNewHolidayModal = false
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text("Salvar feriado", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
