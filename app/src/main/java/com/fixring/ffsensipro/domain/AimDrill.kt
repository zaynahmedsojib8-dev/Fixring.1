package com.fixring.ffsensipro.domain

import kotlin.math.sqrt
import kotlin.random.Random

/** A drill target in normalised drill-area coordinates (0…1 on both axes). */
data class AimTarget(val x: Float, val y: Float)

/**
 * Outcome of one tap-precision drill.
 *
 * Be honest about what this measures: finger accuracy and reaction time on a touch surface.
 * It does not simulate the game's camera, so it can never prove how a sensitivity value
 * behaves inside Free Fire — it only shows whether *your* tapping is getting tighter.
 */
data class AimDrillResult(
    val timestamp: Long,
    val hits: Int,
    val total: Int,
    val avgReactionMs: Int,
    val bestReactionMs: Int,
    val worstReactionMs: Int,
    /** 0 = dead centre, 1 = exactly on the target edge, > 1 = miss. Averaged. */
    val avgErrorRatio: Float,
    /** Standard deviation of reaction times — lower means more repeatable. */
    val consistencyMs: Int,
) {
    val accuracyPercent: Int get() = if (total <= 0) 0 else (hits * 100) / total

    fun encode(): String = listOf(
        timestamp,
        hits,
        total,
        avgReactionMs,
        bestReactionMs,
        worstReactionMs,
        (avgErrorRatio * 1000f).toInt(),
        consistencyMs,
    ).joinToString(SEPARATOR)

    companion object {
        private const val SEPARATOR = ","

        fun decode(line: String): AimDrillResult? {
            val parts = line.split(SEPARATOR)
            if (parts.size != 8) return null
            val numbers = parts.mapNotNull { it.trim().toLongOrNull() }
            if (numbers.size != 8) return null
            return AimDrillResult(
                timestamp = numbers[0],
                hits = numbers[1].toInt(),
                total = numbers[2].toInt(),
                avgReactionMs = numbers[3].toInt(),
                bestReactionMs = numbers[4].toInt(),
                worstReactionMs = numbers[5].toInt(),
                avgErrorRatio = numbers[6] / 1000f,
                consistencyMs = numbers[7].toInt(),
            )
        }
    }
}

object AimDrillRules {
    const val TOTAL_TARGETS = 24

    /** Target radius relative to the shorter side of the drill area. */
    const val TARGET_RADIUS = 0.10f

    /** Targets never spawn closer than this to the edge of the drill area. */
    const val EDGE_MARGIN = 0.14f

    fun generateTargets(random: Random, count: Int = TOTAL_TARGETS): List<AimTarget> =
        List(count) {
            AimTarget(
                x = EDGE_MARGIN + random.nextFloat() * (1f - EDGE_MARGIN * 2f),
                y = EDGE_MARGIN + random.nextFloat() * (1f - EDGE_MARGIN * 2f),
            )
        }

    /**
     * Distance from the tap to the target centre, expressed in target radii.
     * [aspect] is drillWidth / drillHeight so a non-square area stays proportional.
     */
    fun errorRatio(target: AimTarget, tapX: Float, tapY: Float, aspect: Float = 1f): Float {
        val dx = (tapX - target.x) * aspect
        val dy = tapY - target.y
        val distance = sqrt(dx * dx + dy * dy)
        return distance / TARGET_RADIUS
    }
}

/**
 * Mutable, framework-free drill state machine so it can be unit tested without Compose.
 */
class AimDrillSession(
    private val targets: List<AimTarget>,
    private val aspect: Float = 1f,
) {
    private val reactions = mutableListOf<Int>()
    private var errorSum = 0f
    private var hitCount = 0

    var index: Int = 0
        private set

    val total: Int get() = targets.size
    val hits: Int get() = hitCount
    val isFinished: Boolean get() = index >= targets.size
    val current: AimTarget? get() = targets.getOrNull(index)

    /** Returns true when the tap landed inside the target. */
    fun registerTap(x: Float, y: Float, reactionMs: Int): Boolean {
        val target = current ?: return false
        val ratio = AimDrillRules.errorRatio(target, x, y, aspect)
        errorSum += ratio.coerceAtMost(3f)
        reactions += reactionMs.coerceAtLeast(0)
        index += 1
        val hit = ratio <= 1f
        if (hit) hitCount += 1
        return hit
    }

    fun result(timestamp: Long = System.currentTimeMillis()): AimDrillResult {
        if (reactions.isEmpty()) {
            return AimDrillResult(timestamp, 0, total, 0, 0, 0, 0f, 0)
        }
        val avg = reactions.average().toInt()
        val mean = reactions.average()
        val variance = reactions.sumOf { value -> (value - mean) * (value - mean) } / reactions.size
        return AimDrillResult(
            timestamp = timestamp,
            hits = hitCount,
            total = total,
            avgReactionMs = avg,
            bestReactionMs = reactions.minOrNull() ?: 0,
            worstReactionMs = reactions.maxOrNull() ?: 0,
            avgErrorRatio = errorSum / reactions.size,
            consistencyMs = sqrt(variance).toInt(),
        )
    }
}
