package com.saviocsta.meubolso.ui.screens

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.TrendingUp
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.domain.finance.AccountAndCycleEngine
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import com.saviocsta.meubolso.ui.ComputedDashboardState
import com.saviocsta.meubolso.ui.components.AnimatedBrlText
import com.saviocsta.meubolso.ui.components.MbCard
import com.saviocsta.meubolso.ui.components.MbHeroCard
import com.saviocsta.meubolso.ui.components.MbSegmentedControl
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
        // Seletor de horizonte animado (6 meses | 12 meses)
        item {
            MbSegmentedControl(
                options = listOf(6 to "6 meses", 12 to "12 meses"),
                selected = horizonMonths,
                onSelect = { horizonMonths = it },
                activeContainerColor = MbColors.Accent,
                activeTextColor = MbColors.AccentFg,
            )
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
                                fontWeight = FontWeight.SemiBold,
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

        // Gráfico nativo em Jetpack Compose Canvas com desenho progressivo animado
        item {
            MbHeroCard(cornerRadius = 24.dp, contentPadding = 18.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text("Saldo projetado em $horizonMonths meses", fontSize = 12.sp, color = MbColors.FgMuted)
                        Spacer(Modifier.height(2.dp))
                        AnimatedBrlText(
                            cents = endBalance,
                            hideValues = hideValues,
                            fontSize = 28.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (endBalance < 0L) MbColors.Danger else MbColors.Success,
                        )
                    }
                    Icon(
                        Icons.Rounded.TrendingUp,
                        contentDescription = null,
                        tint = if (endBalance < 0L) MbColors.Danger else MbColors.AccentBright,
                        modifier = Modifier.size(26.dp),
                    )
                }

                Spacer(Modifier.height(16.dp))

                if (rows.size >= 2 && !hideValues) {
                    ForecastLineChart(
                        rows = rows,
                        animKey = horizonMonths,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(160.dp),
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
                            .height(92.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(MbColors.Background.copy(alpha = 0.6f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("Gráfico oculto no modo privacidade", fontSize = 12.sp, color = MbColors.FgMuted)
                    }
                }
            }
        }

        // Lista mês a mês expansível com animateContentSize suave
        items(rows, key = { it.month }) { row ->
            val expanded = expandedMonth == row.month
            val positive = row.closingBalanceCents >= 0L
            val chevronAngle by animateFloatAsState(
                targetValue = if (expanded) 180f else 0f,
                animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
                label = "chevronRot",
            )

            MbCard(
                cornerRadius = 18.dp,
                contentPadding = 14.dp,
                onClick = { expandedMonth = if (expanded) null else row.month },
                modifier = Modifier
                    .animateItem()
                    .animateContentSize(
                        animationSpec = spring(
                            dampingRatio = Spring.DampingRatioNoBouncy,
                            stiffness = Spring.StiffnessMediumLow,
                        ),
                    ),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            MoneyAndDates.formatMonthLabel(row.month).replaceFirstChar { it.uppercase() },
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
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
                            fontWeight = FontWeight.SemiBold,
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
                        imageVector = Icons.Rounded.ExpandMore,
                        contentDescription = null,
                        tint = MbColors.FgMuted,
                        modifier = Modifier.rotate(chevronAngle),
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
                        ForecastDetailRow("Guardado / Reserva", row.savingsCents, hideValues, MbColors.AccentBright, "-")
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
            fontWeight = FontWeight.SemiBold,
            color = valueColor,
        )
    }
}

@Composable
private fun ForecastLineChart(
    rows: List<AccountAndCycleEngine.ForecastMonthRow>,
    animKey: Int,
    modifier: Modifier = Modifier,
) {
    val accent = MbColors.AccentBright
    val danger = MbColors.Danger
    val gridColor = MbColors.BorderStrong

    val reveal = remember { Animatable(0f) }
    LaunchedEffect(animKey, rows.size) {
        reveal.snapTo(0f)
        reveal.animateTo(
            targetValue = 1f,
            animationSpec = tween(durationMillis = 620, easing = FastOutSlowInEasing),
        )
    }

    Canvas(modifier = modifier) {
        if (rows.size < 2) return@Canvas
        val values = rows.map { it.closingBalanceCents.toFloat() }
        val minVal = minOf(values.min(), 0f)
        val maxVal = maxOf(values.max(), 100f)
        val range = (maxVal - minVal).coerceAtLeast(1f)

        val padTop = 14.dp.toPx()
        val padBottom = 14.dp.toPx()
        val usableH = (size.height - padTop - padBottom).coerceAtLeast(1f)
        val stepX = size.width / (rows.size - 1).coerceAtLeast(1)

        fun yFor(v: Float): Float {
            val norm = (v - minVal) / range
            return padTop + usableH * (1f - norm)
        }

        // Linha tracejada do zero
        val zeroY = yFor(0f)
        drawLine(
            color = gridColor,
            start = Offset(0f, zeroY),
            end = Offset(size.width, zeroY),
            strokeWidth = 1.dp.toPx(),
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f), 0f),
        )

        val points = values.mapIndexed { idx, v ->
            Offset(idx * stepX, yFor(v))
        }

        // Curva suave usando Bezier cúbica entre pontos
        val linePath = Path().apply {
            moveTo(points.first().x, points.first().y)
            for (i in 1 until points.size) {
                val prev = points[i - 1]
                val cur = points[i]
                val midX = (prev.x + cur.x) / 2f
                cubicTo(midX, prev.y, midX, cur.y, cur.x, cur.y)
            }
        }

        val fillPath = Path().apply {
            addPath(linePath)
            lineTo(points.last().x, size.height)
            lineTo(points.first().x, size.height)
            close()
        }

        val strokeColor = if (values.last() < 0f) danger else accent

        clipRect(right = size.width * reveal.value) {
            drawPath(
                path = fillPath,
                brush = Brush.verticalGradient(
                    colors = listOf(
                        strokeColor.copy(alpha = 0.30f),
                        strokeColor.copy(alpha = 0.0f),
                    ),
                ),
            )

            drawPath(
                path = linePath,
                color = strokeColor,
                style = Stroke(
                    width = 2.8.dp.toPx(),
                    cap = StrokeCap.Round,
                    join = StrokeJoin.Round,
                ),
            )

            points.forEachIndexed { idx, pt ->
                val dotColor = if (values[idx] < 0f) danger else accent
                drawCircle(color = MbColors.Background, radius = 5.5.dp.toPx(), center = pt)
                drawCircle(color = dotColor, radius = 3.8.dp.toPx(), center = pt)
            }
        }
    }
}
