package com.saviocsta.meubolso

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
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
import com.saviocsta.meubolso.nativefeatures.BiometricLockManager
import com.saviocsta.meubolso.ui.MainViewModel
import com.saviocsta.meubolso.ui.components.QuickEntryBottomSheet
import com.saviocsta.meubolso.ui.components.TransactionFormBottomSheet
import com.saviocsta.meubolso.ui.screens.AccountsCardsScreen
import com.saviocsta.meubolso.ui.screens.ForecastScreen
import com.saviocsta.meubolso.ui.screens.HomeScreen
import com.saviocsta.meubolso.ui.screens.LoginScreen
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

class MainActivity : AppCompatActivity() {

    private val viewModel: MainViewModel by viewModels()
    private val openNewTxSignal = MutableStateFlow(0)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleIncomingIntent(intent)

        setContent {
            MeuBolsoTheme {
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
    val hideValues by viewModel.hideValues.collectAsState()
    val syncStatus by viewModel.syncStatus.collectAsState()
    val pendingSyncCount by viewModel.pendingSyncCount.collectAsState()
    val lastSyncAtMs by viewModel.lastSyncAtMs.collectAsState()
    val plans by viewModel.plans.collectAsState()
    val activePlan by viewModel.activePlan.collectAsState()
    val dashboard by viewModel.dashboard.collectAsState()
    val pendingBankDrafts by viewModel.pendingBankDrafts.collectAsState()
    val toastMessage by viewModel.toastMessage.collectAsState()
    val newTxTrigger by openNewTxSignal.collectAsState()

    var unlocked by remember(session?.userId, biometricEnabled) {
        mutableStateOf(!biometricEnabled || session == null)
    }

    // Dispara prompt biométrico automaticamente ao abrir se ativado
    LaunchedEffect(session?.userId, biometricEnabled, unlocked) {
        if (session != null && biometricEnabled && !unlocked) {
            BiometricLockManager.authenticate(
                activity = activity,
                onSuccess = { unlocked = true },
                onError = { /* usuário pode tocar no botão para tentar novamente */ },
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
                        .size(72.dp)
                        .clip(CircleShape)
                        .background(MbColors.ActiveSurface),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        Icons.Rounded.Fingerprint,
                        contentDescription = null,
                        tint = MbColors.Accent,
                        modifier = Modifier.size(40.dp),
                    )
                }
                Text("Meu Bolso bloqueado", fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                Text(
                    "Confirme sua biometria ou PIN para acessar seus dados financeiros.",
                    fontSize = 13.sp,
                    color = MbColors.FgMuted,
                )
                Button(
                    onClick = {
                        BiometricLockManager.authenticate(
                            activity = activity,
                            onSuccess = { unlocked = true },
                            onError = { viewModel.showToast(it) },
                        )
                    },
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MbColors.Accent,
                        contentColor = MbColors.AccentFg,
                    ),
                ) {
                    Text("Desbloquear agora", fontWeight = FontWeight.Medium)
                }
            }
        }
        return
    }

    var currentTab by remember { mutableStateOf(MainTab.HOME) }
    var accountsSubTab by remember { mutableStateOf("accounts") }
    var showSettings by remember { mutableStateOf(false) }

