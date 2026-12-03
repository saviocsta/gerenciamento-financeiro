package com.saviocsta.meubolso.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.TrendingUp
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.ui.ComputedDashboardState
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.StatusPill

@Composable
fun ForecastScreen(
    dashboard: ComputedDashboardState,
    hideValues: Boolean,
) {
    var horizonMonths by remember { mutableIntStateOf(6) }
    var expandedMonth by remember { mutableStateOf<String?>(null) }

    val rows = remember(horizonMonths, dashboard.forecast6m, dashboard.forecast12m) {
        if (horizonMonths == 6) dashboard.forecast6m else dashboard.forecast12m
    }
    val firstNegative = remember(rows) { rows.firstOrNull { it.closingBalanceCents < 0L } }
    val endBalance = rows.lastOrNull()?.closingBalanceCents ?: 0L

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MbColors.Background),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        // Seletor de horizonte (6 meses | 12 meses)
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(50))
                    .background(MbColors.Surface)
                    .padding(4.dp),
            ) {
                listOf(6 to "6 meses", 12 to "12 meses").forEach { (m, label) ->
                    val active = horizonMonths == m
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(50))
                            .background(if (active) MbColors.Accent else Color.Transparent)
                            .clickable { horizonMonths = m }
                            .padding(vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = label,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            color = if (active) MbColors.AccentFg else MbColors.FgMuted,
                        )
                    }
                }
            }
        }

        // Alerta se algum mês fechar no vermelho
        if (firstNegative != null) {
            item {
                MbCard(
                    containerColor = MbColors.Danger.copy(alpha = 0.12f),
                    borderColor = MbColors.Danger.copy(alpha = 0.45f),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            Icons.Rounded.WarningAmber,
                            contentDescription = null,
                            tint = MbColors.Danger,
                            modifier = Modifier.size(20.dp),
                        )
                        Spacer(Modifier.width(10.dp))
                        Column {
                            Text(
                                "Atenção em ${MoneyAndDates.formatMonthShort(firstNegative.month)}",
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Medium,
                                color = MbColors.Danger,
                            )
                            Text(
                                "Fechamento previsto de ${MoneyAndDates.formatBrl(firstNegative.closingBalanceCents, hideValues = hideValues)}.",
                                fontSize = 12.sp,
                                color = MbColors.Fg,
                            )
                        }
                    }
                }
            }
        }

        // Gráfico nativo em Jetpack Compose Canvas (60/120fps)
        item {
            MbCard(cornerRadius = 22.dp, contentPadding = 18.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text("Saldo projetado em $horizonMonths meses", fontSize = 12.sp, color = MbColors.FgMuted)
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = MoneyAndDates.formatBrl(endBalance, hideValues = hideValues),
                            fontSize = 26.sp,
                            fontWeight = FontWeight.Medium,
                            color = if (endBalance < 0L) MbColors.Danger else MbColors.Success,
                        )
                    }
                    Icon(
                        Icons.Rounded.TrendingUp,
                        contentDescription = null,
                        tint = if (endBalance < 0L) MbColors.Danger else MbColors.Accent,
                        modifier = Modifier.size(24.dp),
                    )
                }

                Spacer(Modifier.height(16.dp))

                if (rows.size >= 2 && !hideValues) {
                    ForecastLineChart(
                        rows = rows,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(150.dp),
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            MoneyAndDates.formatMonthShort(rows.first().month),
                            fontSize = 11.sp,
                            color = MbColors.FgMuted,
                        )
                        if (rows.size >= 3) {
                            Text(
                                MoneyAndDates.formatMonthShort(rows[rows.size / 2].month),
                                fontSize = 11.sp,
                                color = MbColors.FgMuted,
                            )
                        }
                        Text(
                            MoneyAndDates.formatMonthShort(rows.last().month),
                            fontSize = 11.sp,
                            color = MbColors.FgMuted,
                        )
                    }
                } else if (hideValues) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(90.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(MbColors.ActiveSurface),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("Gráfico oculto no modo privacidade", fontSize = 12.sp, color = MbColors.FgMuted)
                    }
                }
            }
        }

        // Lista mês a mês expansível
        items(rows, key = { it.month }) { row ->
            val expanded = expandedMonth == row.month
            val positive = row.closingBalanceCents >= 0L
            MbCard(
                cornerRadius = 18.dp,
                contentPadding = 14.dp,
                modifier = Modifier.clickable {
                    expandedMonth = if (expanded) null else row.month
                },
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            MoneyAndDates.formatMonthLabel(row.month).replaceFirstChar { it.uppercase() },
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Medium,
                            color = MbColors.Fg,
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            "Entradas ${MoneyAndDates.formatBrl(row.incomeCents, hideValues = hideValues, prefix = "+")} · Saídas ${MoneyAndDates.formatBrl(row.expenseCents, hideValues = hideValues, prefix = "-")}",
                            fontSize = 11.sp,
                            color = MbColors.FgMuted,
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            MoneyAndDates.formatBrl(row.closingBalanceCents, hideValues = hideValues),
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Medium,
                            color = if (positive) MbColors.Success else MbColors.Danger,
                        )
                        StatusPill(
                            text = if (positive) "Positivo" else "Negativo",
                            color = if (positive) MbColors.Success else MbColors.Danger,
                            backgroundColor = (if (positive) MbColors.Success else MbColors.Danger).copy(alpha = 0.14f),
                        )
                    }
                    Spacer(Modifier.width(6.dp))
                    Icon(
                        imageVector = if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                        contentDescription = null,
                        tint = MbColors.FgMuted,
                    )
                }

                if (expanded) {
                    Spacer(Modifier.height(10.dp))
                    HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                    Spacer(Modifier.height(10.dp))
                    ForecastDetailRow("Abertura", row.openingBalanceCents, hideValues, MbColors.Fg)
                    ForecastDetailRow("Entradas (salário + extras)", row.incomeCents, hideValues, MbColors.Success, "+")
                    ForecastDetailRow("Saídas (contas + faturas)", row.expenseCents, hideValues, MbColors.Danger, "-")
                    if (row.savingsCents > 0L) {
                        ForecastDetailRow("Guardado / Reserva", row.savingsCents, hideValues, MbColors.Accent, "-")
                    }
                    Spacer(Modifier.height(6.dp))
                    HorizontalDivider(color = MbColors.Border, thickness = 0.5.dp)
                    Spacer(Modifier.height(6.dp))
                    ForecastDetailRow(
                        "Fechamento do mês",
                        row.closingBalanceCents,
                        hideValues,
                        if (positive) MbColors.Success else MbColors.Danger,
                    )
                }
            }
        }
    }
}

