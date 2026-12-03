package com.saviocsta.meubolso.core.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object MbColors {
    val Background = Color(0xFF0B1120)
    val Surface = Color(0xFF131B2E)
    val SurfaceMuted = Color(0xFF1A243C)
    val ActiveSurface = Color(0xFF182A3B)
    val SegmentActive = Color(0xFF1E3A4C)
    val Border = Color(0x26FFFFFF)
    val BorderStrong = Color(0x40FFFFFF)
    val Fg = Color(0xFFE8ECF4)
    val FgMuted = Color(0xFF8A93A6)
    val Accent = Color(0xFF3FB6A0)
    val AccentFg = Color(0xFF071318)
    val Success = Color(0xFF4ADE9A)
    val Danger = Color(0xFFF87171)
    val Warning = Color(0xFFF0A93A)
    val Purple = Color(0xFF8B5CF6)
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
        fontSize = 32.sp,
        lineHeight = 36.sp,
        fontWeight = FontWeight.Medium,
        fontFeatureSettings = "tnum",
        color = MbColors.Fg,
    ),
    headlineMedium = TextStyle(
        fontSize = 24.sp,
        lineHeight = 30.sp,
        fontWeight = FontWeight.Medium,
        fontFeatureSettings = "tnum",
        color = MbColors.Fg,
    ),
    titleMedium = TextStyle(
        fontSize = 16.sp,
        lineHeight = 22.sp,
        fontWeight = FontWeight.Medium,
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
