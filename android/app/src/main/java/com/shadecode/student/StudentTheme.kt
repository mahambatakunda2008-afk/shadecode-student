package com.shadecode.student

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography

internal val ShadeBackground = Color(0xFF0D111A)
internal val ShadeSurface = Color(0xFF121824)
internal val ShadeSurfaceVariant = Color(0xFF171F2D)
internal val ShadePrimary = Color(0xFF83A4FF)
internal val ShadeAccent = Color(0xFFA69AFF)
internal val ShadeForeground = Color(0xFFEDF1F8)
internal val ShadeMuted = Color(0xFFA0ABC0)
internal val ShadeOutline = Color(0xFF283346)
internal val ShadeDanger = Color(0xFFFB7185)
internal val ShadeSuccess = Color(0xFF34D399)

internal val ShadeColorScheme = androidx.compose.material3.darkColorScheme(
    primary = ShadePrimary,
    onPrimary = ShadeBackground,
    primaryContainer = Color(0xFF22305C),
    onPrimaryContainer = Color(0xFFDCE5FF),
    secondary = ShadeAccent,
    onSecondary = ShadeBackground,
    tertiary = Color(0xFFB7A5FF),
    onTertiary = ShadeBackground,
    background = ShadeBackground,
    onBackground = ShadeForeground,
    surface = ShadeSurface,
    onSurface = ShadeForeground,
    surfaceVariant = ShadeSurfaceVariant,
    onSurfaceVariant = ShadeMuted,
    outline = Color(0xFF55607A),
    outlineVariant = ShadeOutline,
    error = ShadeDanger,
    onError = ShadeBackground,
)

/** Shared native design language: restrained radii, crisp hierarchy and readable study text. */
internal val ShadeShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

internal val ShadeTypography = Typography(
    displayLarge = TextStyle(fontSize = 36.sp, lineHeight = 42.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-1.1).sp),
    displayMedium = TextStyle(fontSize = 32.sp, lineHeight = 38.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.8).sp),
    displaySmall = TextStyle(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.6).sp),
    headlineLarge = TextStyle(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.6).sp),
    headlineMedium = TextStyle(fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.35).sp),
    headlineSmall = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.2).sp),
    titleLarge = TextStyle(fontSize = 18.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.1).sp),
    titleMedium = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
    titleSmall = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 25.sp, fontWeight = FontWeight.Normal, letterSpacing = 0.05.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 21.sp, fontWeight = FontWeight.Normal, letterSpacing = 0.05.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 18.sp, fontWeight = FontWeight.Normal, letterSpacing = 0.08.sp),
    labelLarge = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.1.sp),
    labelMedium = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.15.sp),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.2.sp),
)
