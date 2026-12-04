package com.saviocsta.meubolso.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.Savings
import androidx.compose.material.icons.rounded.Schedule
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
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.data.local.PayScheduleEntity
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.domain.finance.CltAndExtrasEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.domain.finance.SalaryReceipt
import com.saviocsta.meubolso.ui.ComputedDashboardState
import com.saviocsta.meubolso.ui.components.AnimatedBrlText
import com.saviocsta.meubolso.ui.components.AnimatedMonthLabel
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.MbDateField
import com.saviocsta.meubolso.ui.components.MbHeroCard
import com.saviocsta.meubolso.ui.components.MbSegmentedControl
import com.saviocsta.meubolso.ui.components.StatusPill
import com.saviocsta.meubolso.ui.components.bounceClick
import com.saviocsta.meubolso.ui.components.mbTextFieldColors

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun SalaryScreen(
    dashboard: ComputedDashboardState,
    hideValues: Boolean,
    addEventTrigger: Int = 0,
    externalSelectedMonth: String? = null,
    onExternalSelectMonth: ((String) -> Unit)? = null,
    onSavePayEvent: (label: String, eventType: String, dateIso: String, amountCents: Long) -> Unit,
    onRegisterSalaryReceipt: (event: AccountAndCycleEngine.EffectivePayEvent, dateIso: String, amountCents: Long, startsNewCycle: Boolean) -> Unit,
    onUndoSalaryReceipt: (String) -> Unit,
    onDeletePayEvent: (String) -> Unit,
    onSavePaySchedule: (
        existingId: String?,
        name: String,
        frequency: String,
        ruleType: String,
        dayValue: Int,
        secondDayValue: Int?,
        defaultAmountCents: Long,
        grossAmountCents: Long?,
        isClt: Boolean,
        q1NetCents: Long?,
        q2NetCents: Long?,
        cltLoanQ1Cents: Long,
        cltLoanQ2Cents: Long,
        cltLoanEndMonth: String?,
    ) -> Unit,
    onDeletePaySchedule: (String) -> Unit,
) {
    val snap = dashboard.snapshot
    val cycle = dashboard.cycleSummary
    val today = dashboard.todayIso
    var localSelectedMonth by remember { mutableStateOf(today.take(7)) }
    val selectedMonth = externalSelectedMonth ?: localSelectedMonth
    val setMonth: (String) -> Unit = { next ->
        if (onExternalSelectMonth != null) onExternalSelectMonth(next) else localSelectedMonth = next
    }
    var showAddEventModal by remember { mutableStateOf(false) }
    var editingSchedule by remember { mutableStateOf<PayScheduleEntity?>(null) }
    var showScheduleModal by remember { mutableStateOf(false) }
    var receivingEvent by remember { mutableStateOf<AccountAndCycleEngine.EffectivePayEvent?>(null) }

    LaunchedEffect(addEventTrigger) {
        if (addEventTrigger > 0) {
            showAddEventModal = true
        }
    }

    val monthEvents = remember(selectedMonth, snap.paySchedules, snap.payEvents, snap.holidays) {
        AccountAndCycleEngine.buildEffectivePayEvents(
            schedules = snap.paySchedules,
            manualEvents = snap.payEvents,
            months = listOf(selectedMonth),
            holidays = snap.holidays,
        )
    }

    val totalMonthPayCents = remember(monthEvents) { monthEvents.sumOf { it.amountCents } }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (cycle != null) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    MbHeroCard(cornerRadius = 22.dp, contentPadding = 16.dp) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column {
                                Text("Ciclo atual", fontSize = 12.sp, color = MbColors.FgMuted)
                                Spacer(Modifier.height(2.dp))
                                Text(
                                    "${MoneyAndDates.formatIsoBr(cycle.cycleStartDate)} → ${MoneyAndDates.formatIsoBr(cycle.nextPayDate)}",
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = MbColors.Fg,
                                )
                            }
                            StatusPill(
                                text = "Faltam ${cycle.remainingDays} ${if (cycle.remainingDays == 1) "dia" else "dias"}",
                                color = MbColors.AccentBright,
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        MbCard(
                            cornerRadius = 18.dp,
                            contentPadding = 14.dp,
                            modifier = Modifier.weight(1f),
                        ) {
                            val currentBalance = dashboard.balanceBase?.inAccountsTodayCents ?: 0L
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(Icons.Rounded.AccountBalanceWallet, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(16.dp))
                                Text("Saldo atual", fontSize = 11.sp, color = MbColors.FgMuted)
                            }
                            Spacer(Modifier.height(6.dp))
                            AnimatedBrlText(
                                cents = currentBalance,
                                hideValues = hideValues,
                                fontSize = 19.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (currentBalance < 0L) MbColors.Danger else MbColors.Success,
                            )
                        }
                        MbCard(
                            cornerRadius = 18.dp,
                            contentPadding = 14.dp,
                            modifier = Modifier.weight(1f),
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(Icons.Rounded.Savings, contentDescription = null, tint = MbColors.Purple, modifier = Modifier.size(16.dp))
                                Text("Sobra no ciclo", fontSize = 11.sp, color = MbColors.FgMuted)
                            }
                            Spacer(Modifier.height(6.dp))
                            AnimatedBrlText(
                                cents = cycle.remainingCents,
                                hideValues = hideValues,
                                fontSize = 19.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (cycle.remainingCents < 0L) MbColors.Danger else MbColors.Fg,
                            )
                        }
                    }
                }
            }
        }

        // Navegador de mês + botões Evento e Regra/CLT
        item {
            MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = { setMonth(MoneyAndDates.addYearMonths(selectedMonth, -1)) }) {
                        Icon(Icons.Rounded.ChevronLeft, contentDescription = "Mês anterior", tint = MbColors.Fg)
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        AnimatedMonthLabel(
                            yearMonth = selectedMonth,
                            text = MoneyAndDates.formatMonthLabel(selectedMonth).replaceFirstChar { it.uppercase() },
                            fontSize = 16.sp,
                        )
                        Text(
                            "Total previsto: ${MoneyAndDates.formatBrl(totalMonthPayCents, hideValues = hideValues)}",
                            fontSize = 12.sp,
                            color = MbColors.Success,
                        )
                    }
                    IconButton(onClick = { setMonth(MoneyAndDates.addYearMonths(selectedMonth, 1)) }) {
                        Icon(Icons.Rounded.ChevronRight, contentDescription = "Próximo mês", tint = MbColors.Fg)
                    }
                }

                // Distribuição semanal dos recebimentos (S1..S4)
                val weeklyBuckets = remember(monthEvents) {
                    val b = LongArray(4)
                    monthEvents.forEach { ev ->
                        val day = ev.adjustedDate.takeLast(2).toIntOrNull() ?: 1
                        val idx = when {
                            day <= 7 -> 0
                            day <= 14 -> 1
                            day <= 21 -> 2
                            else -> 3
                        }
                        b[idx] += ev.amountCents.coerceAtLeast(0L)
                    }
                    b
                }
                if (!hideValues && weeklyBuckets.any { it > 0L }) {
                    Spacer(Modifier.height(10.dp))
                    val barProgress by animateFloatAsState(
                        targetValue = 1f,
                        animationSpec = tween(durationMillis = 550),
                        label = "salaryWeeklyBars",
                    )
                    val maxBucket = weeklyBuckets.maxOrNull()?.coerceAtLeast(1L) ?: 1L
                    val trackColor = MbColors.Background.copy(alpha = 0.7f)
                    val accentTop = MbColors.AccentBright
                    val accentBottom = MbColors.Accent
                    Canvas(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(78.dp),
                    ) {
                        val slotW = size.width / 4f
                        val barW = (slotW * 0.44f).coerceAtMost(44.dp.toPx())
                        val maxBarH = size.height - 8.dp.toPx()
                        for (i in 0 until 4) {
                            val left = slotW * i + (slotW - barW) / 2f
                            drawRoundRect(
                                color = trackColor,
                                topLeft = Offset(left, 4.dp.toPx()),
                                size = Size(barW, maxBarH),
                                cornerRadius = CornerRadius(10.dp.toPx(), 10.dp.toPx()),
                            )
                            val ratio = (weeklyBuckets[i].toFloat() / maxBucket.toFloat()).coerceIn(0f, 1f)
                            val h = if (weeklyBuckets[i] > 0L) (maxBarH * ratio * barProgress).coerceAtLeast(8.dp.toPx()) else 0f
                            if (h > 0f) {
                                val top = 4.dp.toPx() + (maxBarH - h)
                                drawRoundRect(
                                    brush = Brush.verticalGradient(listOf(accentTop, accentBottom)),
                                    topLeft = Offset(left, top),
                                    size = Size(barW, h),
                                    cornerRadius = CornerRadius(10.dp.toPx(), 10.dp.toPx()),
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(4.dp))
                    Row(modifier = Modifier.fillMaxWidth()) {
                        listOf("S1 (1–7)", "S2 (8–14)", "S3 (15–21)", "S4 (22+)").forEach { lbl ->
                            Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.Center) {
                                Text(lbl, fontSize = 10.sp, color = MbColors.FgMuted)
                            }
                        }
                    }
                }

                Spacer(Modifier.height(10.dp))
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = { showAddEventModal = true },
                        modifier = Modifier.weight(1f).height(42.dp).bounceClick(0.97f),
                        shape = RoundedCornerShape(50),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MbColors.ActiveSurface,
                            contentColor = MbColors.AccentBright,
                        ),
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("13º / Extra", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Button(
                        onClick = {
                            editingSchedule = null
                            showScheduleModal = true
                        },
                        modifier = Modifier.weight(1f).height(42.dp).bounceClick(0.97f),
                        shape = RoundedCornerShape(50),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MbColors.Accent,
                            contentColor = MbColors.AccentFg,
                        ),
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Regra / CLT", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }

        // Eventos do mês
        item {
            Text(
                "Pagamentos de ${MoneyAndDates.formatMonthShort(selectedMonth)}",
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = MbColors.FgMuted,
                modifier = Modifier.padding(horizontal = 4.dp),
            )
        }

        if (monthEvents.isEmpty()) {
            item {
                MbCard {
                    Text(
                        "Nenhum pagamento previsto para ${MoneyAndDates.formatMonthLabel(selectedMonth)}.",
                        fontSize = 14.sp,
                        color = MbColors.FgMuted,
                    )
                }
            }
        } else {
            item {
                MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                    monthEvents.forEachIndexed { idx, ev ->
                        if (idx > 0) {
                            HorizontalDivider(
                                color = MbColors.Border,
                                thickness = 0.5.dp,
                                modifier = Modifier.padding(vertical = 10.dp),
                            )
                        }
                        val isManual = !ev.id.startsWith("auto:")
                        val needsConfirm = isManual && ev.status == "expected"
                        val receipt = SalaryReceipt.parse(ev.notes)
                        val typeLabel = when (ev.eventType) {
                            "thirteenth_first", "thirteenth_second", "thirteenth" -> "13º salário"
                            "vacation" -> "Férias"
                            "extra" -> "Extra"
                            else -> "Salário"
                        }
                        Column(modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(38.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(MbColors.Success.copy(alpha = 0.16f)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Rounded.Payments, contentDescription = null, tint = MbColors.Success, modifier = Modifier.size(18.dp))
                                }
                                Spacer(Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(ev.label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Text(MoneyAndDates.formatIsoBr(ev.adjustedDate), fontSize = 12.sp, color = MbColors.FgMuted)
                                        StatusPill(
                                            text = if (ev.status == "received") "Recebido" else typeLabel,
                                            color = if (needsConfirm && ev.adjustedDate < today) MbColors.Warning else MbColors.Success,
                                            backgroundColor = (if (needsConfirm && ev.adjustedDate < today) MbColors.Warning else MbColors.Success).copy(alpha = 0.14f),
                                        )
                                    }
                                }
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    MoneyAndDates.formatBrl(ev.amountCents, hideValues = hideValues, prefix = "+"),
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = MbColors.Success,
                                )
                            }
                            if (receipt != null && ev.scheduledDate != ev.adjustedDate) {
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    (if (ev.adjustedDate < ev.scheduledDate) "Recebido antecipado" else "Recebido depois") +
                                        " · previsto para ${MoneyAndDates.formatIsoBr(ev.scheduledDate)}",
                                    fontSize = 12.sp,
                                    color = MbColors.FgMuted,
                                )
                            }
                            if (!isManual || ev.status == "expected" || receipt != null) {
                                Spacer(Modifier.height(6.dp))
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.End,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    if (receipt != null) {
                                        OutlinedButton(
                                            onClick = { onUndoSalaryReceipt(ev.id) },
                                            shape = RoundedCornerShape(50),
                                            modifier = Modifier.height(32.dp),
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 2.dp),
                                        ) {
                                            Text("Desfazer recebimento", fontSize = 11.sp, color = MbColors.FgMuted)
                                        }
                                    }
                                    if (ev.status == "expected") {
                                        OutlinedButton(
                                            onClick = { receivingEvent = ev },
                                            shape = RoundedCornerShape(50),
                                            border = BorderStroke(0.6.dp, MbColors.Success.copy(alpha = 0.5f)),
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 2.dp),
                                            modifier = Modifier.height(32.dp),
                                        ) {
                                            Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = MbColors.Success, modifier = Modifier.size(14.dp))
                                            Spacer(Modifier.width(4.dp))
                                            Text("Já recebi", fontSize = 11.sp, color = MbColors.Success)
                                        }
                                        Spacer(Modifier.width(6.dp))
                                    }
                                    if (isManual && receipt == null) {
                                        IconButton(
                                            onClick = { onDeletePayEvent(ev.id) },
                                            modifier = Modifier.size(30.dp),
                                        ) {
                                            Icon(Icons.Rounded.DeleteOutline, contentDescription = "Remover evento", tint = MbColors.FgMuted, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Regras de pagamento ativas (com editar e excluir!)
        item {
            Text(
                "Regras de salário (${snap.paySchedules.count { it.isActive }})",
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = MbColors.FgMuted,
                modifier = Modifier.padding(horizontal = 4.dp),
            )
        }

        if (snap.paySchedules.none { it.isActive }) {
            item {
                MbCard {
                    Text(
                        "Nenhuma regra de salário ativa. Toque em 'Regra / CLT' acima para cadastrar seu salário mensal ou quinzenal.",
                        fontSize = 13.sp,
                        color = MbColors.FgMuted,
                    )
                }
            }
        } else {
            item {
                MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                    snap.paySchedules.filter { it.isActive }.forEachIndexed { idx, s ->
                        if (idx > 0) {
                            HorizontalDivider(
                                color = MbColors.Border,
                                thickness = 0.5.dp,
                                modifier = Modifier.padding(vertical = 10.dp),
                            )
                        }
                        val freqLabel = if (s.frequency == "biweekly") "Quinzenal" else "Mensal"
                        val ruleLabel = if (s.ruleType == "nth_business_day") "${s.dayValue}º dia útil" else "Dia ${s.dayValue}"
                        val extraDay = if (s.frequency == "biweekly") " e dia ${s.secondDayValue ?: 20}" else ""

                        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(36.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MbColors.ActiveSurface),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Schedule, contentDescription = null, tint = MbColors.AccentBright, modifier = Modifier.size(18.dp))
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text(s.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                                    if (s.isClt) StatusPill("CLT")
                                }
                                Text("$freqLabel · $ruleLabel$extraDay", fontSize = 12.sp, color = MbColors.FgMuted)
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(MoneyAndDates.formatBrl(s.defaultAmountCents, hideValues = hideValues), fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                                Row {
                                    IconButton(
                                        onClick = {
                                            editingSchedule = s
                                            showScheduleModal = true
                                        },
                                        modifier = Modifier.size(28.dp),
                                    ) {
                                        Icon(Icons.Rounded.Edit, contentDescription = "Editar regra", tint = MbColors.FgMuted, modifier = Modifier.size(16.dp))
                                    }
                                    IconButton(
                                        onClick = { onDeletePaySchedule(s.id) },
                                        modifier = Modifier.size(28.dp),
                                    ) {
                                        Icon(Icons.Rounded.DeleteOutline, contentDescription = "Excluir regra", tint = MbColors.Danger.copy(alpha = 0.85f), modifier = Modifier.size(16.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Modal Novo Evento (13º, Férias, Extra)
    if (showAddEventModal) {
        var label by remember { mutableStateOf("") }
        var amountText by remember { mutableStateOf("") }
        var dateBr by remember {
            mutableStateOf(
                MoneyAndDates.formatIsoBr(
                    if (selectedMonth == today.take(7)) today else "$selectedMonth-15",
                ),
            )
        }
        var dateError by remember { mutableStateOf<String?>(null) }
        var eventType by remember { mutableStateOf("extra") }

        val eventTypes = listOf(
            "extra" to "Renda extra",
            "thirteenth_first" to "13º (1ª parc.)",
            "thirteenth_second" to "13º (2ª parc.)",
            "vacation" to "Férias",
            "salary" to "Salário",
        )

        ModalBottomSheet(onDismissRequest = { showAddEventModal = false }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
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
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Novo evento de renda", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                    IconButton(onClick = { showAddEventModal = false }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Fechar", tint = MbColors.FgMuted)
                    }
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    eventTypes.forEach { (id, title) ->
                        FilterChip(
                            selected = eventType == id,
                            onClick = {
                                eventType = id
                                if (label.isBlank()) label = title
                            },
                            label = { Text(title, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(selectedContainerColor = MbColors.ActiveSurface, selectedLabelColor = MbColors.AccentBright),
                        )
                    }
                }
                OutlinedTextField(value = label, onValueChange = { label = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Descrição") }, placeholder = { Text("Ex.: 13º salário, Bônus, Freela") }, singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                OutlinedTextField(value = amountText, onValueChange = { amountText = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Valor líquido (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                MbDateField(
                    valueBr = dateBr,
                    onValueBrChange = {
                        dateBr = it
                        dateError = null
                    },
                    todayIso = today,
                    label = "Data de recebimento",
                    errorText = dateError,
                    modifier = Modifier.fillMaxWidth(),
                )
                Button(
                    onClick = {
                        val cents = MoneyAndDates.parseBrlToCents(amountText)
                        val validDate = MoneyAndDates.parseBrDateToIso(dateBr)
                        dateError = if (validDate == null) "Use dd/mm/aaaa." else null
                        if (label.isNotBlank() && cents > 0L && validDate != null) {
                            onSavePayEvent(label.trim(), eventType, validDate, cents)
                            showAddEventModal = false
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text("Salvar evento", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    receivingEvent?.let { ev ->
        var dateBr by remember(ev.id) { mutableStateOf(MoneyAndDates.formatIsoBr(today)) }
        var amountText by remember(ev.id) { mutableStateOf(MoneyAndDates.centsToInput(ev.amountCents)) }
        var startsNewCycle by remember(ev.id) { mutableStateOf(true) }
        var error by remember(ev.id) { mutableStateOf<String?>(null) }

        ModalBottomSheet(onDismissRequest = { receivingEvent = null }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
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
                Text("Já recebi: ${ev.label}", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                Text("Previsto para ${MoneyAndDates.formatIsoBr(ev.adjustedDate)}. Informe quando e quanto caiu.", fontSize = 13.sp, color = MbColors.FgMuted)
                OutlinedTextField(value = amountText, onValueChange = { amountText = it; error = null }, modifier = Modifier.fillMaxWidth(), label = { Text("Valor recebido (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                MbDateField(
                    valueBr = dateBr,
                    onValueBrChange = { dateBr = it; error = null },
                    todayIso = today,
                    label = "Data em que recebeu",
                    errorText = error,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Começar o novo ciclo agora", fontSize = 14.sp, color = MbColors.Fg)
                        Text(
                            if (startsNewCycle) "O ciclo atual termina na véspera do recebimento."
                            else "O dinheiro entra no ciclo atual.",
                            fontSize = 12.sp,
                            color = MbColors.FgMuted,
                        )
                    }
                    Switch(checked = startsNewCycle, onCheckedChange = { startsNewCycle = it })
                }
                Button(
                    onClick = {
                        val cents = MoneyAndDates.parseBrlToCents(amountText)
                        val iso = MoneyAndDates.parseBrDateToIso(dateBr)
                        error = when {
                            iso == null -> "Use dd/mm/aaaa."
                            iso > today -> "A data não pode ser no futuro."
                            cents <= 0L -> "Informe um valor maior que zero."
                            else -> null
                        }
                        if (error == null && iso != null) {
                            onRegisterSalaryReceipt(ev, iso, cents, startsNewCycle)
                            receivingEvent = null
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text("Confirmar recebimento", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    // Modal Criar/Editar Regra de Salário com Calculadora CLT ao vivo
    if (showScheduleModal) {
        val ed = editingSchedule
        var name by remember(ed?.id) { mutableStateOf(ed?.name ?: "Salário") }
        var isClt by remember(ed?.id) { mutableStateOf(ed?.isClt ?: true) }
        var frequency by remember(ed?.id) { mutableStateOf(ed?.frequency ?: "monthly") }
        var ruleType by remember(ed?.id) { mutableStateOf(ed?.ruleType ?: "nth_business_day") }
        var dayVal by remember(ed?.id) { mutableStateOf((ed?.dayValue ?: 5).toString()) }
        var secondDayVal by remember(ed?.id) { mutableStateOf((ed?.secondDayValue ?: 20).toString()) }
        var grossOrNetText by remember(ed?.id) {
            mutableStateOf(
                if (ed != null) MoneyAndDates.centsToInput(if (ed.isClt && ed.grossAmountCents != null) ed.grossAmountCents else ed.defaultAmountCents)
                else "",
            )
        }
        var dependentsText by remember(ed?.id) { mutableStateOf("0") }
        var otherDiscText by remember(ed?.id) { mutableStateOf("") }
        var loanQ1Text by remember(ed?.id) { mutableStateOf(if (ed != null && ed.cltLoanQ1Cents > 0L) MoneyAndDates.centsToInput(ed.cltLoanQ1Cents) else "") }
        var loanQ2Text by remember(ed?.id) { mutableStateOf(if (ed != null && ed.cltLoanQ2Cents > 0L) MoneyAndDates.centsToInput(ed.cltLoanQ2Cents) else "") }
        var loanEndMonth by remember(ed?.id) { mutableStateOf(ed?.cltLoanEndMonth ?: "") }
        var q1PctText by remember(ed?.id) { mutableStateOf("40") }

        val inputCents = MoneyAndDates.parseBrlToCents(grossOrNetText)
        val cltPreview = remember(isClt, inputCents, dependentsText, otherDiscText, loanQ1Text, loanQ2Text, frequency, q1PctText) {
            if (!isClt || inputCents <= 0L) null
            else CltAndExtrasEngine.calculateCltNet(
                grossCents = inputCents,
                dependents = dependentsText.toIntOrNull() ?: 0,
                otherDiscountsCents = MoneyAndDates.parseBrlToCents(otherDiscText),
                cltLoanQ1Cents = MoneyAndDates.parseBrlToCents(loanQ1Text),
                cltLoanQ2Cents = MoneyAndDates.parseBrlToCents(loanQ2Text),
                isBiweekly = frequency == "biweekly",
                q1Percentage = q1PctText.toIntOrNull() ?: 40,
            )
        }

        ModalBottomSheet(onDismissRequest = { showScheduleModal = false }, containerColor = MbColors.Background, contentColor = MbColors.Fg) {
            Column(
                Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(if (ed != null) "Editar regra de salário" else "Nova regra de salário", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)

                OutlinedTextField(value = name, onValueChange = { name = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Nome da renda") }, singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())

                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Calculadora CLT automática", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                        Text("Calcula INSS, IRRF e descontos automaticamente", fontSize = 11.sp, color = MbColors.FgMuted)
                    }
                    Switch(
                        checked = isClt,
                        onCheckedChange = { isClt = it },
                        colors = SwitchDefaults.colors(checkedThumbColor = MbColors.AccentFg, checkedTrackColor = MbColors.Accent),
                    )
                }

                MbSegmentedControl(
                    options = listOf("monthly" to "Mensal", "biweekly" to "Quinzenal"),
                    selected = frequency,
                    onSelect = { frequency = it },
                )

                MbSegmentedControl(
                    options = listOf("nth_business_day" to "Dia útil (ex.: 5º)", "fixed_day" to "Dia fixo"),
                    selected = ruleType,
                    onSelect = { ruleType = it },
                )

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = dayVal,
                        onValueChange = { dayVal = it.filter { c -> c.isDigit() }.take(2) },
                        modifier = Modifier.weight(1f),
                        label = { Text(if (ruleType == "nth_business_day") "Nº dia útil" else "Dia pagamento") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        colors = mbTextFieldColors(),
                    )
                    if (frequency == "biweekly") {
                        OutlinedTextField(
                            value = secondDayVal,
                            onValueChange = { secondDayVal = it.filter { c -> c.isDigit() }.take(2) },
                            modifier = Modifier.weight(1f),
                            label = { Text("Dia 2ª quinzena") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = mbTextFieldColors(),
                        )
                    }
                }

                OutlinedTextField(
                    value = grossOrNetText,
                    onValueChange = { grossOrNetText = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(if (isClt) "Salário bruto mensal (R$)" else "Valor líquido mensal (R$)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    colors = mbTextFieldColors(),
                )

                if (isClt) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedTextField(value = dependentsText, onValueChange = { dependentsText = it.filter { c -> c.isDigit() }.take(2) }, modifier = Modifier.weight(1f), label = { Text("Dependentes") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                        OutlinedTextField(value = otherDiscText, onValueChange = { otherDiscText = it }, modifier = Modifier.weight(1f), label = { Text("Outros desc. (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                    }
                    if (frequency == "biweekly") {
                        OutlinedTextField(value = q1PctText, onValueChange = { q1PctText = it.filter { c -> c.isDigit() }.take(2) }, modifier = Modifier.fillMaxWidth(), label = { Text("Adiantamento 1ª quinzena (%)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedTextField(value = loanQ1Text, onValueChange = { loanQ1Text = it }, modifier = Modifier.weight(1f), label = { Text("Consignado Q1 (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                        OutlinedTextField(value = loanQ2Text, onValueChange = { loanQ2Text = it }, modifier = Modifier.weight(1f), label = { Text("Consignado Q2 (R$)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())
                    }
                    OutlinedTextField(value = loanEndMonth, onValueChange = { loanEndMonth = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Fim consignado (opcional, AAAA-MM)") }, placeholder = { Text("Ex.: 2027-06") }, singleLine = true, shape = RoundedCornerShape(14.dp), colors = mbTextFieldColors())

                    if (cltPreview != null) {
                        MbCard(containerColor = MbColors.ActiveSurface, borderColor = MbColors.Accent.copy(alpha = 0.45f)) {
                            Text("Prévia CLT líquida", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MbColors.AccentBright)
                            Spacer(Modifier.height(6.dp))
                            Text("INSS: -${MoneyAndDates.formatBrl(cltPreview.inssCents)} · IRRF: -${MoneyAndDates.formatBrl(cltPreview.irrfCents)}", fontSize = 12.sp, color = MbColors.FgMuted)
                            Text("Líquido mensal: ${MoneyAndDates.formatBrl(cltPreview.netMonthlyCents)}", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Success)
                            if (frequency == "biweekly") {
                                Text(
                                    "1ª quinzena: ${MoneyAndDates.formatBrl(cltPreview.q1NetCents)} · 2ª quinzena: ${MoneyAndDates.formatBrl(cltPreview.q2NetCents)}",
                                    fontSize = 12.sp,
                                    color = MbColors.Fg,
                                )
                            }
                        }
                    }
                }

                Button(
                    onClick = {
                        if (name.isNotBlank() && inputCents > 0L) {
                            val netMonthly = cltPreview?.netMonthlyCents ?: inputCents
                            val q1 = if (frequency == "biweekly") cltPreview?.q1NetCents ?: (netMonthly / 2L) else null
                            val q2 = if (frequency == "biweekly") cltPreview?.q2NetCents ?: (netMonthly - (q1 ?: 0L)) else null
                            onSavePaySchedule(
                                ed?.id,
                                name.trim(),
                                frequency,
                                ruleType,
                                dayVal.toIntOrNull() ?: 5,
                                if (frequency == "biweekly") secondDayVal.toIntOrNull() ?: 20 else null,
                                netMonthly,
                                if (isClt) inputCents else null,
                                isClt,
                                q1,
                                q2,
                                MoneyAndDates.parseBrlToCents(loanQ1Text),
                                MoneyAndDates.parseBrlToCents(loanQ2Text),
                                loanEndMonth.trim().takeIf { Regex("^\\d{4}-\\d{2}$").matches(it) },
                            )
                            showScheduleModal = false
                        }
                    },
                    enabled = name.isNotBlank() && inputCents > 0L,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = MbColors.Accent, contentColor = MbColors.AccentFg),
                ) {
                    Text(if (ed != null) "Salvar alterações" else "Salvar regra de salário", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
