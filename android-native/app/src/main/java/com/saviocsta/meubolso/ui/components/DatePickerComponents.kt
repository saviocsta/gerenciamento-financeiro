package com.saviocsta.meubolso.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CalendarToday
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import java.time.LocalDate
import java.time.YearMonth

/**
 * Campo compacto de data em `dd/mm/aaaa`:
 * - Permite digitar `dd/mm/aaaa` (com erro curto inline para datas inválidas)
 * - Ícone de calendário ao lado abre um calendário compacto estilizado com atalhos Hoje/Ontem
 */
@Composable
fun MbDateField(
    valueBr: String,
    onValueBrChange: (String) -> Unit,
    todayIso: String,
    label: String = "Data",
    errorText: String? = null,
    modifier: Modifier = Modifier,
) {
    var showCalendar by remember { mutableStateOf(false) }
    val keyboardController = LocalSoftwareKeyboardController.current
    val focusManager = LocalFocusManager.current

    OutlinedTextField(
        value = valueBr,
        onValueChange = { onValueBrChange(MoneyAndDates.formatBrDateInput(it)) },
        modifier = modifier,
        label = { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
        placeholder = { Text("dd/mm/aaaa") },
        isError = errorText != null,
        supportingText = errorText?.let { err ->
            { Text(err, fontSize = 11.sp, color = MbColors.Danger) }
        },
        trailingIcon = {
            IconButton(
                onClick = {
                    keyboardController?.hide()
                    focusManager.clearFocus()
                    showCalendar = true
                },
            ) {
                Icon(
                    imageVector = Icons.Rounded.CalendarToday,
                    contentDescription = "Abrir calendário",
                    tint = MbColors.AccentBright,
                    modifier = Modifier.size(18.dp),
                )
            }
        },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        singleLine = true,
        shape = RoundedCornerShape(16.dp),
        colors = mbTextFieldColors(),
    )

    if (showCalendar) {
        val selectedIso = MoneyAndDates.parseBrDateToIso(valueBr)
        val initialYm = (selectedIso ?: todayIso).take(7)
        var visibleMonth by remember(showCalendar) { mutableStateOf(initialYm) }
        val todayBr = remember(todayIso) { MoneyAndDates.formatIsoBr(todayIso) }
        val yesterdayIso = remember(todayIso) { MoneyAndDates.addDaysIso(todayIso, -1L) }
        val yesterdayBr = remember(yesterdayIso) { MoneyAndDates.formatIsoBr(yesterdayIso) }

        Dialog(onDismissRequest = { showCalendar = false }) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .widthIn(max = 330.dp),
                shape = RoundedCornerShape(24.dp),
                color = MbColors.Surface,
                border = BorderStroke(0.8.dp, MbColors.BorderStrong),
                shadowElevation = 16.dp,
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    // Atalhos sempre visíveis no topo: Hoje e Ontem
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        CalendarShortcutPill(
                            text = "Hoje",
                            selected = valueBr == todayBr,
                            modifier = Modifier.weight(1f),
                            onClick = {
                                onValueBrChange(todayBr)
                                showCalendar = false
                            },
                        )
                        CalendarShortcutPill(
                            text = "Ontem",
                            selected = valueBr == yesterdayBr,
                            modifier = Modifier.weight(1f),
                            onClick = {
                                onValueBrChange(yesterdayBr)
                                showCalendar = false
                            },
                        )
                    }

                    // Navegação de mês com setas
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        IconButton(
                            onClick = { visibleMonth = MoneyAndDates.addYearMonths(visibleMonth, -1) },
                            modifier = Modifier.size(34.dp),
                        ) {
                            Icon(Icons.Rounded.ChevronLeft, contentDescription = "Mês anterior", tint = MbColors.Fg)
                        }
                        Text(
                            text = MoneyAndDates.formatMonthLabel(visibleMonth).replaceFirstChar { it.uppercase() },
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MbColors.Fg,
                        )
                        IconButton(
                            onClick = { visibleMonth = MoneyAndDates.addYearMonths(visibleMonth, 1) },
                            modifier = Modifier.size(34.dp),
                        ) {
                            Icon(Icons.Rounded.ChevronRight, contentDescription = "Próximo mês", tint = MbColors.Fg)
                        }
                    }

                    // Cabeçalho dias da semana
                    val weekdays = listOf("D", "S", "T", "Q", "Q", "S", "S")
                    Row(modifier = Modifier.fillMaxWidth()) {
                        weekdays.forEach { d ->
                            Text(
                                text = d,
                                modifier = Modifier.weight(1f),
                                textAlign = TextAlign.Center,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = MbColors.FgMuted,
                            )
                        }
                    }

                    // Grade de dias do mês
                    val parts = visibleMonth.split("-")
                    val y = parts.getOrNull(0)?.toIntOrNull() ?: 2026
                    val m = parts.getOrNull(1)?.toIntOrNull() ?: 1
                    val ym = YearMonth.of(y, m)
                    val totalDays = ym.lengthOfMonth()
                    val leadingEmpty = LocalDate.of(y, m, 1).dayOfWeek.value % 7 // 0 = Dom
                    val cells = buildList<Int?> {
                        repeat(leadingEmpty) { add(null) }
                        for (day in 1..totalDays) add(day)
                        while (size % 7 != 0) add(null)
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        cells.chunked(7).forEach { week ->
                            Row(modifier = Modifier.fillMaxWidth()) {
                                week.forEach { day ->
                                    if (day == null) {
                                        Spacer(modifier = Modifier.weight(1f).height(36.dp))
                                    } else {
                                        val iso = "%04d-%02d-%02d".format(y, m, day)
                                        val isSelected = selectedIso == iso
                                        val isToday = todayIso == iso
                                        Box(
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(36.dp)
                                                .padding(2.dp)
                                                .clip(CircleShape)
                                                .background(if (isSelected) MbColors.Accent else Color.Transparent)
                                                .then(
                                                    if (!isSelected && isToday) {
                                                        Modifier.border(1.2.dp, MbColors.Accent, CircleShape)
                                                    } else {
                                                        Modifier
                                                    },
                                                )
                                                .clickable {
                                                    onValueBrChange(MoneyAndDates.formatIsoBr(iso))
                                                    showCalendar = false
                                                },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                text = day.toString(),
                                                fontSize = 13.sp,
                                                fontWeight = if (isSelected || isToday) FontWeight.Bold else FontWeight.Medium,
                                                color = when {
                                                    isSelected -> MbColors.AccentFg
                                                    isToday -> MbColors.AccentBright
                                                    else -> MbColors.Fg
                                                },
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
}

/**
 * Seletor compacto de dia do mês (1 a 31, sem mês nem ano) para fechamento/vencimento de fatura
 * e dia de cobrança de assinatura.
 */
@Composable
fun MbDayOfMonthField(
    dayText: String,
    onDayTextChange: (String) -> Unit,
    label: String,
    errorText: String? = null,
    modifier: Modifier = Modifier,
) {
    var showDayGrid by remember { mutableStateOf(false) }
    val keyboardController = LocalSoftwareKeyboardController.current
    val focusManager = LocalFocusManager.current

    OutlinedTextField(
        value = dayText,
        onValueChange = { onDayTextChange(it.filter { c -> c.isDigit() }.take(2)) },
        modifier = modifier,
        label = { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
        placeholder = { Text("1 a 31") },
        isError = errorText != null,
        supportingText = errorText?.let { err ->
            { Text(err, fontSize = 11.sp, color = MbColors.Danger) }
        },
        trailingIcon = {
            IconButton(
                onClick = {
                    keyboardController?.hide()
                    focusManager.clearFocus()
                    showDayGrid = true
                },
            ) {
                Icon(
                    imageVector = Icons.Rounded.CalendarToday,
                    contentDescription = "Escolher dia do mês",
                    tint = MbColors.AccentBright,
                    modifier = Modifier.size(18.dp),
                )
            }
        },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        singleLine = true,
        shape = RoundedCornerShape(16.dp),
        colors = mbTextFieldColors(),
    )

    if (showDayGrid) {
        val selectedDay = dayText.toIntOrNull()
        Dialog(onDismissRequest = { showDayGrid = false }) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .widthIn(max = 310.dp),
                shape = RoundedCornerShape(24.dp),
                color = MbColors.Surface,
                border = BorderStroke(0.8.dp, MbColors.BorderStrong),
                shadowElevation = 16.dp,
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = label,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MbColors.Fg,
                    )
                    val cells = (1..31).map { it as Int? } + listOf(null, null, null, null)
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        cells.chunked(7).forEach { row ->
                            Row(modifier = Modifier.fillMaxWidth()) {
                                row.forEach { day ->
                                    if (day == null) {
                                        Spacer(modifier = Modifier.weight(1f).height(36.dp))
                                    } else {
                                        val isSelected = selectedDay == day
                                        Box(
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(36.dp)
                                                .padding(2.dp)
                                                .clip(CircleShape)
                                                .background(if (isSelected) MbColors.Accent else Color.Transparent)
                                                .clickable {
                                                    onDayTextChange(day.toString())
                                                    showDayGrid = false
                                                },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                text = day.toString(),
                                                fontSize = 13.sp,
                                                fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                                                color = if (isSelected) MbColors.AccentFg else MbColors.Fg,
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
}

@Composable
private fun CalendarShortcutPill(
    text: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Surface(
        onClick = onClick,
        modifier = modifier.height(34.dp),
        shape = RoundedCornerShape(50),
        color = if (selected) MbColors.ActiveSurface else MbColors.Background,
        border = BorderStroke(0.75.dp, if (selected) MbColors.Accent else MbColors.Border),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Text(
                text = text,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (selected) MbColors.AccentBright else MbColors.Fg,
            )
        }
    }
}
