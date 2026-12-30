package com.fixring.ffsensipro.ui.screens.trainer

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.fixring.ffsensipro.domain.AimDrillResult
import com.fixring.ffsensipro.domain.AimDrillRules
import com.fixring.ffsensipro.domain.AimTarget
import com.fixring.ffsensipro.ui.ScreenFrame
import com.fixring.ffsensipro.ui.components.EmptyState
import com.fixring.ffsensipro.ui.components.GhostButton
import com.fixring.ffsensipro.ui.components.GlassCard
import com.fixring.ffsensipro.ui.components.HintBanner
import com.fixring.ffsensipro.ui.components.InfoRow
import com.fixring.ffsensipro.ui.components.MetaChip
import com.fixring.ffsensipro.ui.components.NeonButton
import com.fixring.ffsensipro.ui.components.NeonMeter
import com.fixring.ffsensipro.ui.components.SectionHeader
import com.fixring.ffsensipro.ui.formatTime
import com.fixring.ffsensipro.ui.theme.Charcoal
import com.fixring.ffsensipro.ui.theme.NeonRed
import com.fixring.ffsensipro.ui.theme.SuccessGreen
import com.fixring.ffsensipro.ui.theme.TextMuted
import com.fixring.ffsensipro.ui.theme.TextPrimary
import com.fixring.ffsensipro.ui.theme.TextSecondary
import com.fixring.ffsensipro.ui.theme.WarnAmber

/**
 * Tap-precision and reaction drill.
 *
 * Deliberately *not* an aim assist: it draws its own targets, measures how close your finger
 * lands and how fast you react, and stores the trend locally. It cannot change what happens
 * inside Free Fire, and the copy on screen says so.
 */
@Composable
fun AimTrainerScreen(
    viewModel: AimTrainerViewModel,
    onBack: () -> Unit,
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()

    ScreenFrame(
        title = "Aim drill",
        subtitle = "Finger precision & reaction · not an aim assist",
        trailing = {
            GhostButton(
                text = "Back",
                icon = Icons.Rounded.ArrowBack,
                onClick = onBack,
                tint = TextSecondary,
            )
        },
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                HintBanner(
                    text = "This drill measures your own tap accuracy and reaction time. It does not " +
                        "simulate Free Fire's camera, so it never 'sets' your sensitivity — it shows " +
                        "whether your finger work is getting more repeatable.",
                    color = TextMuted,
                    icon = Icons.Rounded.Info,
                )
            }

            when (state.phase) {
                DrillPhase.IDLE -> {
                    item { DrillIntroCard(onStart = viewModel::start) }
                }
                DrillPhase.RUNNING -> {
                    item {
                        DrillHud(
                            index = state.index,
                            total = state.total,
                            hits = state.hits,
                            lastReactionMs = state.lastReactionMs,
                        )
                    }
                    item {
                        DrillArea(
                            target = state.current,
                            lastHit = state.lastHit,
                            onTap = viewModel::onTap,
                        )
                    }
                    item {
                        GhostButton(
                            text = "Stop drill",
                            onClick = viewModel::reset,
                            modifier = Modifier.fillMaxWidth(),
                            tint = WarnAmber,
                        )
                    }
                }
                DrillPhase.SUMMARY -> {
                    state.result?.let { result ->
                        item { DrillSummaryCard(result = result) }
                    }
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            NeonButton(
                                text = "Run again",
                                icon = Icons.Rounded.Refresh,
                                onClick = viewModel::start,
                                modifier = Modifier.weight(1f),
                            )
                            GhostButton(
                                text = "Done",
                                onClick = viewModel::reset,
                                modifier = Modifier.weight(1f),
                                tint = TextSecondary,
                            )
                        }
                    }
                }
            }

            item {
                SectionHeader(
                    title = "Trend",
                    subtitle = "Last ${state.history.size} session(s) stored on this device",
                    trailing = if (state.history.isNotEmpty()) {
                        {
                            GhostButton(
                                text = "Clear",
                                onClick = viewModel::clearHistory,
                                tint = TextMuted,
                            )
                        }
                    } else {
                        null
                    },
                )
            }
            if (state.history.isEmpty()) {
                item {
                    EmptyState(
                        title = "No sessions yet",
                        message = "Finish one drill and your accuracy and reaction trend will be kept here.",
                        icon = Icons.Rounded.Speed,
                    )
                }
            } else {
                state.history.take(8).forEach { entry ->
                    item { HistoryRow(entry) }
                }
            }
        }
    }
}

