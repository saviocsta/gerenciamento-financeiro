package com.saviocsta.meubolso.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteForever
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.FilterList
import androidx.compose.material.icons.rounded.FormatListBulleted
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.material.icons.rounded.RestoreFromTrash
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.core.theme.parseHexColor
import com.saviocsta.meubolso.data.local.TransactionEntity
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.domain.finance.CreditCardEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.ui.ComputedDashboardState
import com.saviocsta.meubolso.ui.components.AnimatedBrlText
import com.saviocsta.meubolso.ui.components.AnimatedMonthLabel
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.MbHeroCard
import com.saviocsta.meubolso.ui.components.StatusPill
import com.saviocsta.meubolso.ui.components.bounceClick
import java.time.LocalDate

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun TransactionsScreen(
    dashboard: ComputedDashboardState,
    trashTransactions: List<TransactionEntity>,
    hideValues: Boolean,
    externalSelectedMonth: String? = null,
    onExternalSelectMonth: ((String) -> Unit)? = null,
    onOpenQuickEntry: () -> Unit,
    onOpenNewForDate: (String) -> Unit,
    onEditTransaction: (TransactionEntity) -> Unit,
    onToggleStatus: (String) -> Unit,
    onRestoreTransaction: (String) -> Unit,
    onHardDeleteTransaction: (String) -> Unit,
) {
    val snap = dashboard.snapshot
    val today = dashboard.todayIso
    val haptic = LocalHapticFeedback.current
    var localSelectedMonth by remember { mutableStateOf(today.take(7)) }
    val selectedMonth = externalSelectedMonth ?: localSelectedMonth
    val setMonth: (String) -> Unit = { next ->
        if (onExternalSelectMonth != null) onExternalSelectMonth(next) else localSelectedMonth = next
    }
    var search by remember { mutableStateOf("") }
    var displayMode by remember { mutableStateOf("list") } // "list" | "calendar"
    var selectedCalendarDay by remember { mutableStateOf(today) }

    // Filtros
    var typeFilter by remember { mutableStateOf("all") } // all | expense | income | savings
    var statusFilter by remember { mutableStateOf("all") } // all | paid | pending
    var categoryFilter by remember { mutableStateOf<String?>(null) }
    var showFiltersSheet by remember { mutableStateOf(false) }
    var showTrashSheet by remember { mutableStateOf(false) }

    val activeFilterCount = (if (typeFilter != "all") 1 else 0) +
        (if (statusFilter != "all") 1 else 0) +
        (if (categoryFilter != null) 1 else 0)

    val catById = remember(snap.categories) { snap.categories.associateBy { it.id } }
    val cardById = remember(snap.creditCards) { snap.creditCards.associateBy { it.id } }
    val paidStatementKeys = remember(snap.statements) {
        snap.statements.filter { it.status == "paid" }.map { "${it.creditCardId}:${it.statementMonth}" }.toSet()
    }

    val monthTransactions = remember(snap.transactions, selectedMonth, search, typeFilter, statusFilter, categoryFilter) {
        val q = search.trim().lowercase()
        snap.transactions.filter { tx ->
            tx.deletedAt == null &&
                tx.date.startsWith(selectedMonth) &&
                (q.isEmpty() || tx.description.lowercase().contains(q)) &&
                (typeFilter == "all" || tx.type == typeFilter) &&
                (statusFilter == "all" || tx.status == statusFilter) &&
                (categoryFilter == null || tx.categoryId == categoryFilter)
        }.sortedByDescending { it.date }
    }

    val autoEventsInMonth = remember(snap.paySchedules, snap.payEvents, snap.holidays, selectedMonth, today) {
        AccountAndCycleEngine.buildEffectivePayEvents(
            schedules = snap.paySchedules,
            manualEvents = snap.payEvents,
            months = listOf(selectedMonth),
            holidays = snap.holidays,
        ).filter { it.amountCents > 0L && it.adjustedDate.startsWith(selectedMonth) && !AccountAndCycleEngine.isUnconfirmedPastExpected(it, today) }
    }

    val openingBalance = remember(dashboard, selectedMonth) {
        val base = dashboard.balanceBase ?: return@remember 0L
        AccountAndCycleEngine.calculateMonthOpeningBalanceCents(
            targetMonth = selectedMonth,
            initialBalanceCents = base.initialBalanceCents,
            initialBalanceDate = base.initialBalanceDate,
            schedules = snap.paySchedules,
            manualEvents = snap.payEvents,
            transactions = dashboard.budgetTransactions,
            holidays = snap.holidays,
            todayIso = today,
        )
    }

    val monthIncomes = remember(monthTransactions, autoEventsInMonth) {
        val manual = monthTransactions
            .filter { it.type == "income" && !CreditCardEngine.isNeutralForBudgetTotals(it) }
            .sumOf { it.amountCents }
        manual + autoEventsInMonth.sumOf { it.amountCents }
    }

    val monthExpenses = remember(dashboard.budgetTransactions, selectedMonth, search, monthTransactions) {
        if (search.isBlank()) {
            dashboard.budgetTransactions
                .filter { it.date.startsWith(selectedMonth) && it.type == "expense" && !it.isCltPayrollLoan && !it.isNeutral }
                .sumOf { it.amountCents }
        } else {
            monthTransactions
                .filter { it.type == "expense" && !it.isCltPayrollLoan && !CreditCardEngine.isNeutralForBudgetTotals(it) }
                .sumOf { it.amountCents }
        }
    }

    val monthSavings = remember(monthTransactions) {
        monthTransactions
            .filter { it.type == "savings" && !CreditCardEngine.isNeutralForBudgetTotals(it) }
            .sumOf { it.amountCents }
    }

    val monthNet = monthIncomes - monthExpenses - monthSavings
    val accumulatedBalance = openingBalance + monthNet

    val topExpenseCategories = remember(monthTransactions, catById) {
        val expList = monthTransactions.filter {
            it.type == "expense" && !it.isCltPayrollLoan && !CreditCardEngine.isNeutralForBudgetTotals(it) && it.amountCents > 0L
        }
        val total = expList.sumOf { it.amountCents }
        if (total <= 0L) emptyList() else {
            val grouped = expList
                .groupBy { it.categoryId ?: "__none__" }
                .map { (catId, list) ->
                    val sum = list.sumOf { it.amountCents }
                    val cat = if (catId == "__none__") null else catById[catId]
                    Triple(
                        cat?.name ?: "Sem categoria",
                        parseHexColor(cat?.color, MbColors.AccentBright),
                        sum,
                    )
                }
                .sortedByDescending { it.third }
            val top4 = grouped.take(4)
            val others = grouped.drop(4).sumOf { it.third }
            val combined = if (others > 0L) top4 + Triple("Outros", MbColors.FgMuted, others) else top4
            combined.map { (name, color, sum) ->
                val pct = ((sum * 100.0) / total.toDouble()).toInt().coerceIn(1, 100)
                Triple(name, color, pct)
            }
        }
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Seletor de mês animado + botão Rápido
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
                        IconButton(onClick = { setMonth(MoneyAndDates.addYearMonths(selectedMonth, -1)) }) {
                            Icon(Icons.Rounded.ChevronLeft, contentDescription = "Mês anterior", tint = MbColors.FgMuted)
                        }
                        AnimatedMonthLabel(
                            yearMonth = selectedMonth,
                            text = MoneyAndDates.formatYearMonthPt(selectedMonth).uppercase(),
                            fontSize = 14.sp,
                        )
                        IconButton(onClick = { setMonth(MoneyAndDates.addYearMonths(selectedMonth, 1)) }) {
                            Icon(Icons.Rounded.ChevronRight, contentDescription = "Próximo mês", tint = MbColors.FgMuted)
                        }
                    }
                }

                Surface(
                    onClick = onOpenQuickEntry,
                    modifier = Modifier.height(46.dp).bounceClick(0.95f),
                    shape = RoundedCornerShape(50),
                    color = MbColors.ActiveSurface,
                    border = BorderStroke(0.75.dp, MbColors.Accent.copy(alpha = 0.5f)),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 15.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Rounded.AutoFixHigh, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Rápido", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MbColors.AccentBright)
                    }
                }
            }
        }

        // Busca compacta alinhada + Alternador Lista | Calendário
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    modifier = Modifier.weight(1f).height(44.dp),
                    shape = RoundedCornerShape(50),
                    color = MbColors.Surface,
                    border = BorderStroke(0.6.dp, MbColors.Border),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Rounded.Search, contentDescription = null, tint = MbColors.FgMuted, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                            if (search.isEmpty()) {
                                Text("Buscar lançamento...", fontSize = 13.sp, color = MbColors.FgMuted)
                            }
                            BasicTextField(
                                value = search,
                                onValueChange = { search = it },
                                singleLine = true,
                                textStyle = TextStyle(color = MbColors.Fg, fontSize = 14.sp),
                                cursorBrush = SolidColor(MbColors.Accent),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        if (search.isNotEmpty()) {
                            IconButton(
                                onClick = { search = "" },
                                modifier = Modifier.size(26.dp),
                            ) {
                                Icon(Icons.Rounded.Close, contentDescription = "Limpar", tint = MbColors.FgMuted, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }
                Surface(
                    onClick = { showFiltersSheet = true },
                    modifier = Modifier.height(44.dp).bounceClick(0.95f),
                    shape = RoundedCornerShape(50),
                    color = if (activeFilterCount > 0) MbColors.ActiveSurface else MbColors.Surface,
                    border = BorderStroke(
                        0.6.dp,
                        if (activeFilterCount > 0) MbColors.Accent else MbColors.Border,
                    ),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            Icons.Rounded.FilterList,
                            contentDescription = "Filtros",
                            tint = if (activeFilterCount > 0) MbColors.AccentBright else MbColors.FgMuted,
                            modifier = Modifier.size(18.dp),
                        )
                        if (activeFilterCount > 0) {
                            Spacer(Modifier.width(4.dp))
                            Text("$activeFilterCount", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MbColors.AccentBright)
                        }
                    }
                }
                if (trashTransactions.isNotEmpty()) {
                    Surface(
                        onClick = { showTrashSheet = true },
                        modifier = Modifier.height(44.dp).bounceClick(0.95f),
                        shape = RoundedCornerShape(50),
                        color = MbColors.Surface,
                        border = BorderStroke(0.6.dp, MbColors.Border),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.DeleteOutline, contentDescription = "Lixeira", tint = MbColors.FgMuted, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(3.dp))
                            Text("${trashTransactions.size}", fontSize = 11.sp, color = MbColors.FgMuted)
                        }
                    }
                }
                Surface(
                    modifier = Modifier.height(44.dp),
                    shape = RoundedCornerShape(50),
                    color = MbColors.Surface,
                    border = BorderStroke(0.6.dp, MbColors.Border),
                ) {
                    val listBg by animateColorAsState(if (displayMode == "list") MbColors.SegmentActive else Color.Transparent, label = "listBg")
                    val calBg by animateColorAsState(if (displayMode == "calendar") MbColors.SegmentActive else Color.Transparent, label = "calBg")
                    Row(
                        modifier = Modifier.padding(3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        IconButton(
                            onClick = { displayMode = "list" },
                            modifier = Modifier
                                .size(38.dp)
                                .clip(CircleShape)
                                .background(listBg),
                        ) {
                            Icon(Icons.Rounded.FormatListBulleted, contentDescription = "Lista", tint = if (displayMode == "list") MbColors.AccentBright else MbColors.FgMuted, modifier = Modifier.size(18.dp))
                        }
                        IconButton(
                            onClick = {
                                displayMode = "calendar"
                                if (!selectedCalendarDay.startsWith(selectedMonth)) {
                                    selectedCalendarDay = if (today.startsWith(selectedMonth)) today else "$selectedMonth-01"
                                }
                            },
                            modifier = Modifier
                                .size(38.dp)
                                .clip(CircleShape)
                                .background(calBg),
                        ) {
                            Icon(Icons.Rounded.CalendarMonth, contentDescription = "Calendário", tint = if (displayMode == "calendar") MbColors.AccentBright else MbColors.FgMuted, modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
        }

        // Card unificado de Saldo acumulado (com hero gradiente + números animados)
        item {
            MbHeroCard(cornerRadius = 22.dp, contentPadding = 18.dp) {
                Text("Saldo acumulado", fontSize = 12.sp, color = MbColors.FgMuted)
                Spacer(Modifier.height(2.dp))
                AnimatedBrlText(
                    cents = accumulatedBalance,
                    hideValues = hideValues,
                    fontSize = 30.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (accumulatedBalance < 0L) MbColors.Danger else MbColors.Success,
                )
                Spacer(Modifier.height(4.dp))
                val openingLabel = if (dashboard.balanceBase?.initialBalanceDate?.startsWith(selectedMonth) == true) {
                    "Em conta (saldo inicial)"
                } else {
                    "Saldo anterior"
                }
                Text(
                    text = "$openingLabel: ${MoneyAndDates.formatBrl(openingBalance, hideValues)} · Este mês: ${MoneyAndDates.formatBrl(monthNet, hideValues)}",
                    fontSize = 12.sp,
                    color = MbColors.FgMuted,
                )
                Spacer(Modifier.height(12.dp))
                HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                Spacer(Modifier.height(12.dp))
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Entradas", fontSize = 11.sp, color = MbColors.FgMuted)
                        AnimatedBrlText(monthIncomes, hideValues, prefix = "+", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Success)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Saídas", fontSize = 11.sp, color = MbColors.FgMuted)
                        AnimatedBrlText(monthExpenses, hideValues, prefix = "-", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Danger)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Guardado", fontSize = 11.sp, color = MbColors.FgMuted)
                        AnimatedBrlText(monthSavings, hideValues, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.AccentBright)
                    }
                }
            }
        }

        if (displayMode == "calendar") {
            item {
                val ymParts = selectedMonth.split("-")
                val year = ymParts[0].toInt()
                val monthNum = ymParts[1].toInt()
                val totalDays = MoneyAndDates.daysInMonth(year, monthNum)
                val firstDayOfWeek = LocalDate.of(year, monthNum, 1).dayOfWeek.value % 7 // 0=Dom
                val effectiveSelected = if (selectedCalendarDay.startsWith(selectedMonth)) selectedCalendarDay else "$selectedMonth-01"

                val dayBalances = remember(selectedMonth, openingBalance, autoEventsInMonth, dashboard.statementBills, monthTransactions) {
                    val map = mutableMapOf<String, Long>()
                    var running = openingBalance
                    for (d in 1..totalDays) {
                        val iso = MoneyAndDates.clampDate(year, monthNum, d)
                        val inc = autoEventsInMonth.filter { it.adjustedDate == iso }.sumOf { it.amountCents } +
                            monthTransactions.filter { it.date == iso && it.type == "income" && !CreditCardEngine.isNeutralForBudgetTotals(it) }.sumOf { it.amountCents }
                        val out = dashboard.statementBills.filter { it.dueDateIso == iso }.sumOf { it.totalCents } +
                            monthTransactions.filter { it.date == iso && it.type != "income" && it.creditCardId == null && !it.isCltPayrollLoan && !CreditCardEngine.isNeutralForBudgetTotals(it) }.sumOf { it.amountCents }
                        running += inc - out
                        map[iso] = running
                    }
                    map
                }

                MbCard(cornerRadius = 22.dp, contentPadding = 14.dp) {
                    val weekdays = listOf("Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb")
                    Row(modifier = Modifier.fillMaxWidth()) {
                        weekdays.forEach { wd ->
                            Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.Center) {
                                Text(wd, fontSize = 11.sp, color = MbColors.FgMuted)
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    val cells = List(firstDayOfWeek) { null } + (1..totalDays).toList()
                    cells.chunked(7).forEach { week ->
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            for (slot in 0 until 7) {
                                val dayNum = week.getOrNull(slot)
                                if (dayNum == null) {
                                    Spacer(modifier = Modifier.weight(1f).height(44.dp))
                                } else {
                                    val iso = MoneyAndDates.clampDate(year, monthNum, dayNum)
                                    val isSel = iso == effectiveSelected
                                    val hasIn = autoEventsInMonth.any { it.adjustedDate == iso } || monthTransactions.any { it.date == iso && it.type == "income" }
                                    val hasOut = monthTransactions.any { it.date == iso && it.type == "expense" && it.creditCardId == null }
                                    val hasCardOrSub = dashboard.statementBills.any { it.dueDateIso == iso } || monthTransactions.any { it.date == iso && (it.creditCardId != null || CreditCardEngine.isSubscription(it.notes)) }
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(44.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(if (isSel) MbColors.ActiveSurface else Color.Transparent)
                                            .border(
                                                width = if (isSel || iso == today) 1.dp else 0.dp,
                                                color = if (isSel) MbColors.Accent else if (iso == today) MbColors.Accent.copy(alpha = 0.45f) else Color.Transparent,
                                                shape = RoundedCornerShape(12.dp),
                                            )
                                            .clickable { selectedCalendarDay = iso },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                            Text(dayNum.toString(), fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                                            Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                                                if (hasIn) Box(Modifier.size(5.dp).clip(CircleShape).background(MbColors.Success))
                                                if (hasOut) Box(Modifier.size(5.dp).clip(CircleShape).background(MbColors.Danger))
                                                if (hasCardOrSub) Box(Modifier.size(5.dp).clip(CircleShape).background(MbColors.Accent))
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        Spacer(Modifier.height(4.dp))
                    }

                    Spacer(Modifier.height(10.dp))
                    HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                    Spacer(Modifier.height(10.dp))

                    val endBal = dayBalances[effectiveSelected] ?: openingBalance
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text(MoneyAndDates.formatIsoBr(effectiveSelected), fontSize = 15.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                            Text(
                                "Saldo previsto no fim do dia: ${MoneyAndDates.formatBrl(endBal, hideValues)}",
                                fontSize = 12.sp,
                                color = if (endBal < 0L) MbColors.Danger else MbColors.FgMuted,
                            )
                        }
                        Surface(
                            modifier = Modifier.clickable { onOpenNewForDate(effectiveSelected) },
                            shape = RoundedCornerShape(50),
                            color = MbColors.ActiveSurface,
                            border = BorderStroke(0.5.dp, MbColors.Accent.copy(alpha = 0.4f)),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Rounded.Add, contentDescription = null, tint = MbColors.Accent, modifier = Modifier.size(14.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Lançar", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = MbColors.Accent)
                            }
                        }
                    }

                    val dayAuto = autoEventsInMonth.filter { it.adjustedDate == effectiveSelected }
                    val dayBills = dashboard.statementBills.filter { it.dueDateIso == effectiveSelected }
                    val dayTxs = monthTransactions.filter { it.date == effectiveSelected }

                    if (dayAuto.isEmpty() && dayBills.isEmpty() && dayTxs.isEmpty()) {
                        Spacer(Modifier.height(8.dp))
                        Text("Nenhuma movimentação prevista nesta data.", fontSize = 12.sp, color = MbColors.FgMuted)
                    } else {
                        Spacer(Modifier.height(8.dp))
                        dayAuto.forEach { ev ->
                            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(ev.label, fontSize = 13.sp, color = MbColors.Fg)
                                Text(MoneyAndDates.formatBrl(ev.amountCents, hideValues, "+"), fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Success)
                            }
                        }
                        dayBills.forEach { bill ->
                            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(bill.description, fontSize = 13.sp, color = MbColors.Accent)
                                Text(MoneyAndDates.formatBrl(bill.totalCents, hideValues, "-"), fontSize = 13.sp, fontWeight = FontWeight.Medium, color = MbColors.Danger)
                            }
                        }
                        dayTxs.forEach { tx ->
                            Row(
                                Modifier.fillMaxWidth().clickable { onEditTransaction(tx) }.padding(vertical = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(tx.description, fontSize = 13.sp, color = MbColors.Fg)
                                Text(
                                    MoneyAndDates.formatBrl(tx.amountCents, hideValues, if (tx.type == "income") "+" else "-"),
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = if (tx.type == "income") MbColors.Success else MbColors.Danger,
                                )
                            }
                        }
                    }
                }
            }
        } else {
            if (!hideValues && topExpenseCategories.isNotEmpty()) {
                item {
                    val sweepAnim by animateFloatAsState(
                        targetValue = 1f,
                        animationSpec = tween(durationMillis = 600),
                        label = "donutSweep",
                    )
                    val topPct = topExpenseCategories.first().third
                    val sumPct = topExpenseCategories.sumOf { it.third }.coerceAtLeast(1)
                    MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                        Text("Gastos por categoria", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                        Spacer(Modifier.height(12.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier.size(96.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Canvas(modifier = Modifier.size(88.dp)) {
                                    val strokeW = 13.dp.toPx()
                                    var startAngle = -90f
                                    topExpenseCategories.forEach { (_, color, pct) ->
                                        val sweep = (pct.toFloat() / sumPct.toFloat()) * 360f * sweepAnim
                                        drawArc(
                                            color = color,
                                            startAngle = startAngle,
                                            sweepAngle = (sweep - 3f).coerceAtLeast(1f),
                                            useCenter = false,
                                            style = Stroke(width = strokeW, cap = StrokeCap.Round),
                                        )
                                        startAngle += sweep
                                    }
                                }
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text("$topPct%", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = MbColors.Fg)
                                    Text("maior", fontSize = 9.sp, color = MbColors.FgMuted)
                                }
                            }
                            Spacer(Modifier.width(16.dp))
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                topExpenseCategories.forEach { (catName, color, pct) ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(9.dp)
                                                .clip(CircleShape)
                                                .background(color),
                                        )
                                        Spacer(Modifier.width(8.dp))
                                        Text(
                                            text = catName,
                                            fontSize = 12.sp,
                                            color = MbColors.Fg,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f),
                                        )
                                        Spacer(Modifier.width(6.dp))
                                        Text("$pct%", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MbColors.FgMuted)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (monthTransactions.isEmpty()) {
                item {
                    MbCard {
                        Text("Nenhum lançamento neste mês.", fontSize = 14.sp, color = MbColors.FgMuted)
                    }
                }
            } else {
                items(monthTransactions, key = { it.id }) { tx ->
                    val cat = tx.categoryId?.let { catById[it] }
                    val card = tx.creditCardId?.let { cardById[it] }
                    val isCardPurchase = CreditCardEngine.isCardPurchaseTx(tx)
                    val isSub = CreditCardEngine.isSubscription(tx.notes)
                    val resolvedStmtYm = if (card != null) CreditCardEngine.resolveTransactionStatementMonth(tx, card) else null
                    val isPaid = if (isCardPurchase) {
                        tx.status == "paid" || (card != null && resolvedStmtYm != null && "${card.id}:$resolvedStmtYm" in paidStatementKeys)
                    } else {
                        tx.status == "paid"
                    }
                    val subDay = tx.date.takeLast(2).toIntOrNull() ?: 1
                    val pmLabel = when {
                        card != null && CreditCardEngine.isPixCredit(tx.notes) -> "Pix no crédito · ${card.name}"
                        card != null -> "Cartão ${card.name}"
                        else -> tx.paymentMethod.replaceFirstChar { it.uppercase() }
                    }

                    MbCard(
                        cornerRadius = 18.dp,
                        contentPadding = 14.dp,
                        onClick = { onEditTransaction(tx) },
                        modifier = Modifier.animateItem(),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(parseHexColor(cat?.color, if (isSub) MbColors.Accent else MbColors.FgMuted).copy(alpha = 0.2f)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = if (isSub) Icons.Rounded.Repeat else Icons.Rounded.FormatListBulleted,
                                    contentDescription = null,
                                    tint = parseHexColor(cat?.color, if (isSub) MbColors.Accent else MbColors.FgMuted),
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(
                                        text = tx.description,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Medium,
                                        color = if (isPaid) MbColors.FgMuted else MbColors.Fg,
                                        textDecoration = if (isPaid) TextDecoration.LineThrough else TextDecoration.None,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f, fill = false),
                                    )
                                    if (isSub) {
                                        StatusPill("Assinatura · todo dia $subDay")
                                    } else if (tx.installmentNumber != null && tx.installmentTotal != null) {
                                        StatusPill("${tx.installmentNumber}/${tx.installmentTotal}")
                                    }
                                }
                                Spacer(Modifier.height(2.dp))
                                Text(
                                    text = "${MoneyAndDates.formatShortDayMonth(tx.date)} · ${cat?.name ?: if (isSub) "Assinaturas" else "Sem categoria"} · $pmLabel",
                                    fontSize = 12.sp,
                                    color = MbColors.FgMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (isCardPurchase && card != null && resolvedStmtYm != null) {
                                    Text(
                                        text = CreditCardEngine.formatStatementEntryLabel(resolvedStmtYm, card.closingDay, card.dueDay),
                                        fontSize = 11.sp,
                                        color = MbColors.FgMuted.copy(alpha = 0.85f),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            Spacer(Modifier.width(8.dp))
                            Column(horizontalAlignment = Alignment.End) {
                                Text(
                                    text = MoneyAndDates.formatBrl(
                                        tx.amountCents,
                                        hideValues = hideValues,
                                        prefix = if (tx.type == "income") "+" else "-",
                                    ),
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = when (tx.type) {
                                        "income" -> MbColors.Success
                                        "savings" -> MbColors.Accent
                                        else -> MbColors.Danger
                                    },
                                )
                                Spacer(Modifier.height(4.dp))
                                if (isCardPurchase) {
                                    StatusPill(
                                        text = if (isPaid) "Paga" else "No cartão",
                                        color = if (isPaid) MbColors.Success else MbColors.Accent,
                                        backgroundColor = if (isPaid) MbColors.Success.copy(alpha = 0.15f) else MbColors.ActiveSurface,
                                    )
                                } else {
                                    IconButton(
                                        onClick = {
                                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                            onToggleStatus(tx.id)
                                        },
                                        modifier = Modifier.size(28.dp),
                                    ) {
                                        AnimatedContent(
                                            targetState = isPaid,
                                            transitionSpec = { fadeIn(tween(150)) togetherWith fadeOut(tween(120)) },
                                            label = "paidIcon",
                                        ) { paid ->
                                            Icon(
                                                imageVector = if (paid) Icons.Rounded.CheckCircle else Icons.Rounded.RadioButtonUnchecked,
                                                contentDescription = if (paid) "Marcar pendente" else "Marcar pago",
                                                tint = if (paid) MbColors.Success else MbColors.FgMuted,
                                                modifier = Modifier.size(21.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Bottom sheet de Filtros (Tipo, Status, Categoria)
    if (showFiltersSheet) {
        ModalBottomSheet(
            onDismissRequest = { showFiltersSheet = false },
            containerColor = MbColors.Background,
            contentColor = MbColors.Fg,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Filtrar lançamentos", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                    if (activeFilterCount > 0) {
                        TextButton(
                            onClick = {
                                typeFilter = "all"
                                statusFilter = "all"
                                categoryFilter = null
                            },
                        ) {
                            Text("Limpar", color = MbColors.AccentBright)
                        }
                    }
                }

                Text("Tipo", fontSize = 12.sp, color = MbColors.FgMuted)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("all" to "Todos", "expense" to "Saídas", "income" to "Entradas", "savings" to "Guardado").forEach { (id, lbl) ->
                        FilterChip(
                            selected = typeFilter == id,
                            onClick = { typeFilter = id },
                            label = { Text(lbl, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MbColors.ActiveSurface,
                                selectedLabelColor = MbColors.AccentBright,
                                containerColor = MbColors.Surface,
                                labelColor = MbColors.FgMuted,
                            ),
                        )
                    }
                }

                Text("Status", fontSize = 12.sp, color = MbColors.FgMuted)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("all" to "Todos", "paid" to "Pagos", "pending" to "Pendentes").forEach { (id, lbl) ->
                        FilterChip(
                            selected = statusFilter == id,
                            onClick = { statusFilter = id },
                            label = { Text(lbl, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MbColors.ActiveSurface,
                                selectedLabelColor = MbColors.AccentBright,
                                containerColor = MbColors.Surface,
                                labelColor = MbColors.FgMuted,
                            ),
                        )
                    }
                }

                if (snap.categories.isNotEmpty()) {
                    Text("Categoria", fontSize = 12.sp, color = MbColors.FgMuted)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        FilterChip(
                            selected = categoryFilter == null,
                            onClick = { categoryFilter = null },
                            label = { Text("Todas", fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MbColors.ActiveSurface,
                                selectedLabelColor = MbColors.AccentBright,
                                containerColor = MbColors.Surface,
                                labelColor = MbColors.FgMuted,
                            ),
                        )
                        snap.categories.forEach { cat ->
                            FilterChip(
                                selected = categoryFilter == cat.id,
                                onClick = { categoryFilter = if (categoryFilter == cat.id) null else cat.id },
                                label = { Text(cat.name, fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = MbColors.ActiveSurface,
                                    selectedLabelColor = MbColors.AccentBright,
                                    containerColor = MbColors.Surface,
                                    labelColor = MbColors.FgMuted,
                                ),
                            )
                        }
                    }
                }

                Button(
                    onClick = { showFiltersSheet = false },
                    modifier = Modifier.fillMaxWidth().height(46.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text("Aplicar filtros", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    // Bottom sheet da Lixeira (restaurar ou excluir de vez)
    if (showTrashSheet) {
        ModalBottomSheet(
            onDismissRequest = { showTrashSheet = false },
            containerColor = MbColors.Background,
            contentColor = MbColors.Fg,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Lixeira (${trashTransactions.size})", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                if (trashTransactions.isEmpty()) {
                    Text("A lixeira está vazia.", fontSize = 13.sp, color = MbColors.FgMuted)
                } else {
                    trashTransactions.take(20).forEach { tx ->
                        MbCard(cornerRadius = 16.dp, contentPadding = 12.dp) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(tx.description, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        "${MoneyAndDates.formatIsoBr(tx.date)} · ${MoneyAndDates.formatBrl(tx.amountCents, hideValues)}",
                                        fontSize = 12.sp,
                                        color = MbColors.FgMuted,
                                    )
                                }
                                IconButton(onClick = { onRestoreTransaction(tx.id) }) {
                                    Icon(Icons.Rounded.RestoreFromTrash, contentDescription = "Restaurar", tint = MbColors.Success)
                                }
                                IconButton(onClick = { onHardDeleteTransaction(tx.id) }) {
                                    Icon(Icons.Rounded.DeleteForever, contentDescription = "Excluir definitivo", tint = MbColors.Danger)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
