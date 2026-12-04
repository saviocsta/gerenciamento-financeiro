package com.saviocsta.meubolso.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Balance
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.core.auth.FinancialGoal
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.core.theme.parseHexColor
import com.saviocsta.meubolso.data.local.AccountEntity
import com.saviocsta.meubolso.data.local.CategoryEntity
import com.saviocsta.meubolso.data.local.CreditCardEntity
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.domain.finance.CltAndExtrasEngine
import com.saviocsta.meubolso.domain.finance.CreditCardEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.ui.ComputedDashboardState
import com.saviocsta.meubolso.ui.components.AnimatedBrlText
import com.saviocsta.meubolso.ui.components.AnimatedMonthLabel
import com.saviocsta.meubolso.ui.components.AnimatedProgressBar
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.MbDateField
import com.saviocsta.meubolso.ui.components.MbDayOfMonthField
import com.saviocsta.meubolso.ui.components.MbHeroCard
import com.saviocsta.meubolso.ui.components.MbSegmentedControl
import com.saviocsta.meubolso.ui.components.StatusPill
import com.saviocsta.meubolso.ui.components.bounceClick
import com.saviocsta.meubolso.ui.components.mbTextFieldColors

private val PALETTE_COLORS = listOf(
    "#3FB6A0", "#8B5CF6", "#10B981", "#F59E0B",
    "#EF4444", "#3B82F6", "#EC4899", "#06B6D4",
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun AccountsCardsScreen(
    dashboard: ComputedDashboardState,
    hideValues: Boolean,
    initialSubTab: String = "accounts", // "accounts" | "cards" | "categories"
    externalSelectedMonth: String? = null,
    onExternalSelectMonth: ((String) -> Unit)? = null,
    addAccountTrigger: Int = 0,
    addGoalTrigger: Int = 0,
    onSaveAccount: (existingId: String?, name: String, initialBalanceCents: Long, balanceDate: String, color: String) -> Unit,
    onDeleteAccount: (String) -> Unit,
    onAdjustAccountBalance: (account: AccountEntity, currentBalanceCents: Long, targetBalanceCents: Long) -> Unit,
    onTransferBetweenAccounts: (from: AccountEntity, to: AccountEntity, amountCents: Long, dateIso: String) -> Unit,
    onLinkOldTransactions: (AccountEntity) -> Unit,
    onSaveCard: (existingId: String?, name: String, limitCents: Long, personalLimitCents: Long?, closingDay: Int, dueDay: Int, color: String) -> Unit,
    onDeleteCard: (String) -> Unit,
    onPayStatement: (card: CreditCardEntity, statementMonth: String, paidAmountCents: Long, paidAccountId: String?) -> Unit,
    onSaveCardCredit: (card: CreditCardEntity, statementMonth: String, description: String, amountCents: Long) -> Unit,
    onSaveManualStatement: (card: CreditCardEntity, statementMonth: String, amountCents: Long) -> Unit,
    onSaveCategory: (existingId: String?, name: String, kind: String, color: String, monthlyLimitCents: Long?) -> Unit,
    onDeleteCategory: (String) -> Unit,
    goals: List<FinancialGoal> = emptyList(),
    onSaveGoal: (existingId: String?, name: String, targetCents: Long, currentCents: Long, color: String) -> Unit = { _, _, _, _, _ -> },
    onAddGoalDeposit: (goalId: String, amountCents: Long) -> Unit = { _, _ -> },
    onDeleteGoal: (String) -> Unit = {},
) {
    val snap = dashboard.snapshot
    val today = dashboard.todayIso
    val currentMonth = today.take(7)

    var subTab by remember(initialSubTab) { mutableStateOf(initialSubTab) }
    var localCardMonth by remember { mutableStateOf(currentMonth) }
    val cardMonth = externalSelectedMonth ?: localCardMonth
    val setCardMonth: (String) -> Unit = { next ->
        if (onExternalSelectMonth != null) onExternalSelectMonth(next) else localCardMonth = next
    }
    var pendingDetailAccountId by remember { mutableStateOf<String?>(null) }
    var editingAccount by remember { mutableStateOf<AccountEntity?>(null) }
    var showAccountModal by remember { mutableStateOf(false) }
    var adjustingAccountSummary by remember { mutableStateOf<AccountAndCycleEngine.AccountBalanceSummary?>(null) }
    var showTransferModal by remember { mutableStateOf(false) }

    var editingCard by remember { mutableStateOf<CreditCardEntity?>(null) }
    var showCardModal by remember { mutableStateOf(false) }
    var activeCardForDetail by remember { mutableStateOf<CreditCardEntity?>(null) }

    var editingCategory by remember { mutableStateOf<CategoryEntity?>(null) }
    var showCategoryModal by remember { mutableStateOf(false) }

    var editingGoal by remember { mutableStateOf<FinancialGoal?>(null) }
    var showGoalModal by remember { mutableStateOf(false) }
    var depositGoal by remember { mutableStateOf<FinancialGoal?>(null) }

    LaunchedEffect(addAccountTrigger) {
        if (addAccountTrigger > 0) {
            subTab = "accounts"
            editingAccount = null
            showAccountModal = true
        }
    }
    LaunchedEffect(addGoalTrigger) {
        if (addGoalTrigger > 0) {
            subTab = "accounts"
            editingGoal = null
            showGoalModal = true
        }
    }

    val overview = dashboard.balanceBase?.accountsOverview
    val activeAccounts = remember(snap.accounts) { snap.accounts.filter { it.isActive } }
    val bestCard = remember(snap.creditCards, today) {
        CltAndExtrasEngine.computeBestCardToday(snap.creditCards, today)
    }
    val expectedMonthIncomes = remember(snap.paySchedules, snap.payEvents, snap.holidays, currentMonth, today) {
        AccountAndCycleEngine.buildEffectivePayEvents(
            schedules = snap.paySchedules,
            manualEvents = snap.payEvents,
            months = listOf(currentMonth),
            holidays = snap.holidays,
        ).filter { it.amountCents > 0L && it.adjustedDate.startsWith(currentMonth) && !AccountAndCycleEngine.isUnconfirmedPastExpected(it, today) }
    }
    val monthSpentByCat = remember(snap.transactions, currentMonth) {
        snap.transactions
            .filter { it.deletedAt == null && it.type == "expense" && it.date.startsWith(currentMonth) && !it.isCltPayrollLoan && !CreditCardEngine.isNeutralForBudgetTotals(it) }
            .groupBy { it.categoryId }
            .mapValues { (_, list) -> list.sumOf { it.amountCents } }
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Seletor Contas | Cartões | Categorias
        item {
            MbSegmentedControl(
                options = listOf("accounts" to "Contas", "cards" to "Cartões", "categories" to "Categorias"),
                selected = subTab,
                onSelect = { subTab = it },
            )
        }

        when (subTab) {
            "accounts" -> {
                item {
                    val totalNow = overview?.totalCurrentBalanceCents ?: 0L
                    val totalIfNothing = overview?.totalProjectedBalanceCents ?: 0L
                    MbHeroCard(cornerRadius = 24.dp, contentPadding = 20.dp) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Em conta hoje (${overview?.summaries?.size ?: 0})", fontSize = 12.sp, color = MbColors.FgMuted)
                                Spacer(Modifier.height(2.dp))
                                AnimatedBrlText(
                                    cents = totalNow,
                                    hideValues = hideValues,
                                    fontSize = 30.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (totalNow < 0L) MbColors.Danger else MbColors.Fg,
                                )
                            }
                            Button(
                                onClick = {
                                    editingAccount = null
                                    showAccountModal = true
                                },
                                shape = RoundedCornerShape(50),
                                colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                                modifier = Modifier.bounceClick(0.95f),
                            ) {
                                Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Conta", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }

                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (totalIfNothing != totalNow) {
                                Surface(
                                    onClick = { pendingDetailAccountId = "all" },
                                    shape = RoundedCornerShape(50),
                                    color = MbColors.Background.copy(alpha = 0.65f),
                                    border = BorderStroke(0.5.dp, MbColors.Border),
                                    modifier = Modifier.bounceClick(0.97f),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text("Se nada entrar: ", fontSize = 11.sp, color = MbColors.FgMuted)
                                        Text(
                                            text = MoneyAndDates.formatBrl(totalIfNothing, hideValues),
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = if (totalIfNothing < 0L) MbColors.Danger else MbColors.Success,
                                        )
                                        Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MbColors.FgMuted, modifier = Modifier.size(15.dp))
                                    }
                                }
                            }
                            if (activeAccounts.size >= 2) {
                                Surface(
                                    onClick = { showTransferModal = true },
                                    shape = RoundedCornerShape(50),
                                    color = MbColors.ActiveSurface,
                                    border = BorderStroke(0.6.dp, MbColors.Accent.copy(alpha = 0.45f)),
                                    modifier = Modifier.bounceClick(0.96f),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Icon(Icons.Rounded.SwapHoriz, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(15.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("Transferir", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = MbColors.AccentBright)
                                    }
                                }
                            }
                        }
                    }
                }

                items(overview?.summaries.orEmpty(), key = { it.account.id }) { sum ->
                    val accColor = parseHexColor(sum.account.color, MbColors.Purple)
                    MbCard(
                        cornerRadius = 20.dp,
                        contentPadding = 16.dp,
                        modifier = Modifier.animateItem(),
                    ) {
                        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(42.dp)
                                    .clip(RoundedCornerShape(13.dp))
                                    .background(Brush.linearGradient(listOf(accColor, accColor.copy(alpha = 0.72f)))),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(sum.account.name.take(2).uppercase(), color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(sum.account.name, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("Desde ${MoneyAndDates.formatIsoBr(sum.account.balanceDate)}", fontSize = 12.sp, color = MbColors.FgMuted)
                            }
                            Spacer(Modifier.width(8.dp))
                            Column(horizontalAlignment = Alignment.End) {
                                Text("EM CONTA HOJE", fontSize = 10.sp, color = MbColors.FgMuted)
                                AnimatedBrlText(
                                    cents = sum.currentBalanceCents,
                                    hideValues = hideValues,
                                    fontSize = 17.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (sum.currentBalanceCents < 0L) MbColors.Danger else MbColors.Fg,
                                )
                            }
                        }

                        if (sum.pendingNetCents != 0L) {
                            Spacer(Modifier.height(10.dp))
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .clickable { pendingDetailAccountId = sum.account.id }
                                    .padding(vertical = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Se nada entrar (tocar p/ detalhar)", fontSize = 12.sp, color = MbColors.FgMuted)
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        text = MoneyAndDates.formatBrl(sum.projectedBalanceCents, hideValues),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (sum.projectedBalanceCents < 0L) MbColors.Danger else MbColors.Success,
                                    )
                                    Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MbColors.FgMuted, modifier = Modifier.size(16.dp))
                                }
                            }
                        }

                        Spacer(Modifier.height(10.dp))
                        HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                        Spacer(Modifier.height(8.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Surface(
                                    onClick = { adjustingAccountSummary = sum },
                                    shape = RoundedCornerShape(50),
                                    color = MbColors.Background,
                                    border = BorderStroke(0.5.dp, MbColors.Border),
                                ) {
                                    Row(Modifier.padding(horizontal = 10.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Icon(Icons.Rounded.Balance, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(14.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("Ajustar saldo", fontSize = 11.sp, color = MbColors.Fg)
                                    }
                                }
                                Surface(
                                    onClick = { onLinkOldTransactions(sum.account) },
                                    shape = RoundedCornerShape(50),
                                    color = MbColors.Background,
                                    border = BorderStroke(0.5.dp, MbColors.Border),
                                ) {
                                    Row(Modifier.padding(horizontal = 10.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Icon(Icons.Rounded.Link, contentDescription = null, tint = MbColors.FgMuted, modifier = Modifier.size(14.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("Vincular", fontSize = 11.sp, color = MbColors.FgMuted)
                                    }
                                }
                            }
                            Row {
                                IconButton(
                                    onClick = {
                                        editingAccount = sum.account
                                        showAccountModal = true
                                    },
                                    modifier = Modifier.size(32.dp),
                                ) {
                                    Icon(Icons.Rounded.Edit, contentDescription = "Editar", tint = MbColors.FgMuted, modifier = Modifier.size(17.dp))
                                }
                                IconButton(
                                    onClick = { onDeleteAccount(sum.account.id) },
                                    modifier = Modifier.size(32.dp),
                                ) {
                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Excluir", tint = MbColors.Danger.copy(alpha = 0.85f), modifier = Modifier.size(17.dp))
                                }
                            }
                        }
                    }
                }

                // Seção Metas Financeiras (Progresso circular + aporte rápido)
                item {
                    Spacer(Modifier.height(4.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Rounded.Flag, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(18.dp))
                            Text("Metas financeiras", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                        }
                        Surface(
                            onClick = {
                                editingGoal = null
                                showGoalModal = true
                            },
                            shape = RoundedCornerShape(50),
                            color = MbColors.ActiveSurface,
                            border = BorderStroke(0.6.dp, MbColors.Accent.copy(alpha = 0.45f)),
                            modifier = Modifier.bounceClick(0.95f),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Rounded.Add, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Nova meta", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MbColors.AccentBright)
                            }
                        }
                    }
                }

                if (goals.isEmpty()) {
                    item {
                        MbCard(
                            cornerRadius = 20.dp,
                            contentPadding = 16.dp,
                            onClick = {
                                editingGoal = null
                                showGoalModal = true
                            },
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(42.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(MbColors.ActiveSurface),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Rounded.Flag, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(20.dp))
                                }
                                Spacer(Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Defina novas metas", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                                    Text("Reserva de emergência, viagem ou moto com progresso visual.", fontSize = 12.sp, color = MbColors.FgMuted)
                                }
                                Spacer(Modifier.width(8.dp))
                                Icon(Icons.Rounded.Add, contentDescription = "Criar meta", tint = MbColors.AccentBright, modifier = Modifier.size(20.dp))
                            }
                        }
                    }
                } else {
                    items(goals, key = { it.id }) { goal ->
                        val goalColor = parseHexColor(goal.color, MbColors.AccentBright)
                        val target = goal.targetCents.coerceAtLeast(1L)
                        val ratio = (goal.currentCents.toFloat() / target.toFloat()).coerceIn(0f, 1f)
                        val pct = (ratio * 100f).toInt()
                        val animProgress by animateFloatAsState(
                            targetValue = ratio,
                            animationSpec = tween(durationMillis = 550),
                            label = "goalRing_${goal.id}",
                        )
                        val trackColor = MbColors.BorderStrong

                        MbCard(cornerRadius = 20.dp, contentPadding = 14.dp) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(
                                    modifier = Modifier.size(56.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Canvas(modifier = Modifier.size(52.dp)) {
                                        val strokeW = 5.5.dp.toPx()
                                        drawArc(
                                            color = trackColor,
                                            startAngle = -90f,
                                            sweepAngle = 360f,
                                            useCenter = false,
                                            style = Stroke(width = strokeW),
                                        )
                                        drawArc(
                                            color = goalColor,
                                            startAngle = -90f,
                                            sweepAngle = 360f * animProgress,
                                            useCenter = false,
                                            style = Stroke(width = strokeW, cap = StrokeCap.Round),
                                        )
                                    }
                                    Text("$pct%", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MbColors.Fg)
                                }

                                Spacer(Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(goal.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Spacer(Modifier.height(3.dp))
                                    Text(
                                        "${MoneyAndDates.formatBrl(goal.currentCents, hideValues = hideValues)} / ${MoneyAndDates.formatBrl(goal.targetCents, hideValues = hideValues)}",
                                        fontSize = 12.sp,
                                        color = MbColors.FgMuted,
                                    )
                                }

                                Surface(
                                    onClick = { depositGoal = goal },
                                    shape = RoundedCornerShape(50),
                                    color = goalColor.copy(alpha = 0.16f),
                                    border = BorderStroke(0.6.dp, goalColor.copy(alpha = 0.5f)),
                                    modifier = Modifier.bounceClick(0.95f),
                                ) {
                                    Text(
                                        "+ Aportar",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = goalColor,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                    )
                                }
                                Spacer(Modifier.width(2.dp))
                                IconButton(
                                    onClick = { onDeleteGoal(goal.id) },
                                    modifier = Modifier.size(30.dp),
                                ) {
                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Excluir meta", tint = MbColors.Danger.copy(alpha = 0.85f), modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }
                }
            }

            "cards" -> {
                // Melhor cartão do dia
                if (bestCard != null) {
                    item {
                        MbCard(
                            containerColor = MbColors.ActiveSurface,
                            borderColor = MbColors.Accent.copy(alpha = 0.45f),
                            contentPadding = 14.dp,
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Column {
                                    Text("Melhor cartão hoje: ${bestCard.card.name}", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                                    Text(
                                        "Fatura ${MoneyAndDates.formatYearMonthPt(bestCard.statementMonth)} · ${bestCard.daysUntilDue} dias até vencer (${MoneyAndDates.formatShortDayMonth(bestCard.dueDateIso)})",
                                        fontSize = 11.sp,
                                        color = MbColors.FgMuted,
                                    )
                                }
                            }
                        }
                    }
                }

                // Seletor de mês + botão Novo cartão
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            modifier = Modifier.weight(1f).height(46.dp),
                            shape = RoundedCornerShape(50),
                            color = MbColors.Surface,
                            border = BorderStroke(0.6.dp, MbColors.Border),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                IconButton(onClick = { setCardMonth(MoneyAndDates.addYearMonths(cardMonth, -1)) }) {
                                    Icon(Icons.Rounded.ChevronLeft, contentDescription = "Fatura anterior", tint = MbColors.FgMuted)
                                }
                                AnimatedMonthLabel(
                                    yearMonth = cardMonth,
                                    text = "Fatura ${MoneyAndDates.formatYearMonthPt(cardMonth)}",
                                    fontSize = 14.sp,
                                )
                                IconButton(onClick = { setCardMonth(MoneyAndDates.addYearMonths(cardMonth, 1)) }) {
                                    Icon(Icons.Rounded.ChevronRight, contentDescription = "Próxima fatura", tint = MbColors.FgMuted)
                                }
                            }
                        }
                        Button(
                            onClick = {
                                editingCard = null
                                showCardModal = true
                            },
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                            modifier = Modifier.height(46.dp).bounceClick(0.95f),
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Cartão", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }

                items(snap.creditCards.filter { it.isActive }, key = { it.id }) { card ->
                    val summary = remember(card, cardMonth, snap.transactions, snap.statements, today) {
                        CreditCardEngine.computeCardStatementSummary(card, cardMonth, snap.transactions, snap.statements, today)
                    }
                    val cardColor = parseHexColor(card.color, MbColors.Purple)
                    val personalCap = card.personalLimitCents?.takeIf { it > 0L }
                    val personalPct = if (personalCap != null) {
                        ((summary.statementTotalCents.toDouble() / personalCap.toDouble()) * 100.0).toInt()
                    } else null

                    Surface(
                        onClick = { activeCardForDetail = card },
                        modifier = Modifier
                            .fillMaxWidth()
                            .animateItem()
                            .bounceClick(0.985f),
                        shape = RoundedCornerShape(22.dp),
                        color = Color.Transparent,
                        border = BorderStroke(0.8.dp, cardColor.copy(alpha = 0.42f)),
                        shadowElevation = 4.dp,
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(
                                    Brush.linearGradient(
                                        colors = listOf(cardColor.copy(alpha = 0.20f), MbColors.Surface, MbColors.BackgroundElevated),
                                    ),
                                )
                                .padding(18.dp),
                        ) {
                            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Box(
                                    modifier = Modifier
                                        .size(42.dp)
                                        .clip(RoundedCornerShape(13.dp))
                                        .background(cardColor),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Rounded.CreditCard, contentDescription = null, tint = Color.White, modifier = Modifier.size(21.dp))
                                }
                                Spacer(Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(card.name, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        "Fecha ${MoneyAndDates.formatShortDayMonth(summary.closingDateIso)} · vence ${MoneyAndDates.formatShortDayMonth(summary.dueDateIso)}",
                                        fontSize = 12.sp,
                                        color = MbColors.FgMuted,
                                    )
                                }
                                StatusPill(
                                    text = when (summary.statementStatus) {
                                        "paid" -> "Paga"
                                        "overdue" -> "Vencida"
                                        "closed" -> "Fechada"
                                        else -> "Aberta"
                                    },
                                    color = when (summary.statementStatus) {
                                        "paid" -> MbColors.Success
                                        "overdue" -> MbColors.Danger
                                        "closed" -> MbColors.Warning
                                        else -> MbColors.AccentBright
                                    },
                                )
                            }
                            Spacer(Modifier.height(14.dp))
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Column {
                                    Text("Fatura ${MoneyAndDates.formatYearMonthPt(cardMonth)}", fontSize = 11.sp, color = MbColors.FgMuted)
                                    AnimatedBrlText(
                                        cents = summary.statementTotalCents,
                                        hideValues = hideValues,
                                        fontSize = 23.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = MbColors.Fg,
                                    )
                                }
                                Column(horizontalAlignment = Alignment.End) {
                                    Text("Limite livre", fontSize = 11.sp, color = MbColors.FgMuted)
                                    AnimatedBrlText(
                                        cents = summary.availableLimitCents,
                                        hideValues = hideValues,
                                        fontSize = 16.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (summary.availableLimitCents < 0L) MbColors.Danger else MbColors.Success,
                                    )
                                }
                            }
                            Spacer(Modifier.height(12.dp))
                            AnimatedProgressBar(
                                progress = (summary.limitUsagePct / 100f).coerceIn(0f, 1f),
                                color = if (summary.limitUsagePct >= 100) MbColors.Danger else cardColor,
                                trackColor = MbColors.Background.copy(alpha = 0.6f),
                                height = 7.dp,
                            )
                            Spacer(Modifier.height(6.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = buildString {
                                        append("${summary.limitUsagePct}% do limite")
                                        if (personalPct != null) {
                                            append(" · Teto pessoal: $personalPct%")
                                        }
                                    },
                                    fontSize = 11.sp,
                                    color = if (personalPct != null && personalPct >= 80) MbColors.Warning else MbColors.FgMuted,
                                )
                                Row {
                                    IconButton(
                                        onClick = {
                                            editingCard = card
                                            showCardModal = true
                                        },
                                        modifier = Modifier.size(30.dp),
                                    ) {
                                        Icon(Icons.Rounded.Edit, contentDescription = "Editar cartão", tint = MbColors.FgMuted, modifier = Modifier.size(16.dp))
                                    }
                                    IconButton(
                                        onClick = { onDeleteCard(card.id) },
                                        modifier = Modifier.size(30.dp),
                                    ) {
                                        Icon(Icons.Rounded.DeleteOutline, contentDescription = "Excluir cartão", tint = MbColors.Danger.copy(alpha = 0.85f), modifier = Modifier.size(16.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }

            else -> {
                // Aba Categorias completa
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text("Categorias (${snap.categories.size})", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                            Text("Toque em uma categoria para editar ou definir limite mensal", fontSize = 11.sp, color = MbColors.FgMuted)
                        }
                        Button(
                            onClick = {
                                editingCategory = null
                                showCategoryModal = true
                            },
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                            modifier = Modifier.bounceClick(0.95f),
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Nova", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }

                items(snap.categories, key = { it.id }) { cat ->
                    val catColor = parseHexColor(cat.color, MbColors.Accent)
                    val spent = monthSpentByCat[cat.id] ?: 0L
                    val limit = cat.monthlyLimitCents?.takeIf { it > 0L }
                    val pct = if (limit != null) (spent.toFloat() / limit.toFloat()).coerceIn(0f, 1f) else 0f

                    MbCard(
                        cornerRadius = 18.dp,
                        contentPadding = 14.dp,
                        onClick = {
                            editingCategory = cat
                            showCategoryModal = true
                        },
                        modifier = Modifier.animateItem(),
                    ) {
                        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(14.dp)
                                    .clip(CircleShape)
                                    .background(catColor),
                            )
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(cat.name, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                                Text(
                                    text = if (limit != null) {
                                        "Gasto no mês: ${MoneyAndDates.formatBrl(spent, hideValues)} / ${MoneyAndDates.formatBrl(limit, hideValues)}"
                                    } else {
                                        "Gasto no mês: ${MoneyAndDates.formatBrl(spent, hideValues)} · Sem teto definido"
                                    },
                                    fontSize = 12.sp,
                                    color = if (limit != null && spent > limit) MbColors.Danger else MbColors.FgMuted,
                                )
                            }
                            IconButton(
                                onClick = { onDeleteCategory(cat.id) },
                                modifier = Modifier.size(30.dp),
                            ) {
                                Icon(Icons.Rounded.DeleteOutline, contentDescription = "Excluir", tint = MbColors.FgMuted, modifier = Modifier.size(17.dp))
                            }
                        }
                        if (limit != null) {
                            Spacer(Modifier.height(8.dp))
                            AnimatedProgressBar(
                                progress = pct,
                                color = if (spent > limit) MbColors.Danger else if (pct >= 0.8f) MbColors.Warning else catColor,
                                height = 6.dp,
                            )
                        }
                    }
                }
            }
        }
    }

    // Sheet Detalhamento "Se nada entrar"
    if (pendingDetailAccountId != null && overview != null) {
        val targetSum = if (pendingDetailAccountId == "all") null else overview.summaries.firstOrNull { it.account.id == pendingDetailAccountId }
        val items = targetSum?.pendingTransactions ?: overview.summaries.flatMap { it.pendingTransactions }.sortedBy { it.date }
        val monthItems = items.filter { it.date.startsWith(currentMonth) }
        val futureItems = items.filter { it.date.take(7) > currentMonth }
        val curBal = targetSum?.currentBalanceCents ?: overview.totalCurrentBalanceCents
        val projBal = targetSum?.projectedBalanceCents ?: overview.totalProjectedBalanceCents

        ModalBottomSheet(onDismissRequest = { pendingDetailAccountId = null }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(targetSum?.let { "Detalhe · ${it.account.name}" } ?: "Detalhe · Todas as contas", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                MbCard {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Em conta hoje", fontSize = 13.sp, color = MbColors.FgMuted)
                        Text(MoneyAndDates.formatBrl(curBal, hideValues), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                    }
                    Spacer(Modifier.height(6.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Pendências neste mês (${monthItems.size})", fontSize = 13.sp, color = MbColors.FgMuted)
                        Text(MoneyAndDates.formatBrl(monthItems.sumOf { if (it.type == "income") it.amountCents else -it.amountCents }, hideValues), fontSize = 13.sp, color = MbColors.Danger)
                    }
                    if (futureItems.isNotEmpty()) {
                        Spacer(Modifier.height(6.dp))
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Pendências meses futuros (${futureItems.size})", fontSize = 13.sp, color = MbColors.FgMuted)
                            Text(MoneyAndDates.formatBrl(futureItems.sumOf { if (it.type == "income") it.amountCents else -it.amountCents }, hideValues), fontSize = 13.sp, color = MbColors.Danger)
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                    Spacer(Modifier.height(8.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Se nada entrar (todos os meses)", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                        Text(MoneyAndDates.formatBrl(projBal, hideValues), fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = if (projBal < 0L) MbColors.Danger else MbColors.Success)
                    }
                }
                if (expectedMonthIncomes.isNotEmpty()) {
                    MbCard(containerColor = MbColors.Success.copy(alpha = 0.1f), borderColor = MbColors.Success.copy(alpha = 0.35f)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Entradas previstas neste mês", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                            Text(MoneyAndDates.formatBrl(expectedMonthIncomes.sumOf { it.amountCents }, hideValues, "+"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Success)
                        }
                    }
                }
                items.forEach { tx ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(Modifier.weight(1f)) {
                            Text(tx.description, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(MoneyAndDates.formatIsoBr(tx.date), fontSize = 11.sp, color = MbColors.FgMuted)
                        }
                        Text(MoneyAndDates.formatBrl(tx.amountCents, hideValues, if (tx.type == "income") "+" else "-"), fontSize = 13.sp, fontWeight = FontWeight.Medium, color = if (tx.type == "income") MbColors.Success else MbColors.Danger)
                    }
                }
            }
        }
    }

    // Sheet Detalhe do Cartão: pagar fatura + estorno + fatura manual + itens
    activeCardForDetail?.let { card ->
        val summary = CreditCardEngine.computeCardStatementSummary(card, cardMonth, snap.transactions, snap.statements, today)
        var showCreditForm by remember { mutableStateOf(false) }
        var showManualStmtForm by remember { mutableStateOf(false) }
        var creditDesc by remember { mutableStateOf("Estorno na fatura") }
        var creditAmount by remember { mutableStateOf("") }
        var manualStmtAmount by remember { mutableStateOf("") }
        val selectedPayAccId = snap.accounts.firstOrNull { it.isActive }?.id

        val cardItems = snap.transactions.filter { tx ->
            tx.deletedAt == null && tx.creditCardId == card.id && tx.statementPaymentId == null &&
                (tx.type == "expense" || CreditCardEngine.isCardCredit(tx.notes)) &&
                CreditCardEngine.resolveTransactionStatementMonth(tx, card) == cardMonth
        }

        ModalBottomSheet(onDismissRequest = { activeCardForDetail = null }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("${card.name} · Fatura ${MoneyAndDates.formatYearMonthPt(cardMonth)}", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                Text("Fecha ${MoneyAndDates.formatIsoBr(summary.closingDateIso)} · Vence ${MoneyAndDates.formatIsoBr(summary.dueDateIso)}", fontSize = 12.sp, color = MbColors.FgMuted)

                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (summary.statementPendingCents > 0L) {
                        Button(
                            onClick = {
                                onPayStatement(card, cardMonth, summary.statementPendingCents, selectedPayAccId)
                                activeCardForDetail = null
                            },
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                        ) {
                            Icon(Icons.Rounded.CheckCircle, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Marcar paga (${MoneyAndDates.formatBrl(summary.statementPendingCents, hideValues)})", fontSize = 12.sp)
                        }
                    }
                    OutlinedButton(
                        onClick = { showCreditForm = !showCreditForm; showManualStmtForm = false },
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(0.6.dp, MbColors.Border),
                    ) {
                        Icon(Icons.Rounded.Replay, contentDescription = null, tint = MbColors.Success, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Estorno", fontSize = 12.sp, color = MbColors.Fg)
                    }
                    OutlinedButton(
                        onClick = { showManualStmtForm = !showManualStmtForm; showCreditForm = false },
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(0.6.dp, MbColors.Border),
                    ) {
                        Text("Informar fatura manual", fontSize = 12.sp, color = MbColors.Fg)
                    }
                }

                if (showCreditForm) {
                    MbCard {
                        Text("Estorno / Cashback na fatura", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(value = creditDesc, onValueChange = { creditDesc = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Descrição") }, singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(value = creditAmount, onValueChange = { creditAmount = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Valor (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                        Spacer(Modifier.height(10.dp))
                        Button(
                            onClick = {
                                val cents = MoneyAndDates.parseBrlToCents(creditAmount)
                                if (cents > 0L) {
                                    onSaveCardCredit(card, cardMonth, creditDesc, cents)
                                    showCreditForm = false
                                    creditAmount = ""
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                        ) {
                            Text("Aplicar crédito na fatura")
                        }
                    }
                }

                if (showManualStmtForm) {
                    MbCard {
                        Text("Informar valor fechado/previsto da fatura (${MoneyAndDates.formatYearMonthPt(cardMonth)})", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(value = manualStmtAmount, onValueChange = { manualStmtAmount = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Valor total da fatura (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                        Spacer(Modifier.height(10.dp))
                        Button(
                            onClick = {
                                val cents = MoneyAndDates.parseBrlToCents(manualStmtAmount)
                                if (cents > 0L) {
                                    onSaveManualStatement(card, cardMonth, cents)
                                    showManualStmtForm = false
                                    manualStmtAmount = ""
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                        ) {
                            Text("Salvar fatura manual")
                        }
                    }
                }

                Text("Itens na fatura (${cardItems.size})", fontSize = 12.sp, color = MbColors.FgMuted)
                cardItems.forEach { tx ->
                    val isCredit = CreditCardEngine.isCardCredit(tx.notes)
                    val isSub = CreditCardEngine.isSubscription(tx.notes)
                    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(Modifier.weight(1f)) {
                            Text(tx.description, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                            Text(
                                text = when {
                                    isSub -> "${MoneyAndDates.formatIsoBr(tx.date)} · Assinatura · todo dia ${tx.date.takeLast(2).toIntOrNull() ?: 1}"
                                    isCredit -> "${MoneyAndDates.formatIsoBr(tx.date)} · Estorno / Crédito"
                                    else -> MoneyAndDates.formatIsoBr(tx.date)
                                },
                                fontSize = 11.sp,
                                color = if (isCredit) MbColors.Success else MbColors.FgMuted,
                            )
                        }
                        Text(MoneyAndDates.formatBrl(tx.amountCents, hideValues, if (isCredit) "-" else ""), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = if (isCredit) MbColors.Success else MbColors.Fg)
                    }
                }
            }
        }
    }

    // Sheet Criar / Editar Conta
    if (showAccountModal) {
        val ed = editingAccount
        val accountSheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        var name by remember(ed?.id) { mutableStateOf(ed?.name ?: "") }
        var balance by remember(ed?.id) { mutableStateOf(if (ed != null) MoneyAndDates.centsToInput(ed.initialBalanceCents) else "") }
        var dateBr by remember(ed?.id) { mutableStateOf(MoneyAndDates.formatIsoBr(ed?.balanceDate ?: today)) }
        var colorHex by remember(ed?.id) { mutableStateOf(ed?.color ?: "#3FB6A0") }
        var nameError by remember(ed?.id) { mutableStateOf<String?>(null) }
        var dateError by remember(ed?.id) { mutableStateOf<String?>(null) }

        ModalBottomSheet(
            onDismissRequest = { showAccountModal = false },
            sheetState = accountSheetState,
            containerColor = MbColors.Background,
            contentColor = MbColors.Fg,
        ) {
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
                Text(if (ed != null) "Editar conta bancária" else "Nova conta bancária", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                OutlinedTextField(
                    value = name,
                    onValueChange = {
                        name = it
                        if (nameError != null) nameError = null
                    },
                    label = { Text("Nome do banco ou conta") },
                    placeholder = { Text("Ex.: Nubank, Inter, Itaú") },
                    isError = nameError != null,
                    supportingText = nameError?.let { err -> { Text(err, color = MbColors.Danger) } },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    colors = mbTextFieldColors(),
                )
                OutlinedTextField(
                    value = balance,
                    onValueChange = { balance = it },
                    label = { Text("Saldo atual na conta (R$)") },
                    placeholder = { Text("0,00") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    colors = mbTextFieldColors(),
                )
                MbDateField(
                    valueBr = dateBr,
                    onValueBrChange = {
                        dateBr = it
                        if (dateError != null) dateError = null
                    },
                    todayIso = today,
                    label = "Válido a partir de",
                    errorText = dateError,
                    modifier = Modifier.fillMaxWidth(),
                )
                ColorPickerRow(selectedHex = colorHex, onSelect = { colorHex = it })
                Button(
                    onClick = {
                        val cleanName = name.trim()
                        val parsedIso = MoneyAndDates.parseBrDateToIso(dateBr)
                        nameError = if (cleanName.isBlank()) "Informe o nome do banco ou conta." else null
                        dateError = if (parsedIso == null) "Use uma data válida (dd/mm/aaaa)." else null
                        if (cleanName.isNotBlank() && parsedIso != null) {
                            onSaveAccount(ed?.id, cleanName, MoneyAndDates.parseBrlToCents(balance), parsedIso, colorHex)
                            showAccountModal = false
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text(if (ed != null) "Salvar alterações" else "Salvar conta", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    // Sheet Ajustar Saldo
    adjustingAccountSummary?.let { sum ->
        var targetText by remember(sum.account.id) { mutableStateOf(MoneyAndDates.centsToInput(sum.currentBalanceCents)) }
        ModalBottomSheet(onDismissRequest = { adjustingAccountSummary = null }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(Modifier.fillMaxWidth().imePadding().navigationBarsPadding().padding(horizontal = 20.dp).padding(bottom = 28.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Ajustar saldo · ${sum.account.name}", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                Text("Saldo atual calculado: ${MoneyAndDates.formatBrl(sum.currentBalanceCents, hideValues)}", fontSize = 12.sp, color = MbColors.FgMuted)
                OutlinedTextField(value = targetText, onValueChange = { targetText = it }, label = { Text("Qual o saldo real hoje no banco? (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                Button(
                    onClick = {
                        onAdjustAccountBalance(sum.account, sum.currentBalanceCents, MoneyAndDates.parseBrlToCents(targetText))
                        adjustingAccountSummary = null
                    },
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text("Aplicar ajuste", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    // Sheet Transferência entre contas
    if (showTransferModal && activeAccounts.size >= 2) {
        var fromId by remember { mutableStateOf(activeAccounts[0].id) }
        var toId by remember { mutableStateOf(activeAccounts[1].id) }
        var amountText by remember { mutableStateOf("") }
        ModalBottomSheet(onDismissRequest = { showTransferModal = false }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(Modifier.fillMaxWidth().imePadding().navigationBarsPadding().padding(horizontal = 20.dp).padding(bottom = 28.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Transferência entre contas", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                Text("Sai de:", fontSize = 12.sp, color = MbColors.FgMuted)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    activeAccounts.forEach { acc ->
                        FilterChip(selected = fromId == acc.id, onClick = { fromId = acc.id }, label = { Text(acc.name, fontSize = 12.sp) }, colors = FilterChipDefaults.filterChipColors(selectedContainerColor = MbColors.ActiveSurface, selectedLabelColor = MbColors.AccentBright))
                    }
                }
                Text("Entra em:", fontSize = 12.sp, color = MbColors.FgMuted)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    activeAccounts.forEach { acc ->
                        FilterChip(selected = toId == acc.id, onClick = { toId = acc.id }, label = { Text(acc.name, fontSize = 12.sp) }, colors = FilterChipDefaults.filterChipColors(selectedContainerColor = MbColors.ActiveSurface, selectedLabelColor = MbColors.AccentBright))
                    }
                }
                OutlinedTextField(value = amountText, onValueChange = { amountText = it }, label = { Text("Valor (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                Button(
                    onClick = {
                        val from = activeAccounts.firstOrNull { it.id == fromId }
                        val to = activeAccounts.firstOrNull { it.id == toId }
                        val cents = MoneyAndDates.parseBrlToCents(amountText)
                        if (from != null && to != null && from.id != to.id && cents > 0L) {
                            onTransferBetweenAccounts(from, to, cents, today)
                            showTransferModal = false
                        }
                    },
                    enabled = fromId != toId && MoneyAndDates.parseBrlToCents(amountText) > 0L,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text("Transferir agora", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    // Sheet Criar / Editar Cartão (com Teto Pessoal e cor)
    if (showCardModal) {
        val ed = editingCard
        var name by remember(ed?.id) { mutableStateOf(ed?.name ?: "") }
        var limit by remember(ed?.id) { mutableStateOf(if (ed != null) MoneyAndDates.centsToInput(ed.limitCents) else "") }
        var personalLimit by remember(ed?.id) { mutableStateOf(ed?.personalLimitCents?.let { MoneyAndDates.centsToInput(it) } ?: "") }
        var closing by remember(ed?.id) { mutableStateOf((ed?.closingDay ?: 25).toString()) }
        var due by remember(ed?.id) { mutableStateOf((ed?.dueDay ?: 1).toString()) }
        var colorHex by remember(ed?.id) { mutableStateOf(ed?.color ?: "#8B5CF6") }

        ModalBottomSheet(onDismissRequest = { showCardModal = false }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(Modifier.fillMaxWidth().imePadding().navigationBarsPadding().padding(horizontal = 20.dp).padding(bottom = 28.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(if (ed != null) "Editar cartão de crédito" else "Novo cartão de crédito", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nome do cartão") }, placeholder = { Text("Ex.: Nubank, PicPay") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                OutlinedTextField(value = limit, onValueChange = { limit = it }, label = { Text("Limite total (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                OutlinedTextField(value = personalLimit, onValueChange = { personalLimit = it }, label = { Text("Teto pessoal mensal (opcional, alerta 80%/100%)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    MbDayOfMonthField(
                        dayText = closing,
                        onDayTextChange = { closing = it },
                        label = "Dia fechamento",
                        modifier = Modifier.weight(1f),
                    )
                    MbDayOfMonthField(
                        dayText = due,
                        onDayTextChange = { due = it },
                        label = "Dia vencimento",
                        modifier = Modifier.weight(1f),
                    )
                }
                ColorPickerRow(selectedHex = colorHex, onSelect = { colorHex = it })
                Button(
                    onClick = {
                        if (name.isNotBlank()) {
                            onSaveCard(
                                ed?.id,
                                name.trim(),
                                MoneyAndDates.parseBrlToCents(limit),
                                MoneyAndDates.parseBrlToCents(personalLimit).takeIf { it > 0L },
                                closing.toIntOrNull() ?: 25,
                                due.toIntOrNull() ?: 1,
                                colorHex,
                            )
                            showCardModal = false
                        }
                    },
                    enabled = name.isNotBlank(),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text(if (ed != null) "Salvar alterações" else "Salvar cartão", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    // Sheet Criar / Editar Categoria
    if (showCategoryModal) {
        val ed = editingCategory
        var name by remember(ed?.id) { mutableStateOf(ed?.name ?: "") }
        var colorHex by remember(ed?.id) { mutableStateOf(ed?.color ?: "#3FB6A0") }
        var limitText by remember(ed?.id) { mutableStateOf(ed?.monthlyLimitCents?.let { MoneyAndDates.centsToInput(it) } ?: "") }

        ModalBottomSheet(onDismissRequest = { showCategoryModal = false }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(Modifier.fillMaxWidth().imePadding().navigationBarsPadding().padding(horizontal = 20.dp).padding(bottom = 28.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(if (ed != null) "Editar categoria" else "Nova categoria", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nome") }, placeholder = { Text("Ex.: Alimentação, Moradia") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                OutlinedTextField(value = limitText, onValueChange = { limitText = it }, label = { Text("Limite mensal (opcional, R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                ColorPickerRow(selectedHex = colorHex, onSelect = { colorHex = it })
                Button(
                    onClick = {
                        if (name.isNotBlank()) {
                            onSaveCategory(ed?.id, name.trim(), ed?.kind ?: "expense", colorHex, MoneyAndDates.parseBrlToCents(limitText).takeIf { it > 0L })
                            showCategoryModal = false
                        }
                    },
                    enabled = name.isNotBlank(),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text(if (ed != null) "Salvar alterações" else "Salvar categoria", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    // Sheet Criar / Editar Meta Financeira
    if (showGoalModal) {
        val ed = editingGoal
        var name by remember(ed?.id) { mutableStateOf(ed?.name ?: "") }
        var targetText by remember(ed?.id) { mutableStateOf(ed?.targetCents?.let { MoneyAndDates.centsToInput(it) } ?: "") }
        var currentText by remember(ed?.id) { mutableStateOf(ed?.currentCents?.let { MoneyAndDates.centsToInput(it) } ?: "") }
        var colorHex by remember(ed?.id) { mutableStateOf(ed?.color ?: "#3FB6A0") }

        ModalBottomSheet(onDismissRequest = { showGoalModal = false }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(Modifier.fillMaxWidth().imePadding().navigationBarsPadding().padding(horizontal = 20.dp).padding(bottom = 28.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(if (ed != null) "Editar meta" else "Nova meta financeira", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Nome da meta") },
                    placeholder = { Text("Ex.: Reserva de emergência") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    colors = mbTextFieldColors(),
                )
                OutlinedTextField(
                    value = targetText,
                    onValueChange = { targetText = it },
                    label = { Text("Valor alvo (R$)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    colors = mbTextFieldColors(),
                )
                OutlinedTextField(
                    value = currentText,
                    onValueChange = { currentText = it },
                    label = { Text("Já guardado (R$, opcional)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    colors = mbTextFieldColors(),
                )
                ColorPickerRow(selectedHex = colorHex, onSelect = { colorHex = it })
                Button(
                    onClick = {
                        val targetCents = MoneyAndDates.parseBrlToCents(targetText)
                        val currentCents = MoneyAndDates.parseBrlToCents(currentText)
                        if (name.isNotBlank() && targetCents > 0L) {
                            onSaveGoal(ed?.id, name.trim(), targetCents, currentCents, colorHex)
                            showGoalModal = false
                        }
                    },
                    enabled = name.isNotBlank() && MoneyAndDates.parseBrlToCents(targetText) > 0L,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text(if (ed != null) "Salvar alterações" else "Criar meta", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    // Sheet Aportar em Meta Financeira
    depositGoal?.let { goal ->
        var amountText by remember(goal.id) { mutableStateOf("") }
        ModalBottomSheet(onDismissRequest = { depositGoal = null }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(Modifier.fillMaxWidth().imePadding().navigationBarsPadding().padding(horizontal = 20.dp).padding(bottom = 28.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Aportar em ${goal.name}", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                Text(
                    "Atual: ${MoneyAndDates.formatBrl(goal.currentCents, hideValues = hideValues)} de ${MoneyAndDates.formatBrl(goal.targetCents, hideValues = hideValues)}",
                    fontSize = 12.sp,
                    color = MbColors.FgMuted,
                )
                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it },
                    label = { Text("Valor do aporte (R$)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    colors = mbTextFieldColors(),
                )
                Button(
                    onClick = {
                        val cents = MoneyAndDates.parseBrlToCents(amountText)
                        if (cents > 0L) {
                            onAddGoalDeposit(goal.id, cents)
                            depositGoal = null
                        }
                    },
                    enabled = MoneyAndDates.parseBrlToCents(amountText) > 0L,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text("Adicionar aporte", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun ColorPickerRow(
    selectedHex: String,
    onSelect: (String) -> Unit,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PALETTE_COLORS.forEach { hex ->
            val selected = selectedHex.equals(hex, ignoreCase = true)
            Box(
                modifier = Modifier
                    .size(30.dp)
                    .clip(CircleShape)
                    .background(parseHexColor(hex))
                    .clickable { onSelect(hex) },
                contentAlignment = Alignment.Center,
            ) {
                if (selected) {
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(Color.White),
                    )
                }
            }
        }
    }
}