@Composable
private fun DrillIntroCard(onStart: () -> Unit) {
    GlassCard(glow = true) {
        Column {
            Text(
                text = "TAP PRECISION DRILL",
                style = MaterialTheme.typography.labelMedium,
                color = NeonRed,
                letterSpacing = 1.4.sp,
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = "${AimDrillRules.TOTAL_TARGETS} targets · tap each one as fast and as close to " +
                    "the centre as you can",
                style = MaterialTheme.typography.titleMedium,
                color = TextPrimary,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(Modifier.height(8.dp))
            listOf(
                "Sit the way you sit when you play, and use the same finger you aim with.",
                "Reaction time is measured from the moment a target appears.",
                "Accuracy is measured against the target radius, so a small drift still counts as a hit.",
                "Run it three times tonight and compare — the trend is the useful part.",
            ).forEach { line ->
                Row(modifier = Modifier.padding(vertical = 3.dp), verticalAlignment = Alignment.Top) {
                    Box(
                        Modifier
                            .padding(top = 6.dp)
                            .size(4.dp)
                            .clip(RoundedCornerShape(50))
                            .background(NeonRed),
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = line,
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                        lineHeight = 16.sp,
                    )
                }
            }
            Spacer(Modifier.height(14.dp))
            NeonButton(
                text = "Start drill",
                icon = Icons.Rounded.PlayArrow,
                onClick = onStart,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun DrillHud(index: Int, total: Int, hits: Int, lastReactionMs: Int) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        HudChip("TARGET", "$index / $total", Modifier.weight(1f))
        HudChip("HITS", hits.toString(), Modifier.weight(1f))
        HudChip("LAST", if (lastReactionMs > 0) "$lastReactionMs ms" else "—", Modifier.weight(1f))
    }
}

@Composable
private fun HudChip(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(Color.White.copy(alpha = 0.05f))
            .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = TextMuted, letterSpacing = 1.sp)
        Text(
            value,
            style = MaterialTheme.typography.titleMedium,
            color = TextPrimary,
            fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
private fun DrillArea(
    target: AimTarget?,
    lastHit: Boolean?,
    onTap: (Float, Float) -> Unit,
) {
    val accent = when (lastHit) {
        true -> SuccessGreen
        false -> NeonRed
        null -> NeonRed.copy(alpha = 0.5f)
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .aspectRatio(1f)
            .clip(RoundedCornerShape(22.dp))
            .background(Charcoal)
            .border(1.5.dp, accent.copy(alpha = 0.55f), RoundedCornerShape(22.dp)),
    ) {
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(target) {
                    detectTapGestures { offset ->
                        val width = size.width.toFloat()
                        val height = size.height.toFloat()
                        if (width > 0f && height > 0f) {
                            onTap(offset.x / width, offset.y / height)
                        }
                    }
                },
        ) {
            // Subtle reference grid
            val step = size.minDimension / 6f
            var line = step
            while (line < size.width) {
                drawLine(
                    color = Color.White.copy(alpha = 0.035f),
                    start = Offset(line, 0f),
                    end = Offset(line, size.height),
                    strokeWidth = 1f,
                )
                line += step
            }
            line = step
            while (line < size.height) {
                drawLine(
                    color = Color.White.copy(alpha = 0.035f),
                    start = Offset(0f, line),
                    end = Offset(size.width, line),
                    strokeWidth = 1f,
                )
                line += step
            }

            val active = target ?: return@Canvas
            val center = Offset(active.x * size.width, active.y * size.height)
            val radius = AimDrillRules.TARGET_RADIUS * size.minDimension

            drawCircle(
                color = NeonRed.copy(alpha = 0.16f),
                radius = radius,
                center = center,
            )
            drawCircle(
                color = NeonRed,
                radius = radius,
                center = center,
                style = Stroke(width = size.minDimension * 0.012f),
            )
            drawCircle(
                color = NeonRed.copy(alpha = 0.85f),
                radius = radius * 0.45f,
                center = center,
                style = Stroke(width = size.minDimension * 0.008f),
            )
            drawCircle(color = NeonRed, radius = radius * 0.10f, center = center)

            val tick = radius * 0.22f
            drawLine(
                color = NeonRed,
                start = Offset(center.x - radius * 1.25f, center.y),
                end = Offset(center.x - radius * 1.25f + tick, center.y),
                strokeWidth = 2f,
            )
            drawLine(
                color = NeonRed,
                start = Offset(center.x + radius * 1.25f - tick, center.y),
                end = Offset(center.x + radius * 1.25f, center.y),
                strokeWidth = 2f,
            )
        }
    }
}

@Composable
private fun DrillSummaryCard(result: AimDrillResult) {
    GlassCard(glow = true) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "SESSION RESULT",
                    style = MaterialTheme.typography.labelMedium,
                    color = NeonRed,
                    letterSpacing = 1.4.sp,
                    modifier = Modifier.weight(1f),
                )
                MetaChip(
                    text = if (result.accuracyPercent >= 80) "Solid" else "Keep drilling",
                    color = if (result.accuracyPercent >= 80) SuccessGreen else WarnAmber,
                )
            }
            Spacer(Modifier.height(10.dp))
            Text(
                text = "${result.accuracyPercent}%",
                style = MaterialTheme.typography.displayMedium,
                color = TextPrimary,
                fontWeight = FontWeight.Black,
            )
            Text(
                text = "${result.hits} of ${result.total} targets hit inside the ring",
                style = MaterialTheme.typography.bodySmall,
                color = TextMuted,
            )
            Spacer(Modifier.height(10.dp))
            NeonMeter(fraction = result.accuracyPercent / 100f)
            Spacer(Modifier.height(12.dp))

            InfoRow("Avg reaction", "${result.avgReactionMs} ms")
            InfoRow("Best / worst", "${result.bestReactionMs} / ${result.worstReactionMs} ms")
            InfoRow("Repeatability", "±${result.consistencyMs} ms")
            InfoRow(
                "Avg distance from centre",
                "${"%.2f".format(result.avgErrorRatio)}× target radius",
            )

            Spacer(Modifier.height(10.dp))
            HintBanner(
                text = "Lower reaction and lower spread is the goal. If you want to change your " +
                    "sensitivity, change one slider at a time and re-run this drill — but remember " +
                    "this measures your finger, not the game.",
                color = TextMuted,
                icon = Icons.Rounded.Info,
            )
        }
    }
}

@Composable
private fun HistoryRow(entry: AimDrillResult) {
    GlassCard(contentPadding = PaddingValues(14.dp)) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    Icons.Rounded.Speed,
                    contentDescription = null,
                    tint = NeonRed,
                    modifier = Modifier.size(15.dp),
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    text = "${entry.accuracyPercent}% accuracy",
                    style = MaterialTheme.typography.titleSmall,
                    color = TextPrimary,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = formatTime(entry.timestamp),
                    style = MaterialTheme.typography.labelSmall,
                    color = TextMuted,
                )
            }
            Spacer(Modifier.height(4.dp))
            Text(
                text = "${entry.avgReactionMs} ms avg · ±${entry.consistencyMs} ms · " +
                    "${entry.hits}/${entry.total} hits",
                style = MaterialTheme.typography.bodySmall,
                color = TextMuted,
            )
        }
    }
}