@Composable
private fun ForecastDetailRow(
    label: String,
    cents: Long,
    hideValues: Boolean,
    valueColor: Color,
    prefix: String = "",
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 3.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, fontSize = 12.sp, color = MbColors.FgMuted)
        Text(
            MoneyAndDates.formatBrl(cents, hideValues = hideValues, prefix = prefix),
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            color = valueColor,
        )
    }
}

@Composable
private fun ForecastLineChart(
    rows: List<AccountAndCycleEngine.ForecastMonthRow>,
    modifier: Modifier = Modifier,
) {
    val accent = MbColors.Accent
    val danger = MbColors.Danger
    val gridColor = MbColors.Border

    Canvas(modifier = modifier) {
        if (rows.size < 2) return@Canvas
        val values = rows.map { it.closingBalanceCents.toFloat() }
        val minVal = minOf(values.min(), 0f)
        val maxVal = maxOf(values.max(), 100f)
        val range = (maxVal - minVal).coerceAtLeast(1f)

        val padTop = 12.dp.toPx()
        val padBottom = 12.dp.toPx()
        val usableH = (size.height - padTop - padBottom).coerceAtLeast(1f)
        val stepX = size.width / (rows.size - 1).coerceAtLeast(1)

        fun yFor(v: Float): Float {
            val norm = (v - minVal) / range
            return padTop + usableH * (1f - norm)
        }

        // Linha do zero
        val zeroY = yFor(0f)
        drawLine(
            color = gridColor,
            start = Offset(0f, zeroY),
            end = Offset(size.width, zeroY),
            strokeWidth = 1.dp.toPx(),
        )

        val points = values.mapIndexed { idx, v ->
            Offset(idx * stepX, yFor(v))
        }

        val linePath = Path().apply {
            moveTo(points.first().x, points.first().y)
            for (i in 1 until points.size) {
                lineTo(points[i].x, points[i].y)
            }
        }

        val fillPath = Path().apply {
            addPath(linePath)
            lineTo(points.last().x, size.height)
            lineTo(points.first().x, size.height)
            close()
        }

        val strokeColor = if (values.last() < 0f) danger else accent

        drawPath(
            path = fillPath,
            brush = Brush.verticalGradient(
                colors = listOf(
                    strokeColor.copy(alpha = 0.28f),
                    strokeColor.copy(alpha = 0.0f),
                ),
            ),
        )

        drawPath(
            path = linePath,
            color = strokeColor,
            style = Stroke(
                width = 2.5.dp.toPx(),
                cap = StrokeCap.Round,
                join = StrokeJoin.Round,
            ),
        )

        points.forEachIndexed { idx, pt ->
            val dotColor = if (values[idx] < 0f) danger else accent
            drawCircle(
                color = dotColor,
                radius = 4.dp.toPx(),
                center = pt,
            )
        }
    }
}
