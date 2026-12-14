package com.shadecode.student

import androidx.compose.ui.graphics.Color

internal val ShadeBackground = Color(0xFF0D111A)
internal val ShadeSurface = Color(0xFF121824)
internal val ShadeSurfaceVariant = Color(0xFF171F2D)
internal val ShadePrimary = Color(0xFF83A4FF)
internal val ShadeAccent = Color(0xFFA69AFF)
internal val ShadeForeground = Color(0xFFEDF1F8)
internal val ShadeMuted = Color(0xFFA0ABC0)
internal val ShadeOutline = Color(0xFF283346)
internal val ShadeDanger = Color(0xFFFB7185)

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
