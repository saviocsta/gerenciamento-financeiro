package com.saviocsta.meubolso.core.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object MbColors {
    var isLightTheme by mutableStateOf(false)

    val Background: Color get() = if (isLightTheme) Color(0xFFF4F7FB) else Color(0xFF080D1A)
    val BackgroundElevated: Color get() = if (isLightTheme) Color(0xFFEAF0F7) else Color(0xFF0D1426)
    val Surface: Color get() = if (isLightTheme) Color(0xFFFFFFFF) else Color(0xFF121B2F)
    val SurfaceLight: Color get() = if (isLightTheme) Color(0xFFF8FAFC) else Color(0xFF17233B)
    val SurfaceMuted: Color get() = if (isLightTheme) Color(0xFFE2E8F0) else Color(0xFF1A2540)
    val ActiveSurface: Color get() = if (isLightTheme) Color(0xFFE0F5F0) else Color(0xFF142B37)
    val SegmentActive: Color get() = if (isLightTheme) Color(0xFFCCFBF1) else Color(0xFF1B3A4B)
    val Border: Color get() = if (isLightTheme) Color(0x1A0F172A) else Color(0x1FFFFFFF)
    val BorderStrong: Color get() = if (isLightTheme) Color(0x2E0F172A) else Color(0x38FFFFFF)
    val AccentBorder: Color get() = if (isLightTheme) Color(0x550D9488) else Color(0x553FB6A0)
    val Fg: Color get() = if (isLightTheme) Color(0xFF0F172A) else Color(0xFFEEF2FA)
    val FgMuted: Color get() = if (isLightTheme) Color(0xFF64748B) else Color(0xFF8C97AD)
    val Accent: Color get() = if (isLightTheme) Color(0xFF0D9488) else Color(0xFF3FB6A0)
    val AccentBright: Color get() = if (isLightTheme) Color(0xFF0F766E) else Color(0xFF56D4BE)
    val AccentFg: Color get() = if (isLightTheme) Color(0xFFFFFFFF) else Color(0xFF041A18)
    val Success: Color get() = if (isLightTheme) Color(0xFF16A34A) else Color(0xFF4ADE9A)
    val Danger: Color get() = if (isLightTheme) Color(0xFFDC2626) else Color(0xFFF87171)
    val Warning: Color get() = if (isLightTheme) Color(0xFFD97706) else Color(0xFFF2B149)
    val Purple: Color get() = if (isLightTheme) Color(0xFF7C3AED) else Color(0xFF8B5CF6)

    val HeroGradient: Brush
        get() = if (isLightTheme) {
            Brush.linearGradient(
                colors = listOf(
                    Color(0xFFD6F7EE),
                    Color(0xFFFFFFFF),
                    Color(0xFFF0FDFA),
                ),
            )
        } else {
            Brush.linearGradient(
                colors = listOf(
                    Color(0xFF12343D),
                    Color(0xFF111C31),
                    Color(0xFF0E1629),
                ),
            )
        }

    val AccentGlowGradient: Brush
        get() = Brush.horizontalGradient(
            colors = listOf(
                Accent,
                AccentBright,
            ),
        )
}

private val MeuBolsoDarkScheme = darkColorScheme(
    primary = Color(0xFF3FB6A0),
    onPrimary = Color(0xFF041A18),
    secondary = Color(0xFF8B5CF6),
    onSecondary = Color.White,
    background = Color(0xFF080D1A),
    onBackground = Color(0xFFEEF2FA),
    surface = Color(0xFF121B2F),
    onSurface = Color(0xFFEEF2FA),
    surfaceVariant = Color(0xFF1A2540),
    onSurfaceVariant = Color(0xFF8C97AD),
    outline = Color(0x1FFFFFFF),
    error = Color(0xFFF87171),
    onError = Color.White,
)

private val MeuBolsoLightScheme = lightColorScheme(
    primary = Color(0xFF0D9488),
    onPrimary = Color.White,
    secondary = Color(0xFF7C3AED),
    onSecondary = Color.White,
    background = Color(0xFFF4F7FB),
    onBackground = Color(0xFF0F172A),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF0F172A),
    surfaceVariant = Color(0xFFE2E8F0),
    onSurfaceVariant = Color(0xFF64748B),
    outline = Color(0x1A0F172A),
    error = Color(0xFFDC2626),
    onError = Color.White,
)

@Composable
private fun buildTypography(): Typography = Typography(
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
fun MeuBolsoTheme(
    isLightTheme: Boolean = false,
    content: @Composable () -> Unit,
) {
    MbColors.isLightTheme = isLightTheme
    MaterialTheme(
        colorScheme = if (isLightTheme) MeuBolsoLightScheme else MeuBolsoDarkScheme,
        typography = buildTypography(),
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
