package com.saviocsta.meubolso.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.core.theme.parseHexColor
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.domain.finance.CltAndExtrasEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.ui.ComputedDashboardState
import com.saviocsta.meubolso.ui.components.AnimatedBrlText
import com.saviocsta.meubolso.ui.components.AnimatedMonthLabel
import com.saviocsta.meubolso.ui.components.AnimatedProgressBar
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.MbHeroCard
import com.saviocsta.meubolso.ui.components.StatusPill

@Composable
fun ReportsScreen(
    dashboard: ComputedDashboardState,
    hideValues: Boolean,
    externalSelectedMonth: String? = null,
    onExternalSelectMonth: ((String) -> Unit)? = null,
) {
    val snap = dashboard.snapshot
    val today = dashboard.todayIso
    var localSelectedMonth by remember { mutableStateOf(today.take(7)) }
    val selectedMonth = externalSelectedMonth ?: localSelectedMonth
    val setMonth: (String) -> Unit = { next ->
        if (onExternalSelectMonth != null) onExternalSelectMonth(next) else localSelectedMonth = next
    }

    val autoIn = remember(selectedMonth, snap.paySchedules, snap.payEvents, snap.holidays, today) {
        AccountAndCycleEngine.buildEffectivePayEvents(
            schedules = snap.paySchedules,
            manualEvents = snap.payEvents,
            months = listOf(selectedMonth),
            holidays = snap.holidays,
        )
            .filter { it.adjustedDate.startsWith(selectedMonth) && !AccountAndCycleEngine.isUnconfirmedPastExpected(it, today) }
            .sumOf { it.amountCents }
    }

    val report = remember(selectedMonth, snap.categories, snap.transactions, autoIn) {
        CltAndExtrasEngine.computeCategoryReport(
            month = selectedMonth,
            categories = snap.categories,
            transactions = snap.transactions,
            autoPayIncomesCents = autoIn,
        )
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        // Seletor de mês animado
        item {
            Surface(
                modifier = Modifier.fillMaxWidth().height(46.dp),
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
                        text = MoneyAndDates.formatMonthLabel(selectedMonth).replaceFirstChar { it.uppercase() },
                        fontSize = 15.sp,
                    )
                    IconButton(onClick = { setMonth(MoneyAndDates.addYearMonths(selectedMonth, 1)) }) {
                        Icon(Icons.Rounded.ChevronRight, contentDescription = "Próximo mês", tint = MbColors.FgMuted)
                    }
                }
            }
        }

        // Card resumo com Taxa de economia + Entradas/Saídas
        item {
            MbHeroCard(cornerRadius = 24.dp, contentPadding = 18.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text("Despesas em ${MoneyAndDates.formatMonthShort(selectedMonth)}", fontSize = 12.sp, color = MbColors.FgMuted)
                        AnimatedBrlText(
                            cents = report.totalExpenseCents,
                            hideValues = hideValues,
                            fontSize = 28.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MbColors.Fg,
                        )
                    }
                    StatusPill(
                        text = "Economia: ${report.savingsRatePct}%",
                        color = if (report.savingsRatePct >= 0) MbColors.Success else MbColors.Danger,
                        backgroundColor = (if (report.savingsRatePct >= 0) MbColors.Success else MbColors.Danger).copy(alpha = 0.16f),
                    )
                }
                Spacer(Modifier.height(12.dp))
                HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                Spacer(Modifier.height(12.dp))
                Row(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Entradas", fontSize = 11.sp, color = MbColors.FgMuted)
                        AnimatedBrlText(report.totalIncomeCents, hideValues, prefix = "+", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Success)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Guardado", fontSize = 11.sp, color = MbColors.FgMuted)
                        AnimatedBrlText(report.totalSavingsCents, hideValues, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.AccentBright)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Saldo do mês", fontSize = 11.sp, color = MbColors.FgMuted)
                        val net = report.totalIncomeCents - report.totalExpenseCents - report.totalSavingsCents
                        AnimatedBrlText(net, hideValues, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = if (net < 0L) MbColors.Danger else MbColors.Success)
                    }
                }
            }
        }

        // Gráfico Donut (Rosca) animado em Compose Canvas
        if (report.slices.isNotEmpty() && !hideValues) {
            item {
                MbCard(cornerRadius = 22.dp, contentPadding = 18.dp) {
                    Text("Distribuição por categoria", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                    Spacer(Modifier.height(14.dp))
                    Box(
                        modifier = Modifier.fillMaxWidth().height(190.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        AnimatedDonutChart(
                            slices = report.slices,
                            animKey = selectedMonth,
                            modifier = Modifier.size(180.dp),
                        )
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text("${report.slices.size}", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = MbColors.Fg)
                            Text("categorias", fontSize = 11.sp, color = MbColors.FgMuted)
                        }
                    }
                }
            }
        }

        // Lista por categoria + comparativo com mês anterior + limite mensal
        if (report.slices.isEmpty()) {
            item {
                MbCard {
                    Text("Sem despesas registradas neste mês para gerar relatório.", fontSize = 14.sp, color = MbColors.FgMuted)
                }
            }
        } else {
            items(report.slices, key = { it.categoryId ?: "none" }) { slice ->
                val sliceColor = parseHexColor(slice.colorHex, MbColors.Accent)
                val diff = slice.amountCents - slice.prevMonthCents
                val pctStr = "${(slice.sharePct * 100).toInt()}%"
                val limit = slice.monthlyLimitCents?.takeIf { it > 0L }

                MbCard(cornerRadius = 18.dp, contentPadding = 14.dp, modifier = Modifier.animateItem()) {
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Box(modifier = Modifier.size(12.dp).clip(CircleShape).background(sliceColor))
                        Spacer(Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(slice.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MbColors.Fg)
                            val compText = when {
                                slice.prevMonthCents == 0L -> "$pctStr do mês · novo gasto"
                                diff > 0L -> "$pctStr do mês · +${MoneyAndDates.formatBrl(diff, hideValues)} vs mês ant."
                                diff < 0L -> "$pctStr do mês · -${MoneyAndDates.formatBrl(-diff, hideValues)} vs mês ant."
                                else -> "$pctStr do mês · igual ao mês ant."
                            }
                            Text(compText, fontSize = 11.sp, color = if (diff > 0L && slice.prevMonthCents > 0L) MbColors.Warning else MbColors.FgMuted)
                        }
                        Text(
                            MoneyAndDates.formatBrl(slice.amountCents, hideValues),
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MbColors.Fg,
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    AnimatedProgressBar(
                        progress = if (limit != null) (slice.amountCents.toFloat() / limit.toFloat()).coerceIn(0f, 1f) else slice.sharePct,
                        color = if (limit != null && slice.amountCents > limit) MbColors.Danger else sliceColor,
                        height = 6.dp,
                    )
                    if (limit != null) {
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Limite mensal: ${MoneyAndDates.formatBrl(limit, hideValues)}",
                            fontSize = 11.sp,
                            color = if (slice.amountCents > limit) MbColors.Danger else MbColors.FgMuted,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun AnimatedDonutChart(
    slices: List<CltAndExtrasEngine.CategorySlice>,
    animKey: String,
    modifier: Modifier = Modifier,
) {
    val sweepAnim = remember { Animatable(0f) }
    LaunchedEffect(animKey, slices.size) {
        sweepAnim.snapTo(0f)
        sweepAnim.animateTo(1f, animationSpec = tween(650, easing = FastOutSlowInEasing))
    }

    Canvas(modifier = modifier) {
        val strokeWidth = 24.dp.toPx()
        val inset = strokeWidth / 2f
        val arcSize = Size(size.width - strokeWidth, size.height - strokeWidth)
        var startAngle = -90f

        for (slice in slices) {
            val sweep = (slice.sharePct * 360f * sweepAnim.value).coerceAtLeast(0f)
            if (sweep > 0.5f) {
                drawArc(
                    color = parseHexColor(slice.colorHex, MbColors.Accent),
                    startAngle = startAngle,
                    sweepAngle = (sweep - 2f).coerceAtLeast(1f),
                    useCenter = false,
                    topLeft = Offset(inset, inset),
                    size = arcSize,
                    style = Stroke(width = strokeWidth, cap = StrokeCap.Butt),
                )
            }
            startAngle += sweep
        }
    }
}
