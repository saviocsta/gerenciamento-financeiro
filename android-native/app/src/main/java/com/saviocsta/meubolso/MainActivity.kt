package com.saviocsta.meubolso

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalance
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.TrendingUp
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.lifecycleScope
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.core.theme.MeuBolsoTheme
import com.saviocsta.meubolso.data.local.TransactionEntity
import com.saviocsta.meubolso.data.sync.SyncStatus
import com.saviocsta.meubolso.domain.finance.ParsedQuickEntry
import com.saviocsta.meubolso.nativefeatures.AppUpdateState
import com.saviocsta.meubolso.nativefeatures.BiometricLockManager
import com.saviocsta.meubolso.ui.MainViewModel
import com.saviocsta.meubolso.ui.components.AnimatedProgressBar
import com.saviocsta.meubolso.ui.components.OnboardingOverlay
import com.saviocsta.meubolso.ui.components.QuickEntryBottomSheet
import com.saviocsta.meubolso.ui.components.TransactionFormBottomSheet
import com.saviocsta.meubolso.ui.components.bounceClick
import com.saviocsta.meubolso.ui.screens.AccountsCardsScreen
import com.saviocsta.meubolso.ui.screens.AiAssistantScreen
import com.saviocsta.meubolso.ui.screens.ForecastScreen
import com.saviocsta.meubolso.ui.screens.HomeScreen
import com.saviocsta.meubolso.ui.screens.LoginScreen
import com.saviocsta.meubolso.ui.screens.ReportsScreen
import com.saviocsta.meubolso.ui.screens.SalaryScreen
import com.saviocsta.meubolso.ui.screens.SettingsScreen
import com.saviocsta.meubolso.ui.screens.TransactionsScreen
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

private enum class MainTab(
    val label: String,
    val icon: ImageVector,
) {
    HOME("Início", Icons.Rounded.Home),
    SALARY("Salário", Icons.Rounded.Payments),
    TRANSACTIONS("Gastos", Icons.Rounded.ReceiptLong),
    FORECAST("Previsão", Icons.Rounded.TrendingUp),
}

private enum class OverlayPage(val title: String) {
    NONE(""),
    ACCOUNTS("Contas"),
    SETTINGS("Configurações"),
    REPORTS("Relatórios"),
    AI("Assistente IA"),
}

class MainActivity : AppCompatActivity() {

    private val viewModel: MainViewModel by viewModels()
    private val openNewTxSignal = MutableStateFlow(0)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        handleIncomingIntent(intent)

        setContent {
            val isLightTheme by viewModel.isLightTheme.collectAsState()
            LaunchedEffect(isLightTheme) {
                enableEdgeToEdge(
                    statusBarStyle = if (isLightTheme) {
                        SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT)
                    } else {
                        SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
                    },
                    navigationBarStyle = if (isLightTheme) {
                        SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT)
                    } else {
                        SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
                    },
                )
            }
            MeuBolsoTheme(isLightTheme = isLightTheme) {
                MeuBolsoRoot(
                    activity = this,
                    viewModel = viewModel,
                    openNewTxSignal = openNewTxSignal,
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        val data: Uri = intent?.data ?: return
        val scheme = data.scheme ?: return
        if (!scheme.equals("meubolso", ignoreCase = true)) return

        when (data.host?.lowercase()) {
            "auth" -> {
                val fragment = data.fragment.orEmpty()
                val params = parseUrlParams(fragment.ifBlank { data.encodedQuery.orEmpty() })
                val accessToken = params["access_token"]
                val refreshToken = params["refresh_token"].orEmpty()
                if (!accessToken.isNullOrBlank()) {
                    lifecycleScope.launch {
                        val res = viewModel.supabase.completeOAuthSession(accessToken, refreshToken)
                        if (res.isSuccess) {
                            viewModel.syncNow()
                        } else {
                            viewModel.showToast(res.exceptionOrNull()?.message ?: "Erro ao concluir login Google.")
                        }
                    }
                }
            }
            "app" -> {
                if (data.getQueryParameter("novo") == "1") {
                    openNewTxSignal.value = openNewTxSignal.value + 1
                }
            }
        }
    }

    private fun parseUrlParams(raw: String): Map<String, String> {
        if (raw.isBlank()) return emptyMap()
        return raw.split("&")
            .mapNotNull { part ->
                val idx = part.indexOf('=')
                if (idx <= 0) return@mapNotNull null
                val k = Uri.decode(part.substring(0, idx))
                val v = Uri.decode(part.substring(idx + 1))
                k to v
            }
            .toMap()
    }
}

