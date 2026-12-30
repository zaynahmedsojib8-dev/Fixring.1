package com.fixring.ffsensipro.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

private val FFColorScheme = darkColorScheme(
    primary = NeonRed,
    onPrimary = Color.White,
    primaryContainer = BloodRed,
    onPrimaryContainer = TextPrimary,
    secondary = NeonRedBright,
    onSecondary = VoidBlack,
    secondaryContainer = Steel,
    onSecondaryContainer = TextPrimary,
    tertiary = NeonRedDim,
    onTertiary = TextPrimary,
    background = VoidBlack,
    onBackground = TextPrimary,
    surface = InkBlack,
    onSurface = TextPrimary,
    surfaceVariant = Charcoal,
    onSurfaceVariant = TextSecondary,
    surfaceContainer = Charcoal,
    surfaceContainerHigh = Steel,
    outline = Color(0x33FFFFFF),
    outlineVariant = Color(0x1FFFFFFF),
    error = DangerRed,
    onError = Color.White,
    errorContainer = Color(0xFF3A0A10),
    onErrorContainer = Color(0xFFFFC9CF),
    inverseSurface = TextPrimary,
    inverseOnSurface = VoidBlack,
    scrim = Color(0xCC000000),
)

private val FFShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(18.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(30.dp),
)

@Composable
fun FFSensiTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = FFColorScheme,
        typography = FFTypography,
        shapes = FFShapes,
        content = content,
    )
}
