package com.saviocsta.meubolso.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.saviocsta.meubolso.core.theme.MbColors
import com.saviocsta.meubolso.domain.finance.MoneyAndDates
import kotlinx.coroutines.delay
import kotlin.math.roundToLong

/**
 * Feedback tátil elástico (0.97f em mola) ao pressionar qualquer elemento interativo.
 */
fun Modifier.bounceClick(
    pressedScale: Float = 0.97f,
): Modifier = composed {
    var pressed by remember { mutableStateOf(false) }
    val scale by animateFloatAsState(
        targetValue = if (pressed) pressedScale else 1f,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioMediumBouncy,
            stiffness = Spring.StiffnessMediumLow,
        ),
        label = "bounceScale",
    )
    this
        .graphicsLayer {
            scaleX = scale
            scaleY = scale
        }
        .pointerInput(Unit) {
            awaitPointerEventScope {
                while (true) {
                    awaitFirstDown(requireUnconsumed = false)
                    pressed = true
                    waitForUpOrCancellation()
                    pressed = false
                }
            }
        }
}

/**
 * Entrada suave em cascata (fade + leve elevação em Y) apenas na primeira exibição.
 */
@Composable
fun StaggeredAppear(
    index: Int = 0,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val alpha = remember { Animatable(0f) }
    val offsetY = remember { Animatable(18f) }

    LaunchedEffect(Unit) {
        val waitMs = (index.coerceIn(0, 6) * 35L)
        if (waitMs > 0L) delay(waitMs)
        alpha.animateTo(1f, animationSpec = tween(240, easing = FastOutSlowInEasing))
    }
    LaunchedEffect(Unit) {
        val waitMs = (index.coerceIn(0, 6) * 35L)
        if (waitMs > 0L) delay(waitMs)
        offsetY.animateTo(
            0f,
            animationSpec = spring(
                dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = Spring.StiffnessMediumLow,
            ),
        )
    }

    Box(
        modifier = modifier.graphicsLayer {
            this.alpha = alpha.value
            this.translationY = offsetY.value
        },
    ) {
        content()
    }
}

/**
 * Valor monetário em BRL com contagem fluida de 380ms quando muda,
 * respeitando imediatamente o modo privacidade sem revelar números.
 */
@Composable
fun AnimatedBrlText(
    cents: Long,
    hideValues: Boolean,
    modifier: Modifier = Modifier,
    prefix: String = "",
    fontSize: TextUnit = 16.sp,
    lineHeight: TextUnit = TextUnit.Unspecified,
    fontWeight: FontWeight = FontWeight.Medium,
    color: Color = MbColors.Fg,
    maxLines: Int = 1,
) {
    val animCents = remember { Animatable(cents.toFloat()) }
    LaunchedEffect(cents, hideValues) {
        if (hideValues) {
            animCents.snapTo(cents.toFloat())
        } else {
            animCents.animateTo(
                targetValue = cents.toFloat(),
                animationSpec = tween(durationMillis = 380, easing = FastOutSlowInEasing),
            )
        }
    }

    val display = if (hideValues) {
        "R$ •••••"
    } else {
        MoneyAndDates.formatBrl(animCents.value.roundToLong(), hideValues = false, prefix = prefix)
    }

    Text(
        text = display,
        modifier = modifier,
        fontSize = fontSize,
        lineHeight = lineHeight,
        fontWeight = fontWeight,
        color = color,
        maxLines = maxLines,
        overflow = TextOverflow.Ellipsis,
        style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"),
    )
}

/**
 * Barra de progresso horizontal com preenchimento animado em mola e ponta arredondada.
 */
@Composable
fun AnimatedProgressBar(
    progress: Float,
    color: Color,
    trackColor: Color = MbColors.SurfaceMuted,
    height: Dp = 7.dp,
    modifier: Modifier = Modifier,
) {
    val target = progress.coerceIn(0f, 1f)
    val animated by animateFloatAsState(
        targetValue = target,
        animationSpec = tween(durationMillis = 520, easing = FastOutSlowInEasing),
        label = "barProgress",
    )

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(RoundedCornerShape(50))
            .background(trackColor),
    ) {
        if (animated > 0.005f) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(animated)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(50))
                    .background(
                        Brush.horizontalGradient(
                            colors = listOf(color.copy(alpha = 0.82f), color),
                        ),
                    ),
            )
        }
    }
}

/**
 * Controle segmentado com pílula deslizante em mola (60/120fps) e haptic feedback.
 */
@Composable
fun <T> MbSegmentedControl(
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
    activeContainerColor: Color = MbColors.SegmentActive,
    activeTextColor: Color = MbColors.Fg,
) {
    val haptic = LocalHapticFeedback.current
    val selectedIndex = options.indexOfFirst { it.first == selected }.coerceAtLeast(0)

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(50),
        color = MbColors.Surface,
        border = BorderStroke(0.5.dp, MbColors.Border),
    ) {
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxWidth()
                .height(44.dp)
                .padding(4.dp),
        ) {
            val itemWidth = maxWidth / options.size.coerceAtLeast(1)
            val indicatorOffset by animateDpAsState(
                targetValue = itemWidth * selectedIndex,
                animationSpec = spring(
                    dampingRatio = Spring.DampingRatioNoBouncy,
                    stiffness = Spring.StiffnessMedium,
                ),
                label = "segmentSlide",
            )

            // Pílula deslizante
            Box(
                modifier = Modifier
                    .offset(x = indicatorOffset)
                    .width(itemWidth)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(50))
                    .background(activeContainerColor),
            )

            Row(modifier = Modifier.fillMaxWidth().fillMaxHeight()) {
                options.forEach { (id, label) ->
                    val isSelected = id == selected
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(50))
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) {
                                if (!isSelected) {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    onSelect(id)
                                }
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = label,
                            fontSize = 13.sp,
                            fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                            color = if (isSelected) activeTextColor else MbColors.FgMuted,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Rótulo de mês com transição deslizante direcional (esquerda/direita) ao navegar entre meses.
 */
@Composable
fun AnimatedMonthLabel(
    yearMonth: String,
    text: String,
    modifier: Modifier = Modifier,
    fontSize: TextUnit = 15.sp,
) {
    AnimatedContent(
        targetState = yearMonth to text,
        transitionSpec = {
            val forward = targetState.first >= initialState.first
            if (forward) {
                (slideInHorizontally(tween(220)) { it / 3 } + fadeIn(tween(180))) togetherWith
                    (slideOutHorizontally(tween(180)) { -it / 3 } + fadeOut(tween(150)))
            } else {
                (slideInHorizontally(tween(220)) { -it / 3 } + fadeIn(tween(180))) togetherWith
                    (slideOutHorizontally(tween(180)) { it / 3 } + fadeOut(tween(150)))
            }
        },
        modifier = modifier,
        label = "monthSlide",
    ) { (_, label) ->
        Text(
            text = label,
            fontSize = fontSize,
            fontWeight = FontWeight.SemiBold,
            color = MbColors.Fg,
            maxLines = 1,
        )
    }
}

/**
 * Card hero com gradiente de profundidade e brilho sutil no topo.
 */
@Composable
fun MbHeroCard(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 26.dp,
    borderColor: Color = MbColors.AccentBorder,
    brush: Brush = MbColors.HeroGradient,
    contentPadding: Dp = 20.dp,
    content: @Composable ColumnScope.() -> Unit,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(cornerRadius),
        color = Color.Transparent,
        border = BorderStroke(0.75.dp, borderColor),
        shadowElevation = 6.dp,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(brush)
                .padding(contentPadding),
            content = content,
        )
    }
}
