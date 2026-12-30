package com.fixring.ffsensipro.ui.components

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.fixring.ffsensipro.ui.theme.BloodRed
import com.fixring.ffsensipro.ui.theme.DeepBlack
import com.fixring.ffsensipro.ui.theme.GlassBorder
import com.fixring.ffsensipro.ui.theme.GlassFillBottom
import com.fixring.ffsensipro.ui.theme.GlassFillTop
import com.fixring.ffsensipro.ui.theme.NeonRed
import com.fixring.ffsensipro.ui.theme.VoidBlack

/**
 * Ambient red atmosphere behind every screen: two soft radial glows on a black gradient.
 */
@Composable
fun AtmosphereBackground(
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    0f to VoidBlack,
                    0.45f to DeepBlack,
                    1f to VoidBlack,
                ),
            )
            .drawBehind {
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(Color(0x2EFF2E43), Color(0x00FF2E43)),
                        center = Offset(size.width * 0.85f, size.height * 0.06f),
                        radius = size.width * 0.85f,
                    ),
                    radius = size.width * 0.85f,
                    center = Offset(size.width * 0.85f, size.height * 0.06f),
                )
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(Color(0x1F8A0B17), Color(0x008A0B17)),
                        center = Offset(size.width * 0.05f, size.height * 0.78f),
                        radius = size.width * 0.9f,
                    ),
                    radius = size.width * 0.9f,
                    center = Offset(size.width * 0.05f, size.height * 0.78f),
                )
            },
        content = content,
    )
}

/**
 * Glassmorphism card: translucent vertical fill, hairline gradient border and an optional
 * neon bleed under the top edge.
 */
@Composable
fun GlassCard(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 22.dp,
    glow: Boolean = false,
    borderBrush: Brush? = null,
    contentPadding: PaddingValues = PaddingValues(18.dp),
    content: @Composable BoxScope.() -> Unit,
) {
    val shape = RoundedCornerShape(cornerRadius)
    val transition = rememberInfiniteTransition(label = "glass-glow")
    val glowAlpha by transition.animateFloat(
        initialValue = 0.45f,
        targetValue = 0.9f,
        animationSpec = infiniteRepeatable(
            animation = tween(2600),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "glass-glow-alpha",
    )

    Box(
        modifier = modifier
            .clip(shape)
            .background(
                Brush.verticalGradient(listOf(GlassFillTop, GlassFillBottom)),
            )
            .border(
                width = 1.dp,
                brush = borderBrush ?: Brush.linearGradient(
                    listOf(
                        NeonRed.copy(alpha = if (glow) glowAlpha else 0.20f),
                        GlassBorder.copy(alpha = 0.35f),
                        Color.Transparent,
                    ),
                ),
                shape = shape,
            )
            .then(
                if (glow) {
                    Modifier.drawBehind {
                        drawRect(
                            brush = Brush.verticalGradient(
                                listOf(
                                    BloodRed.copy(alpha = 0.16f * glowAlpha),
                                    Color.Transparent,
                                ),
                                startY = 0f,
                                endY = size.height * 0.55f,
                            ),
                        )
                    }
                } else {
                    Modifier
                },
            )
            .padding(contentPadding),
        content = content,
    )
}

/** Thin neon rule used to separate blocks. */
@Composable
fun NeonDivider(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp)
            .background(
                Brush.horizontalGradient(
                    listOf(
                        Color.Transparent,
                        NeonRed.copy(alpha = 0.35f),
                        Color.Transparent,
                    ),
                ),
            )
            .then(Modifier),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .padding(vertical = 0.dp)
                .background(Color.Transparent),
        )
    }
}

/** Small decorative bracket used in headers. */
@Composable
fun CornerBrackets(modifier: Modifier = Modifier, size: Dp = 14.dp) {
    Box(
        modifier = modifier.drawBehind {
            val stroke = 2f
            val color = NeonRed.copy(alpha = 0.7f)
            val s = size.toPx()
            // top-left
            drawRect(color, topLeft = Offset.Zero, size = Size(s, stroke))
            drawRect(color, topLeft = Offset.Zero, size = Size(stroke, s))
            // bottom-right
            drawRect(
                color,
                topLeft = Offset(this.size.width - s, this.size.height - stroke),
                size = Size(s, stroke),
            )
            drawRect(
                color,
                topLeft = Offset(this.size.width - stroke, this.size.height - s),
                size = Size(stroke, s),
            )
        },
    )
}