    var showQuickEntry by remember { mutableStateOf(false) }
    var showTxForm by remember { mutableStateOf(false) }
    var editingTx by remember { mutableStateOf<TransactionEntity?>(null) }
    var presetTxDate by remember { mutableStateOf<String?>(null) }
    var quickPresetForForm by remember { mutableStateOf<ParsedQuickEntry?>(null) }

    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(toastMessage) {
        val msg = toastMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.dismissToast()
        }
    }

    LaunchedEffect(newTxTrigger) {
        if (newTxTrigger > 0) {
            showSettings = false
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
                modifier = Modifier.padding(bottom = 84.dp),
            )
        },
        topBar = {
            Surface(
                color = MbColors.Background,
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (showSettings) {
                        IconButton(onClick = { showSettings = false }) {
                            Icon(Icons.Rounded.ArrowBack, contentDescription = "Voltar", tint = MbColors.Fg)
                        }
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = "Configurações",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MbColors.Fg,
                            modifier = Modifier.weight(1f),
                        )
                    } else {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = currentTab.label,
                                fontSize = 19.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = MbColors.Fg,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                val dotColor = when {
                                    syncStatus is SyncStatus.Syncing -> MbColors.Accent
                                    pendingSyncCount > 0 || syncStatus is SyncStatus.Error -> MbColors.Warning
                                    else -> MbColors.Success
                                }
                                Box(
                                    modifier = Modifier
                                        .size(7.dp)
                                        .clip(CircleShape)
                                        .background(dotColor),
                                )
                                Text(
                                    text = buildString {
                                        append(activePlan?.name ?: "Meu Bolso")
                                        if (pendingSyncCount > 0) append(" · $pendingSyncCount offline")
                                    },
                                    fontSize = 12.sp,
                                    color = MbColors.FgMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }

                        IconButton(onClick = { viewModel.toggleHideValues() }) {
                            Icon(
                                imageVector = if (hideValues) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                contentDescription = if (hideValues) "Mostrar valores" else "Ocultar valores",
                                tint = MbColors.FgMuted,
                            )
                        }
                        IconButton(
                            onClick = { viewModel.syncNow() },
                            enabled = syncStatus !is SyncStatus.Syncing,
                        ) {
                            if (syncStatus is SyncStatus.Syncing) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(18.dp),
                                    strokeWidth = 2.dp,
                                    color = MbColors.Accent,
                                )
                            } else {
                                Icon(Icons.Rounded.Sync, contentDescription = "Sincronizar", tint = MbColors.FgMuted)
                            }
                        }
                        IconButton(onClick = { showSettings = true }) {
                            Icon(Icons.Rounded.Settings, contentDescription = "Configurações", tint = MbColors.FgMuted)
                        }
                    }
                }
            }
        },
        floatingActionButton = {
            if (!showSettings) {
                FloatingActionButton(
                    onClick = {
                        editingTx = null
                        quickPresetForForm = null
                        presetTxDate = dashboard.todayIso
                        showTxForm = true
                    },
                    shape = CircleShape,
                    containerColor = MbColors.Accent,
                    contentColor = MbColors.AccentFg,
                    modifier = Modifier.padding(bottom = 72.dp),
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = "Novo lançamento")
                }
            }
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            if (showSettings) {
                SettingsScreen(
                    email = session?.email.orEmpty(),
                    plans = plans,
                    activePlan = activePlan,
                    syncStatus = syncStatus,
                    pendingSyncCount = pendingSyncCount,
                    lastSyncAtMs = lastSyncAtMs,
                    hideValues = hideValues,
                    biometricEnabled = biometricEnabled,
                    onSelectPlan = { viewModel.selectPlan(it) },
                    onSyncNow = { viewModel.syncNow() },
                    onToggleHideValues = { viewModel.toggleHideValues() },
                    onSetBiometricEnabled = { viewModel.setBiometricEnabled(it) },
                    onSignOut = {
                        showSettings = false
                        viewModel.signOut()
                    },
                )
            } else {
                when (currentTab) {
                    MainTab.HOME -> HomeScreen(
                        dashboard = dashboard,
                        hideValues = hideValues,
                        pendingBankDrafts = pendingBankDrafts,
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
                        onToggleBillPaid = { viewModel.toggleTransactionStatus(it) },
                        onApproveBankDraft = { viewModel.approveBankDraft(it) },
                        onDismissBankDraft = { viewModel.dismissBankDraft(it) },
                    )

                    MainTab.SALARY -> SalaryScreen(
                        dashboard = dashboard,
                        hideValues = hideValues,
                        onSavePayEvent = { label, type, dateIso, cents ->
                            viewModel.savePayEvent(label, type, dateIso, cents)
                        },
                    )

                    MainTab.TRANSACTIONS -> TransactionsScreen(
                        dashboard = dashboard,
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
                    )

                    MainTab.ACCOUNTS -> AccountsCardsScreen(
                        dashboard = dashboard,
                        hideValues = hideValues,
                        initialSubTab = accountsSubTab,
                        onSaveAccount = { name, cents, dateIso ->
                            viewModel.saveAccount(
                                name = name,
                                initialBalanceCents = cents,
                                balanceDate = dateIso,
                                color = "#3FB6A0",
                            )
                        },
                        onSaveCard = { name, limitCents, closingDay, dueDay ->
                            viewModel.saveCreditCard(
                                name = name,
                                limitCents = limitCents,
                                closingDay = closingDay,
                                dueDay = dueDay,
                                color = "#8B5CF6",
                            )
                        },
                        onPayStatement = { card, stmtYm, paidCents, accId ->
                            viewModel.payCardStatement(card, stmtYm, paidCents, accId)
                        },
                        onSaveCardCredit = { card, stmtYm, desc, cents ->
                            viewModel.saveCardCredit(card, stmtYm, desc, cents)
                        },
                    )

                    MainTab.FORECAST -> ForecastScreen(
                        dashboard = dashboard,
                        hideValues = hideValues,
                    )
                }

                // Bottom Navigation flutuante estilo pílula (troca instantânea em 0ms)
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                ) {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(32.dp),
                        color = MbColors.Surface.copy(alpha = 0.96f),
                        border = BorderStroke(0.5.dp, MbColors.Border),
                        shadowElevation = 10.dp,
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 6.dp, vertical = 6.dp),
                            horizontalArrangement = Arrangement.SpaceEvenly,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            MainTab.entries.forEach { tab ->
                                val selected = currentTab == tab
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(24.dp))
                                        .background(if (selected) MbColors.ActiveSurface else Color.Transparent)
                                        .clickable { currentTab = tab }
                                        .padding(vertical = 7.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                ) {
                                    Icon(
                                        imageVector = tab.icon,
                                        contentDescription = tab.label,
                                        tint = if (selected) MbColors.Accent else MbColors.FgMuted,
                                        modifier = Modifier.size(20.dp),
                                    )
                                    Text(
                                        text = tab.label,
                                        fontSize = 10.sp,
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                        color = if (selected) MbColors.Accent else MbColors.FgMuted,
                                        maxLines = 1,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Modal de lançamento rápido offline (frase natural)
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
        )
    }

    // Modal completo de criação/edição de lançamento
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
}
