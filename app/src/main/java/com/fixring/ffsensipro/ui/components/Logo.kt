package com.fixring.ffsensipro.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fixring.ffsensipro.ui.theme.NeonRed
import com.fixring.ffsensipro.ui.theme.TextMuted
import com.fixring.ffsensipro.ui.theme.TextPrimary

/**
 * Vector drawn logo: a reticle mark plus the FF SENSI PRO wordmark.
 * Pure Compose drawing so the brand scales to any density with zero image assets.
 */
@Composable
fun FFLogo(
    modifier: Modifier = Modifier,
    markSize: Int = 44,
    showTagline: Boolean = true,
) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Start,
    ) {
        ReticleMark(sizeDp = markSize)
        Spacer(Modifier.width(12.dp))
        Column {
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = "FF SENSI",
                    style = MaterialTheme.typography.headlineMedium.copy(letterSpacing = 1.sp),
                    color = TextPrimary,
                    fontWeight = FontWeight.Black,
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    text = "PRO",
                    style = MaterialTheme.typography.headlineMedium.copy(letterSpacing = 2.sp),
                    color = NeonRed,
                    fontWeight = FontWeight.Black,
                )
            }
            if (showTagline) {
                Text(
                    text = "SHIZUKU POWERED OPTIMIZER",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextMuted,
                    letterSpacing = 1.6.sp,
                )
            }
        }
    }
}

/** Standalone reticle mark. */
@Composable
fun ReticleMark(sizeDp: Int = 44, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier.size(sizeDp.dp)) {
        val center = Offset(size.width / 2f, size.height / 2f)
        val outer = size.minDimension / 2f - 2f
        val glow = NeonRed.copy(alpha = 0.18f)

        drawCircle(color = glow, radius = outer, center = center)
        drawCircle(
            color = NeonRed,
            radius = outer,
            center = center,
            style = Stroke(width = size.minDimension * 0.055f),
        )
        drawCircle(
            color = NeonRed.copy(alpha = 0.75f),
            radius = outer * 0.46f,
            center = center,
            style = Stroke(width = size.minDimension * 0.035f),
        )
        // Crosshair ticks
        val tick = outer * 0.26f
        val gap = outer * 0.72f
        val stroke = size.minDimension * 0.045f
        listOf(
            Offset(center.x, center.y - gap) to Offset(center.x, center.y - gap - tick),
            Offset(center.x, center.y + gap) to Offset(center.x, center.y + gap + tick),
            Offset(center.x - gap, center.y) to Offset(center.x - gap - tick, center.y),
            Offset(center.x + gap, center.y) to Offset(center.x + gap + tick, center.y),
        ).forEach { (start, end) ->
            drawLine(color = NeonRed, start = start, end = end, strokeWidth = stroke)
        }
        drawCircle(color = NeonRed, radius = outer * 0.14f, center = center)
    }
}