@Composable
private fun MeuBolsoRoot(
    activity: AppCompatActivity,
    viewModel: MainViewModel,
    openNewTxSignal: MutableStateFlow<Int>,
) {
    val session by viewModel.session.collectAsState()
    val biometricEnabled by viewModel.biometricEnabled.collectAsState()
    val remindersEnabled by viewModel.remindersEnabled.collectAsState()
    val hideValues by viewModel.hideValues.collectAsState()
    val isLightTheme by viewModel.isLightTheme.collectAsState()
    val showOnboarding by viewModel.showOnboarding.collectAsState()
    val planGoals by viewModel.planGoals.collectAsState()
    val syncStatus by viewModel.syncStatus.collectAsState()
    val pendingSyncCount by viewModel.pendingSyncCount.collectAsState()
    val lastSyncAtMs by viewModel.lastSyncAtMs.collectAsState()
    val plans by viewModel.plans.collectAsState()
    val activePlan by viewModel.activePlan.collectAsState()
    val dashboard by viewModel.dashboard.collectAsState()
    val trashTransactions by viewModel.trashTransactions.collectAsState()
    val pendingBankDrafts by viewModel.pendingBankDrafts.collectAsState()
    val toastMessage by viewModel.toastMessage.collectAsState()
    val updateState by viewModel.updateState.collectAsState()
    val aiMessages by viewModel.aiMessages.collectAsState()
    val aiLoading by viewModel.aiLoading.collectAsState()
    val newTxTrigger by openNewTxSignal.collectAsState()
    val haptic = LocalHapticFeedback.current

    var unlocked by remember(session?.userId, biometricEnabled) {
        mutableStateOf(!biometricEnabled || session == null)
    }

    LaunchedEffect(session?.userId, biometricEnabled, unlocked) {
        if (session != null && biometricEnabled && !unlocked) {
            BiometricLockManager.authenticate(
                activity = activity,
                onSuccess = { unlocked = true },
                onError = { },
            )
        }
    }

    if (session == null) {
        LoginScreen(
            supabase = viewModel.supabase,
            onAuthenticated = { viewModel.syncNow() },
        )
        return
    }

    if (biometricEnabled && !unlocked) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(MbColors.Background)
                .padding(32.dp),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(76.dp)
                        .clip(CircleShape)
                        .background(MbColors.HeroGradient),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.Fingerprint, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(42.dp))
                }
                Text("Meu Bolso bloqueado", fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                Text("Confirme sua biometria ou PIN para acessar seus dados financeiros.", fontSize = 13.sp, color = MbColors.FgMuted)
                Button(
                    onClick = {
                        BiometricLockManager.authenticate(
                            activity = activity,
                            onSuccess = { unlocked = true },
                            onError = { viewModel.showToast(it) },
                        )
                    },
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                    modifier = Modifier.bounceClick(0.95f),
                ) {
                    Text("Desbloquear agora", fontWeight = FontWeight.SemiBold)
                }
            }
        }
        return
    }

    var currentTab by remember { mutableStateOf(MainTab.HOME) }
    var accountsSubTab by remember { mutableStateOf("accounts") }
    var overlayPage by remember { mutableStateOf(OverlayPage.NONE) }

    var showQuickEntry by remember { mutableStateOf(false) }
    var showTxForm by remember { mutableStateOf(false) }
    var salaryAddTrigger by remember { mutableIntStateOf(0) }
    var addAccountTrigger by remember { mutableIntStateOf(0) }
    var editingTx by remember { mutableStateOf<TransactionEntity?>(null) }
    var presetTxDate by remember { mutableStateOf<String?>(null) }
    var quickPresetForForm by remember { mutableStateOf<ParsedQuickEntry?>(null) }

    val snackbarHostState = remember { SnackbarHostState() }

    BackHandler(enabled = overlayPage != OverlayPage.NONE) {
        overlayPage = OverlayPage.NONE
    }

    val syncInfinite = rememberInfiniteTransition(label = "syncSpin")
    val syncSpinAngle by syncInfinite.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(animation = tween(900, easing = LinearEasing), repeatMode = RepeatMode.Restart),
        label = "syncAngle",
    )

    val fabRotation by animateFloatAsState(
        targetValue = if (showTxForm) 45f else 0f,
        animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
        label = "fabRot",
    )

    LaunchedEffect(toastMessage) {
        val msg = toastMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.dismissToast()
        }
    }

    LaunchedEffect(newTxTrigger) {
        if (newTxTrigger > 0) {
            overlayPage = OverlayPage.NONE
            currentTab = MainTab.TRANSACTIONS
            editingTx = null
            quickPresetForForm = null
            presetTxDate = dashboard.todayIso
            showTxForm = true
        }
    }

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background),
        containerColor = MbColors.Background,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        snackbarHost = {
            SnackbarHost(
                hostState = snackbarHostState,
                modifier = Modifier
                    .navigationBarsPadding()
                    .padding(bottom = 62.dp),
            )
        },
        topBar = {
            Surface(
                color = MbColors.Background,
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding(),
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (overlayPage != OverlayPage.NONE) {
                            IconButton(
                                onClick = { overlayPage = OverlayPage.NONE },
                                modifier = Modifier.size(34.dp),
                            ) {
                                Icon(
                                    Icons.Rounded.ArrowBack,
                                    contentDescription = "Voltar",
                                    tint = MbColors.Fg,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                            Spacer(Modifier.width(4.dp))
                            Text(
                                text = overlayPage.title,
                                fontSize = 19.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = MbColors.Fg,
                                modifier = Modifier.weight(1f),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (overlayPage == OverlayPage.ACCOUNTS) {
                                IconButton(
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        viewModel.toggleHideValues()
                                    },
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    Icon(
                                        imageVector = if (hideValues) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                        contentDescription = if (hideValues) "Mostrar valores" else "Ocultar valores",
                                        tint = if (hideValues) MbColors.AccentBright else MbColors.FgMuted,
                                        modifier = Modifier.size(19.dp),
                                    )
                                }
                                IconButton(
                                    onClick = { viewModel.syncNow() },
                                    enabled = syncStatus !is SyncStatus.Syncing,
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Sync,
                                        contentDescription = "Sincronizar",
                                        tint = if (syncStatus is SyncStatus.Syncing) MbColors.AccentBright else MbColors.FgMuted,
                                        modifier = Modifier
                                            .size(19.dp)
                                            .rotate(if (syncStatus is SyncStatus.Syncing) syncSpinAngle else 0f),
                                    )
                                }
                            }
                        } else {
                            Column(modifier = Modifier.weight(1f)) {
                                AnimatedContent(
                                    targetState = currentTab.label,
                                    transitionSpec = { fadeIn(tween(180)) togetherWith fadeOut(tween(120)) },
                                    label = "topBarTitle",
                                ) { title ->
                                    Text(
                                        text = title,
                                        fontSize = 19.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = MbColors.Fg,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    val dotColor by animateColorAsState(
                                        targetValue = when {
                                            syncStatus is SyncStatus.Syncing -> MbColors.AccentBright
                                            pendingSyncCount > 0 || syncStatus is SyncStatus.Error -> MbColors.Warning
                                            else -> MbColors.Success
                                        },
                                        label = "syncDot",
                                    )
                                    Box(modifier = Modifier.size(7.dp).clip(CircleShape).background(dotColor))
                                    Text(
                                        text = buildString {
                                            append(activePlan?.name ?: "Meu Bolso")
                                            if (pendingSyncCount > 0) append(" · $pendingSyncCount offline")
                                        },
                                        fontSize = 11.sp,
                                        color = MbColors.FgMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Surface(
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        accountsSubTab = "accounts"
                                        overlayPage = OverlayPage.ACCOUNTS
                                    },
                                    shape = CircleShape,
                                    color = MbColors.Surface,
                                    border = BorderStroke(0.75.dp, MbColors.Border),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.AccountBalance,
                                            contentDescription = null,
                                            tint = MbColors.AccentBright,
                                            modifier = Modifier.size(15.dp),
                                        )
                                        Text(
                                            text = "Contas",
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Medium,
                                            color = MbColors.Fg,
                                            maxLines = 1,
                                        )
                                    }
                                }
                                IconButton(
                                    onClick = { overlayPage = OverlayPage.AI },
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    Icon(
                                        Icons.Rounded.AutoAwesome,
                                        contentDescription = "Assistente IA",
                                        tint = MbColors.Purple,
                                        modifier = Modifier.size(19.dp),
                                    )
                                }
                                IconButton(
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        viewModel.toggleHideValues()
                                    },
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    Icon(
                                        imageVector = if (hideValues) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                        contentDescription = if (hideValues) "Mostrar valores" else "Ocultar valores",
                                        tint = if (hideValues) MbColors.AccentBright else MbColors.FgMuted,
                                        modifier = Modifier.size(19.dp),
                                    )
                                }
                                IconButton(
                                    onClick = { viewModel.syncNow() },
                                    enabled = syncStatus !is SyncStatus.Syncing,
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Sync,
                                        contentDescription = "Sincronizar",
                                        tint = if (syncStatus is SyncStatus.Syncing) MbColors.AccentBright else MbColors.FgMuted,
                                        modifier = Modifier
                                            .size(19.dp)
                                            .rotate(if (syncStatus is SyncStatus.Syncing) syncSpinAngle else 0f),
                                    )
                                }
                                IconButton(
                                    onClick = { overlayPage = OverlayPage.SETTINGS },
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    Icon(
                                        Icons.Rounded.Settings,
                                        contentDescription = "Configurações",
                                        tint = MbColors.FgMuted,
                                        modifier = Modifier.size(19.dp),
                                    )
                                }
                            }
                        }
                    }

                    // Banner animado de atualização nativa in-app
                    val showBanner = overlayPage == OverlayPage.NONE && (
                        updateState is AppUpdateState.Available ||
                            updateState is AppUpdateState.Downloading ||
                            updateState is AppUpdateState.ReadyToInstall
                        )
                    AnimatedVisibility(
                        visible = showBanner,
                        enter = expandVertically(tween(240)) + fadeIn(tween(200)),
                        exit = shrinkVertically(tween(200)) + fadeOut(tween(160)),
                    ) {
                        Surface(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                            shape = RoundedCornerShape(16.dp),
                            color = MbColors.ActiveSurface,
                            border = BorderStroke(0.75.dp, MbColors.Accent.copy(alpha = 0.55f)),
                        ) {
                            when (val st = updateState) {
                                is AppUpdateState.Available -> {
                                    Row(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Icon(Icons.Rounded.Download, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(18.dp))
                                        Spacer(Modifier.width(8.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("Nova versão v${st.release.versionName}", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                                            Text("Baixa e instala direto no app", fontSize = 11.sp, color = MbColors.FgMuted)
                                        }
                                        Button(
                                            onClick = { viewModel.downloadAndInstallUpdate(st.release) },
                                            shape = RoundedCornerShape(50),
                                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                                            modifier = Modifier.height(34.dp),
                                        ) {
                                            Text("Atualizar", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                        IconButton(onClick = { viewModel.dismissUpdateBanner() }, modifier = Modifier.size(28.dp)) {
                                            Icon(Icons.Rounded.Close, contentDescription = "Fechar", tint = MbColors.FgMuted, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }

                                is AppUpdateState.Downloading -> {
                                    Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                                        Text("Baixando v${st.release.versionName}... ${(st.progress * 100).toInt()}%", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = MbColors.AccentBright)
                                        Spacer(Modifier.height(6.dp))
                                        AnimatedProgressBar(progress = st.progress, color = MbColors.AccentBright, height = 6.dp)
                                    }
                                }

                                is AppUpdateState.ReadyToInstall -> {
                                    Row(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Text("v${st.release.versionName} pronta!", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Success, modifier = Modifier.weight(1f))
                                        Button(
                                            onClick = { viewModel.triggerInstallReadyApk() },
                                            shape = RoundedCornerShape(50),
                                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                                            modifier = Modifier.height(34.dp),
                                        ) {
                                            Text("Instalar", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                }

                                else -> Unit
                            }
                        }
                    }
                }
            }
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            AnimatedContent(
                targetState = overlayPage,
                transitionSpec = {
                    if (targetState != OverlayPage.NONE) {
                        (slideInHorizontally(tween(240)) { it / 2 } + fadeIn(tween(200))) togetherWith
                            (slideOutHorizontally(tween(200)) { -it / 4 } + fadeOut(tween(160)))
                    } else {
                        (slideInHorizontally(tween(240)) { -it / 4 } + fadeIn(tween(200))) togetherWith
                            (slideOutHorizontally(tween(200)) { it / 2 } + fadeOut(tween(160)))
                    }
                },
                label = "overlayTransition",
            ) { page ->
                when (page) {
                    OverlayPage.ACCOUNTS -> AccountsCardsScreen(
                        dashboard = dashboard,
                        hideValues = hideValues,
                        initialSubTab = accountsSubTab,
                        addAccountTrigger = addAccountTrigger,
                        onSaveAccount = { id, name, cents, dateIso, color ->
                            viewModel.saveAccount(id, name, cents, dateIso, color)
                        },
                        onDeleteAccount = { viewModel.deleteAccount(it) },
                        onAdjustAccountBalance = { acc, cur, target ->
                            viewModel.adjustAccountBalance(acc, cur, target)
                        },
                        onTransferBetweenAccounts = { from, to, cents, dateIso ->
                            viewModel.transferBetweenAccounts(from, to, cents, dateIso)
                        },
                        onLinkOldTransactions = { viewModel.linkOldTransactionsToAccount(it) },
                        onSaveCard = { id, name, limit, personalLimit, closing, due, color ->
                            viewModel.saveCreditCard(id, name, limit, personalLimit, closing, due, color)
                        },
                        onDeleteCard = { viewModel.deleteCreditCard(it) },
                        onPayStatement = { card, stmtYm, paidCents, accId ->
                            viewModel.payCardStatement(card, stmtYm, paidCents, accId)
                        },
                        onSaveCardCredit = { card, stmtYm, desc, cents ->
                            viewModel.saveCardCredit(card, stmtYm, desc, cents)
                        },
                        onSaveManualStatement = { card, stmtYm, cents ->
                            viewModel.saveManualCardStatement(card, stmtYm, cents)
                        },
                        onSaveCategory = { id, name, kind, color, limit ->
                            viewModel.saveCategory(id, name, kind, color, limit)
                        },
                        onDeleteCategory = { viewModel.deleteCategory(it) },
                        goals = planGoals,
                        onSaveGoal = { id, name, target, curr, color ->
                            viewModel.saveGoal(id, name, target, curr, color)
                        },
                        onAddGoalDeposit = { goalId, amount ->
                            viewModel.addGoalDeposit(goalId, amount)
                        },
                        onDeleteGoal = { viewModel.deleteGoal(it) },
                    )

                    OverlayPage.SETTINGS -> SettingsScreen(
                        email = session?.email.orEmpty(),
                        plans = plans,
                        activePlan = activePlan,
                        holidays = dashboard.snapshot.holidays,
                        syncStatus = syncStatus,
                        pendingSyncCount = pendingSyncCount,
                        lastSyncAtMs = lastSyncAtMs,
                        hideValues = hideValues,
                        isLightTheme = isLightTheme,
                        biometricEnabled = biometricEnabled,
                        remindersEnabled = remindersEnabled,
                        updateState = updateState,
                        onSelectPlan = { viewModel.selectPlan(it) },
                        onSavePlan = { id, name, desc, bal -> viewModel.savePlan(id, name, desc, bal) },
                        onArchivePlan = { viewModel.archivePlan(it) },
                        onSaveHoliday = { name, date, annual -> viewModel.saveHoliday(name, date, annual) },
                        onDeleteHoliday = { viewModel.deleteHoliday(it) },
                        onExportCsv = {
                            val share = viewModel.buildExportCsvShareIntent()
                            if (share != null) {
                                activity.startActivity(Intent.createChooser(share, "Exportar lançamentos CSV"))
                            } else {
                                viewModel.showToast("Não foi possível exportar o arquivo.")
                            }
                        },
                        onImportFileContent = { viewModel.importFileContent(it) },
                        onSyncNow = { viewModel.syncNow() },
                        onToggleHideValues = { viewModel.toggleHideValues() },
                        onSetLightTheme = { viewModel.setLightTheme(it) },
                        onSetBiometricEnabled = { viewModel.setBiometricEnabled(it) },
                        onSetRemindersEnabled = { viewModel.setRemindersEnabled(it) },
                        onCheckUpdate = { viewModel.checkForAppUpdate() },
                        onDownloadUpdate = { viewModel.downloadAndInstallUpdate(it) },
                        onInstallReadyUpdate = { viewModel.triggerInstallReadyApk() },
                        onReopenOnboarding = {
                            overlayPage = OverlayPage.NONE
                            viewModel.reopenOnboarding()
                        },
                        onSignOut = {
                            overlayPage = OverlayPage.NONE
                            viewModel.signOut()
                        },
                    )

                    OverlayPage.REPORTS -> ReportsScreen(
                        dashboard = dashboard,
                        hideValues = hideValues,
                    )

                    OverlayPage.AI -> AiAssistantScreen(
                        messages = aiMessages,
                        loading = aiLoading,
                        onSendMessage = { viewModel.sendAiMessage(it) },
                    )

                    OverlayPage.NONE -> AnimatedContent(
                        targetState = currentTab,
                        transitionSpec = {
                            val forward = targetState.ordinal >= initialState.ordinal
                            if (forward) {
                                (slideInHorizontally(tween(220)) { it / 5 } + fadeIn(tween(190))) togetherWith
                                    (slideOutHorizontally(tween(180)) { -it / 5 } + fadeOut(tween(140)))
                            } else {
                                (slideInHorizontally(tween(220)) { -it / 5 } + fadeIn(tween(190))) togetherWith
                                    (slideOutHorizontally(tween(180)) { it / 5 } + fadeOut(tween(140)))
                            }
                        },
                        label = "tabTransition",
                    ) { tab ->
                        when (tab) {
                            MainTab.HOME -> HomeScreen(
                                dashboard = dashboard,
                                hideValues = hideValues,
                                pendingBankDrafts = pendingBankDrafts,
                                goals = planGoals,
                                onOpenAccounts = {
                                    accountsSubTab = "accounts"
                                    overlayPage = OverlayPage.ACCOUNTS
                                },
                                onOpenCards = {
                                    accountsSubTab = "cards"
                                    overlayPage = OverlayPage.ACCOUNTS
                                },
                                onOpenTransactions = { currentTab = MainTab.TRANSACTIONS },
                                onOpenQuickEntry = { showQuickEntry = true },
                                onOpenReports = { overlayPage = OverlayPage.REPORTS },
                                onOpenAi = { overlayPage = OverlayPage.AI },
                                onOpenGoals = {
                                    accountsSubTab = "accounts"
                                    overlayPage = OverlayPage.ACCOUNTS
                                },
                                onToggleBillPaid = { viewModel.toggleTransactionStatus(it) },
                                onApproveBankDraft = { viewModel.approveBankDraft(it) },
                                onDismissBankDraft = { viewModel.dismissBankDraft(it) },
                            )

                            MainTab.SALARY -> SalaryScreen(
                                dashboard = dashboard,
                                hideValues = hideValues,
                                addEventTrigger = salaryAddTrigger,
                                onSavePayEvent = { label, type, dateIso, cents ->
                                    viewModel.savePayEvent(label, type, dateIso, cents)
                                },
                                onRegisterSalaryReceipt = { event, dateIso, cents, newCycle ->
                                    viewModel.registerSalaryReceipt(event, dateIso, cents, newCycle)
                                },
                                onUndoSalaryReceipt = { viewModel.undoSalaryReceipt(it) },
                                onDeletePayEvent = { viewModel.deletePayEvent(it) },
                                onSavePaySchedule = { id, name, freq, rule, d1, d2, net, gross, clt, q1, q2, l1, l2, lend ->
                                    viewModel.savePaySchedule(id, name, freq, rule, d1, d2, net, gross, clt, q1, q2, l1, l2, lend)
                                },
                                onDeletePaySchedule = { viewModel.deletePaySchedule(it) },
                            )

                            MainTab.TRANSACTIONS -> TransactionsScreen(
                                dashboard = dashboard,
                                trashTransactions = trashTransactions,
                                hideValues = hideValues,
                                onOpenQuickEntry = { showQuickEntry = true },
                                onOpenNewForDate = { iso ->
                                    editingTx = null
                                    quickPresetForForm = null
                                    presetTxDate = iso
                                    showTxForm = true
                                },
                                onEditTransaction = { tx ->
                                    editingTx = tx
                                    quickPresetForForm = null
                                    presetTxDate = tx.date
                                    showTxForm = true
                                },
                                onToggleStatus = { viewModel.toggleTransactionStatus(it) },
                                onRestoreTransaction = { viewModel.restoreTransaction(it) },
                                onHardDeleteTransaction = { viewModel.hardDeleteTransaction(it) },
                            )

                            MainTab.FORECAST -> ForecastScreen(
                                dashboard = dashboard,
                                hideValues = hideValues,
                            )
                        }
                    }
                }
            }

            // Barra inferior em cápsula translúcida ultra-compacta com "+" central
            AnimatedVisibility(
                visible = overlayPage == OverlayPage.NONE,
                enter = fadeIn(tween(180)),
                exit = fadeOut(tween(140)),
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
            ) {
                val activeGlowFraction by animateFloatAsState(
                    targetValue = when (currentTab) {
                        MainTab.HOME -> 0.14f
                        MainTab.SALARY -> 0.33f
                        MainTab.TRANSACTIONS -> 0.67f
                        MainTab.FORECAST -> 0.86f
                    },
                    animationSpec = spring(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = Spring.StiffnessMediumLow),
                    label = "capsuleGlowX",
                )
                val accentGlow = MbColors.Accent
                val purpleGlow = MbColors.Purple

                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = CircleShape,
                    color = if (isLightTheme) MbColors.Surface.copy(alpha = 0.94f) else Color(0xE0111A2E),
                    border = BorderStroke(0.85.dp, if (isLightTheme) MbColors.BorderStrong else Color.White.copy(alpha = 0.16f)),
                    shadowElevation = 14.dp,
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .drawBehind {
                                val radius = size.height * 1.45f
                                drawRect(
                                    brush = Brush.radialGradient(
                                        colors = listOf(
                                            accentGlow.copy(alpha = if (isLightTheme) 0.14f else 0.28f),
                                            Color.Transparent,
                                        ),
                                        center = Offset(size.width * activeGlowFraction, size.height * 0.5f),
                                        radius = radius,
                                    ),
                                )
                                drawRect(
                                    brush = Brush.radialGradient(
                                        colors = listOf(
                                            purpleGlow.copy(alpha = if (isLightTheme) 0.08f else 0.24f),
                                            Color.Transparent,
                                        ),
                                        center = Offset(size.width * 0.88f, size.height * 0.5f),
                                        radius = radius,
                                    ),
                                )
                            },
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(horizontal = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                modifier = Modifier.weight(1f),
                                horizontalArrangement = Arrangement.SpaceEvenly,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                CompactCapsuleTabItem(
                                    tab = MainTab.HOME,
                                    selected = currentTab == MainTab.HOME,
                                    onClick = {
                                        if (currentTab != MainTab.HOME) {
                                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            currentTab = MainTab.HOME
                                        }
                                    },
                                )
                                CompactCapsuleTabItem(
                                    tab = MainTab.SALARY,
                                    selected = currentTab == MainTab.SALARY,
                                    onClick = {
                                        if (currentTab != MainTab.SALARY) {
                                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            currentTab = MainTab.SALARY
                                        }
                                    },
                                )
                            }

                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .clip(CircleShape)
                                    .background(MbColors.AccentGlowGradient)
                                    .bounceClick(0.9f)
                                    .clickable {
                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                        if (currentTab == MainTab.SALARY) {
                                            salaryAddTrigger += 1
                                        } else {
                                            editingTx = null
                                            quickPresetForForm = null
                                            presetTxDate = dashboard.todayIso
                                            showTxForm = true
                                        }
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Add,
                                    contentDescription = if (currentTab == MainTab.SALARY) "Novo evento de renda" else "Novo lançamento",
                                    tint = MbColors.AccentFg,
                                    modifier = Modifier
                                        .size(21.dp)
                                        .rotate(fabRotation),
                                )
                            }

                            Row(
                                modifier = Modifier.weight(1f),
                                horizontalArrangement = Arrangement.SpaceEvenly,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                CompactCapsuleTabItem(
                                    tab = MainTab.TRANSACTIONS,
                                    selected = currentTab == MainTab.TRANSACTIONS,
                                    onClick = {
                                        if (currentTab != MainTab.TRANSACTIONS) {
                                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            currentTab = MainTab.TRANSACTIONS
                                        }
                                    },
                                )
                                CompactCapsuleTabItem(
                                    tab = MainTab.FORECAST,
                                    selected = currentTab == MainTab.FORECAST,
                                    onClick = {
                                        if (currentTab != MainTab.FORECAST) {
                                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            currentTab = MainTab.FORECAST
                                        }
                                    },
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    // Modal de lançamento rápido offline (frase natural + leitura de comprovante por foto!)
    if (showQuickEntry) {
        val snap = dashboard.snapshot
        QuickEntryBottomSheet(
            todayIso = dashboard.todayIso,
            categories = snap.categories,
            creditCards = snap.creditCards,
            accounts = snap.accounts,
            hideValues = hideValues,
            onDismiss = { showQuickEntry = false },
            onAdjustInFullModal = { parsed ->
                showQuickEntry = false
                editingTx = null
                quickPresetForForm = parsed
                presetTxDate = parsed.date
                showTxForm = true
            },
            onSaveDirect = { parsed ->
                val cents = parsed.amountCents ?: return@QuickEntryBottomSheet
                viewModel.saveTransaction(
                    existingId = null,
                    type = parsed.type,
                    description = parsed.description,
                    amountCents = cents,
                    date = parsed.date,
                    status = parsed.status,
                    paymentMethod = parsed.paymentMethod,
                    categoryId = parsed.categoryId,
                    accountId = parsed.accountId,
                    creditCardId = parsed.creditCardId,
                    isSubscription = parsed.isSubscription,
                    subscriptionBillingDay = parsed.subscriptionBillingDay,
                    occurrences = if (parsed.isSubscription) 12 else 1,
                    notes = "",
                )
                showQuickEntry = false
            },
            onPickReceiptPhoto = { dataUrl ->
                viewModel.parseReceiptPhoto(dataUrl) { parsed ->
                    showQuickEntry = false
                    editingTx = null
                    quickPresetForForm = parsed
                    presetTxDate = parsed.date
                    showTxForm = true
                }
            },
        )
    }

    // Modal completo de criação/edição de lançamento (À vista, Parcelado Nx ou Assinatura)
    if (showTxForm) {
        val snap = dashboard.snapshot
        TransactionFormBottomSheet(
            todayIso = dashboard.todayIso,
            presetDate = presetTxDate,
            editing = editingTx,
            quickPreset = quickPresetForForm,
            categories = snap.categories,
            creditCards = snap.creditCards,
            accounts = snap.accounts,
            hideValues = hideValues,
            onDismiss = {
                showTxForm = false
                editingTx = null
                quickPresetForForm = null
            },
            onDelete = { id -> viewModel.deleteTransaction(id) },
            onSave = { existingId, type, desc, cents, date, status, pm, catId, accId, cardId, isSub, subDay, occ, notes ->
                viewModel.saveTransaction(
                    existingId = existingId,
                    type = type,
                    description = desc,
                    amountCents = cents,
                    date = date,
                    status = status,
                    paymentMethod = pm,
                    categoryId = catId,
                    accountId = accId,
                    creditCardId = cardId,
                    isSubscription = isSub,
                    subscriptionBillingDay = subDay,
                    occurrences = occ,
                    notes = notes,
                )
                showTxForm = false
                editingTx = null
                quickPresetForForm = null
            },
        )
    }

    OnboardingOverlay(
        visible = showOnboarding,
        onDismiss = { viewModel.completeOnboarding() },
        onStartCreateAccount = {
            viewModel.completeOnboarding()
            accountsSubTab = "accounts"
            overlayPage = OverlayPage.ACCOUNTS
            addAccountTrigger += 1
        },
    )
}

@Composable
private fun CompactCapsuleTabItem(
    tab: MainTab,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val contentColor by animateColorAsState(
        targetValue = if (selected) MbColors.AccentBright else MbColors.FgMuted,
        animationSpec = tween(180),
        label = "capsuleTabColor",
    )

    Row(
        modifier = Modifier
            .clip(CircleShape)
            .animateContentSize(animationSpec = spring(stiffness = Spring.StiffnessMediumLow))
            .background(if (selected) MbColors.Accent.copy(alpha = 0.24f) else Color.Transparent)
            .border(
                width = if (selected) 0.75.dp else 0.dp,
                color = if (selected) MbColors.Accent.copy(alpha = 0.38f) else Color.Transparent,
                shape = CircleShape,
            )
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick,
            )
            .padding(horizontal = if (selected) 11.dp else 9.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = tab.icon,
            contentDescription = tab.label,
            tint = contentColor,
            modifier = Modifier.size(if (selected) 17.dp else 19.dp),
        )
        AnimatedVisibility(
            visible = selected,
            enter = fadeIn(tween(150)) + expandHorizontally(tween(180)),
            exit = fadeOut(tween(110)) + shrinkHorizontally(tween(140)),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Spacer(Modifier.width(5.dp))
                Text(
                    text = tab.label,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = MbColors.AccentBright,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }
}
