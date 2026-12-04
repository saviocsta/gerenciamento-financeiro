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
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalance
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.BarChart
import androidx.compose.material.icons.rounded.Category
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.TrendingDown
import androidx.compose.material.icons.rounded.TrendingUp
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.ui.input.pointer.pointerInput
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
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
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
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
    ACCOUNTS("Contas", Icons.Rounded.AccountBalance),
    FORECAST("Previsão", Icons.Rounded.TrendingUp),
}

private enum class OverlayPage(val title: String) {
    NONE(""),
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

@OptIn(ExperimentalMaterial3Api::class)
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
    var selectedMonth by remember { mutableStateOf(dashboard.todayIso.take(7)) }

    var showQuickEntry by remember { mutableStateOf(false) }
    var showTxForm by remember { mutableStateOf(false) }
    var showFabMenu by remember { mutableStateOf(false) }
    var showFabMoreSheet by remember { mutableStateOf(false) }
    var showScreenSwitcher by remember { mutableStateOf(false) }
    var salaryAddTrigger by remember { mutableIntStateOf(0) }
    var addAccountTrigger by remember { mutableIntStateOf(0) }
    var addGoalTrigger by remember { mutableIntStateOf(0) }
    var editingTx by remember { mutableStateOf<TransactionEntity?>(null) }
    var presetTxDate by remember { mutableStateOf<String?>(null) }
    var presetTxType by remember { mutableStateOf<String?>(null) }
    var presetTxPaymentMethod by remember { mutableStateOf<String?>(null) }
    var quickPresetForForm by remember { mutableStateOf<ParsedQuickEntry?>(null) }

    val snackbarHostState = remember { SnackbarHostState() }

    BackHandler(enabled = showFabMenu) {
        showFabMenu = false
    }

