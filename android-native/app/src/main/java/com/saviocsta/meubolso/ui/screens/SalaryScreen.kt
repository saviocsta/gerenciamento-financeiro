package com.saviocsta.meubolso.ui.screens

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Payments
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
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.ui.ComputedDashboardState
import com.saviocsta.meubolso.ui.components.AnimatedBrlText
import com.saviocsta.meubolso.ui.components.AnimatedMonthLabel
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.MbHeroCard
import com.saviocsta.meubolso.ui.components.StatusPill
import com.saviocsta.meubolso.ui.components.bounceClick
import com.saviocsta.meubolso.ui.components.mbTextFieldColors

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun SalaryScreen(
    dashboard: ComputedDashboardState,
    hideValues: Boolean,
    onSavePayEvent: (label: String, eventType: String, dateIso: String, amountCents: Long) -> Unit,
) {
    val snap = dashboard.snapshot
    val cycle = dashboard.cycleSummary
    val today = dashboard.todayIso
    var selectedMonth by remember { mutableStateOf(today.take(7)) }
    var showAddEventModal by remember { mutableStateOf(false) }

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
        // Resumo do ciclo atual de pagamento (100% consistente com Início)
        if (cycle != null) {
            item {
                MbHeroCard(cornerRadius = 24.dp, contentPadding = 18.dp) {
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
                    Spacer(Modifier.height(12.dp))
                    HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                    Spacer(Modifier.height(12.dp))
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Disponível/dia", fontSize = 11.sp, color = MbColors.FgMuted)
                            Spacer(Modifier.height(3.dp))
                            AnimatedBrlText(
                                cents = cycle.availablePerDayCents,
                                hideValues = hideValues,
                                fontSize = 19.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (cycle.availablePerDayCents < 0L) MbColors.Danger else MbColors.Success,
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Sobra no ciclo", fontSize = 11.sp, color = MbColors.FgMuted)
                            Spacer(Modifier.height(3.dp))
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

        // Navegador de mês animado + botão de adicionar evento (13º, Férias, Extra)
        item {
            MbCard(cornerRadius = 20.dp, contentPadding = 16.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = { selectedMonth = MoneyAndDates.addYearMonths(selectedMonth, -1) }) {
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
                    IconButton(onClick = { selectedMonth = MoneyAndDates.addYearMonths(selectedMonth, 1) }) {
                        Icon(Icons.Rounded.ChevronRight, contentDescription = "Próximo mês", tint = MbColors.Fg)
                    }
                }

                Spacer(Modifier.height(10.dp))
                Button(
                    onClick = { showAddEventModal = true },
                    modifier = Modifier.fillMaxWidth().height(44.dp).bounceClick(0.97f),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MbColors.ActiveSurface,
                        contentColor = MbColors.AccentBright,
                    ),
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Adicionar 13º, férias ou renda extra", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        // Eventos do mês
        item {
            Text(
                "Pagamentos de ${MoneyAndDates.formatMonthShort(selectedMonth)}",
                fontSize = 14.sp,
                fontWeight = FontWeight.Medium,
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
                        val typeLabel = when (ev.eventType) {
                            "thirteenth_first", "thirteenth_second", "thirteenth" -> "13º salário"
                            "vacation" -> "Férias"
                            "extra" -> "Extra"
                            else -> "Salário"
                        }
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
                                Icon(
                                    Icons.Rounded.Payments,
                                    contentDescription = null,
                                    tint = MbColors.Success,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    ev.label,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = MbColors.Fg,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        MoneyAndDates.formatIsoBr(ev.adjustedDate),
                                        fontSize = 12.sp,
                                        color = MbColors.FgMuted,
                                    )
                                    StatusPill(
                                        text = typeLabel,
                                        color = MbColors.Success,
                                        backgroundColor = MbColors.Success.copy(alpha = 0.14f),
                                    )
                                }
                            }
                            Spacer(Modifier.width(8.dp))
                            Text(
                                MoneyAndDates.formatBrl(ev.amountCents, hideValues = hideValues, prefix = "+"),
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Medium,
                                color = MbColors.Success,
                            )
                        }
                    }
                }
            }
        }

        // Regras de pagamento ativas (CLT / Quinzenal / Mensal)
        if (snap.paySchedules.isNotEmpty()) {
            item {
                Text(
                    "Regras de salário cadastradas (${snap.paySchedules.count { it.isActive }})",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                    color = MbColors.FgMuted,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
            }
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
                        val ruleLabel = if (s.ruleType == "nth_business_day") {
                            "${s.dayValue}º dia útil"
                        } else {
                            "Dia ${s.dayValue}"
                        }
                        val extraDay = if (s.frequency == "biweekly") " e dia ${s.secondDayValue ?: 20}" else ""

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(36.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MbColors.ActiveSurface),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Schedule, contentDescription = null, tint = MbColors.Accent, modifier = Modifier.size(18.dp))
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(s.name, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                                Text(
                                    "$freqLabel · $ruleLabel$extraDay",
                                    fontSize = 12.sp,
                                    color = MbColors.FgMuted,
                                )
                            }
                            Text(
                                MoneyAndDates.formatBrl(s.defaultAmountCents, hideValues = hideValues),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Medium,
                                color = MbColors.Fg,
                            )
                        }
                    }
                }
            }
        }
    }

    if (showAddEventModal) {
        var label by remember { mutableStateOf("") }
        var amountText by remember { mutableStateOf("") }
        var dateText by remember { mutableStateOf("$selectedMonth-15") }
        var eventType by remember { mutableStateOf("extra") }

        val eventTypes = listOf(
            "extra" to "Renda extra",
            "thirteenth_first" to "13º (1ª parc.)",
            "thirteenth_second" to "13º (2ª parc.)",
            "vacation" to "Férias",
            "salary" to "Salário",
        )

        ModalBottomSheet(
            onDismissRequest = { showAddEventModal = false },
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
                    Text("Novo evento de renda", fontSize = 17.sp, fontWeight = FontWeight.Medium, color = MbColors.Fg)
                    IconButton(onClick = { showAddEventModal = false }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Fechar", tint = MbColors.FgMuted)
                    }
                }

                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    eventTypes.forEach { (id, title) ->
                        FilterChip(
                            selected = eventType == id,
                            onClick = {
                                eventType = id
                                if (label.isBlank()) label = title
                            },
                            label = { Text(title, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MbColors.ActiveSurface,
                                selectedLabelColor = MbColors.Accent,
                                containerColor = MbColors.Surface,
                                labelColor = MbColors.FgMuted,
                            ),
                        )
                    }
                }

                OutlinedTextField(
                    value = label,
                    onValueChange = { label = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Descrição") },
                    placeholder = { Text("Ex.: 13º salário, Bônus, Freela") },
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    colors = mbTextFieldColors(),
                )

                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Valor líquido (R$)") },
                    placeholder = { Text("0,00") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    colors = mbTextFieldColors(),
                )

                OutlinedTextField(
                    value = dateText,
                    onValueChange = { dateText = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Data de recebimento (AAAA-MM-DD)") },
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    colors = mbTextFieldColors(),
                )

                Button(
                    onClick = {
                        val cents = MoneyAndDates.parseBrlToCents(amountText)
                        val validDate = if (Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(dateText.trim())) {
                            dateText.trim()
                        } else {
                            today
                        }
                        if (label.isNotBlank() && cents > 0L) {
                            onSavePayEvent(label.trim(), eventType, validDate, cents)
                            showAddEventModal = false
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MbColors.Accent,
                        contentColor = MbColors.AccentFg,
                    ),
                ) {
                    Text("Salvar evento", fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}
