package com.saviocsta.meubolso.core.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object MbColors {
    val Background = Color(0xFF080D1A)
    val BackgroundElevated = Color(0xFF0D1426)
    val Surface = Color(0xFF121B2F)
    val SurfaceLight = Color(0xFF17233B)
    val SurfaceMuted = Color(0xFF1A2540)
    val ActiveSurface = Color(0xFF142B37)
    val SegmentActive = Color(0xFF1B3A4B)
    val Border = Color(0x1FFFFFFF)
    val BorderStrong = Color(0x38FFFFFF)
    val AccentBorder = Color(0x553FB6A0)
    val Fg = Color(0xFFEEF2FA)
    val FgMuted = Color(0xFF8C97AD)
    val Accent = Color(0xFF3FB6A0)
    val AccentBright = Color(0xFF56D4BE)
    val AccentFg = Color(0xFF041A18)
    val Success = Color(0xFF4ADE9A)
    val Danger = Color(0xFFF87171)
    val Warning = Color(0xFFF2B149)
    val Purple = Color(0xFF8B5CF6)

    val HeroGradient = Brush.linearGradient(
        colors = listOf(
            Color(0xFF16273F),
            Color(0xFF111C31),
            Color(0xFF0E1629),
        ),
    )

    val AccentGlowGradient = Brush.horizontalGradient(
        colors = listOf(
            Color(0xFF2EA48F),
            Color(0xFF4AD0B8),
        ),
    )
}

private val MeuBolsoDarkScheme = darkColorScheme(
    primary = MbColors.Accent,
    onPrimary = MbColors.AccentFg,
    secondary = MbColors.Purple,
    onSecondary = Color.White,
    background = MbColors.Background,
    onBackground = MbColors.Fg,
    surface = MbColors.Surface,
    onSurface = MbColors.Fg,
    surfaceVariant = MbColors.SurfaceMuted,
    onSurfaceVariant = MbColors.FgMuted,
    outline = MbColors.Border,
    error = MbColors.Danger,
    onError = Color.White,
)

private val MeuBolsoTypography = Typography(
    headlineLarge = TextStyle(
        fontSize = 34.sp,
        lineHeight = 38.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = (-0.6).sp,
        fontFeatureSettings = "tnum",
        color = MbColors.Fg,
    ),
    headlineMedium = TextStyle(
        fontSize = 24.sp,
        lineHeight = 30.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = (-0.3).sp,
        fontFeatureSettings = "tnum",
        color = MbColors.Fg,
    ),
    titleMedium = TextStyle(
        fontSize = 16.sp,
        lineHeight = 22.sp,
        fontWeight = FontWeight.SemiBold,
        color = MbColors.Fg,
    ),
    bodyMedium = TextStyle(
        fontSize = 14.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.Normal,
        color = MbColors.Fg,
    ),
    bodySmall = TextStyle(
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.Normal,
        color = MbColors.FgMuted,
    ),
    labelMedium = TextStyle(
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.Medium,
        color = MbColors.Fg,
    ),
)

@Composable
fun MeuBolsoTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = MeuBolsoDarkScheme,
        typography = MeuBolsoTypography,
        content = content,
    )
}

fun parseHexColor(hex: String?, fallback: Color = MbColors.Accent): Color {
    if (hex.isNullOrBlank()) return fallback
    return try {
        val clean = hex.trim().removePrefix("#")
        val colorInt = when (clean.length) {
            6 -> (0xFF000000 or clean.toLong(16)).toInt()
            8 -> clean.toLong(16).toInt()
            else -> return fallback
        }
        Color(colorInt)
    } catch (_: Exception) {
        fallback
    }
}