    BackHandler(enabled = overlayPage != OverlayPage.NONE && !showFabMenu) {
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
        targetValue = if (showFabMenu || showTxForm) 45f else 0f,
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
            showFabMenu = false
            currentTab = MainTab.TRANSACTIONS
            editingTx = null
            quickPresetForForm = null
            presetTxType = "expense"
            presetTxPaymentMethod = "pix"
            presetTxDate = dashboard.todayIso
            showTxForm = true
        }
    }

    val currentScreenTitle = when {
        overlayPage != OverlayPage.NONE -> overlayPage.title
        currentTab == MainTab.ACCOUNTS && accountsSubTab == "categories" -> "Categorias"
        else -> currentTab.label
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background),
    ) {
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
                        .padding(bottom = 84.dp),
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
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (overlayPage != OverlayPage.NONE) {
                                IconButton(
                                    onClick = { overlayPage = OverlayPage.NONE },
                                    modifier = Modifier.size(36.dp),
                                ) {
                                    Icon(Icons.Rounded.ArrowBack, contentDescription = "Voltar", tint = MbColors.Fg)
                                }
                                Spacer(Modifier.width(2.dp))
                            }

                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        showFabMenu = false
                                        showScreenSwitcher = true
                                    }
                                    .padding(horizontal = 4.dp, vertical = 2.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                                ) {
                                    AnimatedContent(
                                        targetState = currentScreenTitle,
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
                                    Icon(
                                        Icons.Rounded.KeyboardArrowDown,
                                        contentDescription = "Trocar de tela",
                                        tint = MbColors.FgMuted,
                                        modifier = Modifier.size(20.dp),
                                    )
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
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

                            Spacer(Modifier.width(6.dp))

                            // Seletor compacto de mês no topo
                            Surface(
                                shape = CircleShape,
                                color = MbColors.Surface,
                                border = BorderStroke(0.6.dp, MbColors.Border),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(horizontal = 2.dp, vertical = 2.dp),
                                ) {
                                    IconButton(
                                        onClick = { selectedMonth = MoneyAndDates.addYearMonths(selectedMonth, -1) },
                                        modifier = Modifier.size(28.dp),
                                    ) {
                                        Icon(Icons.Rounded.ChevronLeft, contentDescription = "Mês anterior", tint = MbColors.FgMuted, modifier = Modifier.size(17.dp))
                                    }
                                    Text(
                                        text = MoneyAndDates.formatYearMonthPt(selectedMonth).replaceFirstChar { it.uppercase() },
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = MbColors.Fg,
                                    )
                                    IconButton(
                                        onClick = { selectedMonth = MoneyAndDates.addYearMonths(selectedMonth, 1) },
                                        modifier = Modifier.size(28.dp),
                                    ) {
                                        Icon(Icons.Rounded.ChevronRight, contentDescription = "Próximo mês", tint = MbColors.FgMuted, modifier = Modifier.size(17.dp))
                                    }
                                }
                            }

                            IconButton(
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    viewModel.toggleHideValues()
                                },
                                modifier = Modifier.size(36.dp),
                            ) {
                                Icon(
                                    imageVector = if (hideValues) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                    contentDescription = if (hideValues) "Mostrar valores" else "Ocultar valores",
                                    tint = if (hideValues) MbColors.AccentBright else MbColors.FgMuted,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                            IconButton(
                                onClick = { viewModel.syncNow() },
                                enabled = syncStatus !is SyncStatus.Syncing,
                                modifier = Modifier.size(36.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Sync,
                                    contentDescription = "Sincronizar",
                                    tint = if (syncStatus is SyncStatus.Syncing) MbColors.AccentBright else MbColors.FgMuted,
                                    modifier = Modifier.size(20.dp).rotate(if (syncStatus is SyncStatus.Syncing) syncSpinAngle else 0f),
                                )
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
                        externalSelectedMonth = selectedMonth,
                        onExternalSelectMonth = { selectedMonth = it },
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
                                    currentTab = MainTab.ACCOUNTS
                                },
                                onOpenCards = {
                                    accountsSubTab = "cards"
                                    currentTab = MainTab.ACCOUNTS
                                },
                                onOpenTransactions = { currentTab = MainTab.TRANSACTIONS },
                                onOpenQuickEntry = { showQuickEntry = true },
                                onOpenReports = { overlayPage = OverlayPage.REPORTS },
                                onOpenAi = { overlayPage = OverlayPage.AI },
                                onOpenGoals = {
                                    accountsSubTab = "accounts"
                                    currentTab = MainTab.ACCOUNTS
                                },
                                onToggleBillPaid = { viewModel.toggleTransactionStatus(it) },
                                onApproveBankDraft = { viewModel.approveBankDraft(it) },
                                onDismissBankDraft = { viewModel.dismissBankDraft(it) },
                            )

                            MainTab.SALARY -> SalaryScreen(
                                dashboard = dashboard,
                                hideValues = hideValues,
                                addEventTrigger = salaryAddTrigger,
                                externalSelectedMonth = selectedMonth,
                                onExternalSelectMonth = { selectedMonth = it },
                                onSavePayEvent = { label, type, dateIso, cents ->
                                    viewModel.savePayEvent(label, type, dateIso, cents)
                                },
                                onConfirmPayEventReceived = { viewModel.confirmPayEventReceived(it) },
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
                                externalSelectedMonth = selectedMonth,
                                onExternalSelectMonth = { selectedMonth = it },
                                onOpenQuickEntry = { showQuickEntry = true },
                                onOpenNewForDate = { iso ->
                                    editingTx = null
                                    quickPresetForForm = null
                                    presetTxType = "expense"
                                    presetTxPaymentMethod = "pix"
                                    presetTxDate = iso
                                    showTxForm = true
                                },
                                onEditTransaction = { tx ->
                                    editingTx = tx
                                    quickPresetForForm = null
                                    presetTxType = null
                                    presetTxPaymentMethod = null
                                    presetTxDate = tx.date
                                    showTxForm = true
                                },
                                onToggleStatus = { viewModel.toggleTransactionStatus(it) },
                                onRestoreTransaction = { viewModel.restoreTransaction(it) },
                                onHardDeleteTransaction = { viewModel.hardDeleteTransaction(it) },
                            )

                            MainTab.ACCOUNTS -> AccountsCardsScreen(
                                dashboard = dashboard,
                                hideValues = hideValues,
                                initialSubTab = accountsSubTab,
                                externalSelectedMonth = selectedMonth,
                                onExternalSelectMonth = { selectedMonth = it },
                                addAccountTrigger = addAccountTrigger,
                                addGoalTrigger = addGoalTrigger,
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

                            MainTab.FORECAST -> ForecastScreen(
                                dashboard = dashboard,
                                hideValues = hideValues,
                            )
                        }
                    }
                }
            }
        }
    }

        // Fundo escurecido quando o menu do "+" está aberto (fecha ao tocar fora ou arrastar para baixo)
        AnimatedVisibility(
            visible = showFabMenu,
            enter = fadeIn(tween(150)),
            exit = fadeOut(tween(120)),
            modifier = Modifier.fillMaxSize(),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.56f))
                    .pointerInput(Unit) {
                        detectVerticalDragGestures { _, dragAmount ->
                            if (dragAmount > 18f) showFabMenu = false
                        }
                    }
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                    ) {
                        showFabMenu = false
                    },
            )
        }

        // Menu curto acima do botão "+" e FAB único no canto inferior direito
        val showFloatingPlus = overlayPage != OverlayPage.AI && overlayPage != OverlayPage.SETTINGS
        if (showFloatingPlus) {
            Column(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .navigationBarsPadding()
                    .padding(end = 16.dp, bottom = 16.dp),
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                AnimatedVisibility(
                    visible = showFabMenu,
                    enter = fadeIn(tween(160)) + expandVertically(tween(180), expandFrom = Alignment.Bottom),
                    exit = fadeOut(tween(120)) + shrinkVertically(tween(150), shrinkTowards = Alignment.Bottom),
                ) {
                    Surface(
                        modifier = Modifier
                            .widthIn(min = 248.dp, max = 310.dp)
                            .pointerInput(Unit) {
                                detectVerticalDragGestures { _, dragAmount ->
                                    if (dragAmount > 16f) showFabMenu = false
                                }
                            },
                        shape = RoundedCornerShape(24.dp),
                        color = MbColors.SurfaceLight,
                        border = BorderStroke(1.dp, MbColors.BorderStrong),
                        shadowElevation = 18.dp,
                    ) {
                        Column(
                            modifier = Modifier.padding(vertical = 8.dp),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            FabMenuItemRow(
                                icon = Icons.Rounded.TrendingDown,
                                iconTint = MbColors.Danger,
                                label = "Gasto",
                                subtitle = "Pix, débito ou dinheiro",
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showFabMenu = false
                                    editingTx = null
                                    quickPresetForForm = null
                                    presetTxType = "expense"
                                    presetTxPaymentMethod = "pix"
                                    presetTxDate = dashboard.todayIso
                                    showTxForm = true
                                },
                            )
                            FabMenuItemRow(
                                icon = Icons.Rounded.TrendingUp,
                                iconTint = MbColors.AccentBright,
                                label = "Renda",
                                subtitle = "Salário, freela ou extra",
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showFabMenu = false
                                    editingTx = null
                                    quickPresetForForm = null
                                    presetTxType = "income"
                                    presetTxPaymentMethod = "pix"
                                    presetTxDate = dashboard.todayIso
                                    showTxForm = true
                                },
                            )
                            FabMenuItemRow(
                                icon = Icons.Rounded.CreditCard,
                                iconTint = MbColors.Purple,
                                label = "Gasto no cartão",
                                subtitle = "À vista, parcelado ou assinatura",
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showFabMenu = false
                                    editingTx = null
                                    quickPresetForForm = null
                                    presetTxType = "expense"
                                    presetTxPaymentMethod = "credit_card"
                                    presetTxDate = dashboard.todayIso
                                    showTxForm = true
                                },
                            )
                            FabMenuItemRow(
                                icon = Icons.Rounded.Flag,
                                iconTint = MbColors.Warning,
                                label = "Meta",
                                subtitle = "Novo objetivo de economia",
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showFabMenu = false
                                    overlayPage = OverlayPage.NONE
                                    accountsSubTab = "accounts"
                                    currentTab = MainTab.ACCOUNTS
                                    addGoalTrigger += 1
                                },
                            )
                            HorizontalDivider(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 4.dp),
                                color = MbColors.Border,
                            )
                            FabMenuItemRow(
                                icon = Icons.Rounded.MoreHoriz,
                                iconTint = MbColors.FgMuted,
                                label = "Mais",
                                subtitle = "Previsão, Contas, Relatórios...",
                                trailingChevron = true,
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showFabMenu = false
                                    showFabMoreSheet = true
                                },
                            )
                        }
                    }
                }

                FloatingActionButton(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        showFabMenu = !showFabMenu
                    },
                    shape = CircleShape,
                    containerColor = MbColors.Accent,
                    contentColor = MbColors.AccentFg,
                    elevation = FloatingActionButtonDefaults.elevation(defaultElevation = 10.dp),
                    modifier = Modifier
                        .size(58.dp)
                        .bounceClick(0.92f),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Add,
                        contentDescription = if (showFabMenu) "Fechar menu rápido" else "Abrir ações rápidas",
                        modifier = Modifier
                            .size(28.dp)
                            .rotate(fabRotation),
                    )
                }
            }
        }
    }

    // Lista de telas ao tocar no nome da tela no topo
    if (showScreenSwitcher) {
        val switcherState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showScreenSwitcher = false },
            sheetState = switcherState,
            containerColor = MbColors.Background,
            contentColor = MbColors.Fg,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("Ir para tela", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = MbColors.Fg)
                Text("Principais", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = MbColors.FgMuted)
                NavSheetItemRow(
                    icon = Icons.Rounded.Home,
                    iconTint = MbColors.AccentBright,
                    title = "Início",
                    selected = overlayPage == OverlayPage.NONE && currentTab == MainTab.HOME,
                    onClick = {
                        overlayPage = OverlayPage.NONE
                        currentTab = MainTab.HOME
                        showScreenSwitcher = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.ReceiptLong,
                    iconTint = MbColors.Danger,
                    title = "Gastos",
                    selected = overlayPage == OverlayPage.NONE && currentTab == MainTab.TRANSACTIONS,
                    onClick = {
                        overlayPage = OverlayPage.NONE
                        currentTab = MainTab.TRANSACTIONS
                        showScreenSwitcher = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.Payments,
                    iconTint = MbColors.AccentBright,
                    title = "Salário",
                    selected = overlayPage == OverlayPage.NONE && currentTab == MainTab.SALARY,
                    onClick = {
                        overlayPage = OverlayPage.NONE
                        currentTab = MainTab.SALARY
                        showScreenSwitcher = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.AccountBalance,
                    iconTint = MbColors.AccentBright,
                    title = "Contas e Cartões",
                    selected = overlayPage == OverlayPage.NONE && currentTab == MainTab.ACCOUNTS && accountsSubTab != "categories",
                    onClick = {
                        overlayPage = OverlayPage.NONE
                        accountsSubTab = "accounts"
                        currentTab = MainTab.ACCOUNTS
                        showScreenSwitcher = false
                    },
                )

                Spacer(Modifier.height(4.dp))
                Text("Ferramentas", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = MbColors.FgMuted)
                NavSheetItemRow(
                    icon = Icons.Rounded.TrendingUp,
                    iconTint = MbColors.AccentBright,
                    title = "Previsão",
                    selected = overlayPage == OverlayPage.NONE && currentTab == MainTab.FORECAST,
                    onClick = {
                        overlayPage = OverlayPage.NONE
                        currentTab = MainTab.FORECAST
                        showScreenSwitcher = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.BarChart,
                    iconTint = MbColors.AccentBright,
                    title = "Relatórios",
                    selected = overlayPage == OverlayPage.REPORTS,
                    onClick = {
                        overlayPage = OverlayPage.REPORTS
                        showScreenSwitcher = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.Category,
                    iconTint = MbColors.Warning,
                    title = "Categorias",
                    selected = overlayPage == OverlayPage.NONE && currentTab == MainTab.ACCOUNTS && accountsSubTab == "categories",
                    onClick = {
                        overlayPage = OverlayPage.NONE
                        accountsSubTab = "categories"
                        currentTab = MainTab.ACCOUNTS
                        showScreenSwitcher = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.AutoAwesome,
                    iconTint = MbColors.Purple,
                    title = "Assistente IA",
                    selected = overlayPage == OverlayPage.AI,
                    onClick = {
                        overlayPage = OverlayPage.AI
                        showScreenSwitcher = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.Settings,
                    iconTint = MbColors.FgMuted,
                    title = "Configurações",
                    selected = overlayPage == OverlayPage.SETTINGS,
                    onClick = {
                        overlayPage = OverlayPage.SETTINGS
                        showScreenSwitcher = false
                    },
                )
            }
        }
    }

    // Lista "Mais" aberta a partir do menu do "+"
    if (showFabMoreSheet) {
        val moreSheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showFabMoreSheet = false },
            sheetState = moreSheetState,
            containerColor = MbColors.Background,
            contentColor = MbColors.Fg,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("Mais opções", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = MbColors.Fg)
                NavSheetItemRow(
                    icon = Icons.Rounded.TrendingUp,
                    iconTint = MbColors.AccentBright,
                    title = "Previsão",
                    subtitle = "Projeção dos próximos meses e faturas",
                    selected = overlayPage == OverlayPage.NONE && currentTab == MainTab.FORECAST,
                    onClick = {
                        overlayPage = OverlayPage.NONE
                        currentTab = MainTab.FORECAST
                        showFabMoreSheet = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.AccountBalance,
                    iconTint = MbColors.AccentBright,
                    title = "Contas",
                    subtitle = "Bancos, cartões e limites",
                    selected = overlayPage == OverlayPage.NONE && currentTab == MainTab.ACCOUNTS && accountsSubTab != "categories",
                    onClick = {
                        overlayPage = OverlayPage.NONE
                        accountsSubTab = "accounts"
                        currentTab = MainTab.ACCOUNTS
                        showFabMoreSheet = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.BarChart,
                    iconTint = MbColors.AccentBright,
                    title = "Relatórios",
                    subtitle = "Gastos por categoria e método",
                    selected = overlayPage == OverlayPage.REPORTS,
                    onClick = {
                        overlayPage = OverlayPage.REPORTS
                        showFabMoreSheet = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.Category,
                    iconTint = MbColors.Warning,
                    title = "Categorias",
                    subtitle = "Limites mensais e organização",
                    selected = overlayPage == OverlayPage.NONE && currentTab == MainTab.ACCOUNTS && accountsSubTab == "categories",
                    onClick = {
                        overlayPage = OverlayPage.NONE
                        accountsSubTab = "categories"
                        currentTab = MainTab.ACCOUNTS
                        showFabMoreSheet = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.AutoAwesome,
                    iconTint = MbColors.Purple,
                    title = "Assistente IA",
                    subtitle = "Simule compras e tire dúvidas dos seus números",
                    selected = overlayPage == OverlayPage.AI,
                    onClick = {
                        overlayPage = OverlayPage.AI
                        showFabMoreSheet = false
                    },
                )
                NavSheetItemRow(
                    icon = Icons.Rounded.Settings,
                    iconTint = MbColors.FgMuted,
                    title = "Configurações",
                    subtitle = "Tema, biometria, atualizações e guia",
                    selected = overlayPage == OverlayPage.SETTINGS,
                    onClick = {
                        overlayPage = OverlayPage.SETTINGS
                        showFabMoreSheet = false
                    },
                )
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
                presetTxType = null
                presetTxPaymentMethod = null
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
                    presetTxType = null
                    presetTxPaymentMethod = null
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
            presetType = presetTxType,
            presetPaymentMethod = presetTxPaymentMethod,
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
                presetTxType = null
                presetTxPaymentMethod = null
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
                presetTxType = null
                presetTxPaymentMethod = null
            },
        )
    }

    OnboardingOverlay(
        visible = showOnboarding,
        onDismiss = { viewModel.completeOnboarding() },
        onStartCreateAccount = {
            viewModel.completeOnboarding()
            overlayPage = OverlayPage.NONE
            accountsSubTab = "accounts"
            currentTab = MainTab.ACCOUNTS
            addAccountTrigger += 1
        },
    )
}

@Composable
private fun FabMenuItemRow(
    icon: ImageVector,
    iconTint: Color,
    label: String,
    subtitle: String,
    trailingChevron: Boolean = false,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(iconTint.copy(alpha = 0.14f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(18.dp))
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(subtitle, fontSize = 11.sp, color = MbColors.FgMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (trailingChevron) {
            Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MbColors.FgMuted, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun NavSheetItemRow(
    icon: ImageVector,
    iconTint: Color,
    title: String,
    subtitle: String? = null,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(16.dp),
        color = if (selected) MbColors.Accent.copy(alpha = 0.14f) else MbColors.Surface,
        border = BorderStroke(1.dp, if (selected) MbColors.Accent.copy(alpha = 0.45f) else MbColors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(iconTint.copy(alpha = 0.14f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(18.dp))
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    fontSize = 14.sp,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                    color = MbColors.Fg,
                )
                if (!subtitle.isNullOrBlank()) {
                    Text(subtitle, fontSize = 11.sp, color = MbColors.FgMuted)
                }
            }
            if (selected) {
                Icon(Icons.Rounded.Check, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(18.dp))
            }
        }
    }
}
