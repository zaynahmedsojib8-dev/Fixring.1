package com.fixring.ffsensipro

import com.fixring.ffsensipro.domain.AimDrillResult
import com.fixring.ffsensipro.domain.AimDrillRules
import com.fixring.ffsensipro.domain.AimDrillSession
import com.fixring.ffsensipro.domain.AimTarget
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AimDrillTest {

    @Test
    fun `generated targets stay inside the playable area`() {
        val targets = AimDrillRules.generateTargets(Random(42), count = 64)
        assertEquals(64, targets.size)
        targets.forEach { target ->
            assertTrue(target.x in AimDrillRules.EDGE_MARGIN..(1f - AimDrillRules.EDGE_MARGIN))
            assertTrue(target.y in AimDrillRules.EDGE_MARGIN..(1f - AimDrillRules.EDGE_MARGIN))
        }
    }

    @Test
    fun `error ratio is measured in target radii`() {
        val target = AimTarget(0.5f, 0.5f)
        assertEquals(0f, AimDrillRules.errorRatio(target, 0.5f, 0.5f), 0.0001f)
        assertEquals(1f, AimDrillRules.errorRatio(target, 0.6f, 0.5f), 0.0001f)
        assertEquals(1.1f, AimDrillRules.errorRatio(target, 0.61f, 0.5f), 0.0001f)
    }

    @Test
    fun `session counts hits and computes reaction statistics`() {
        val session = AimDrillSession(
            listOf(AimTarget(0.5f, 0.5f), AimTarget(0.2f, 0.2f)),
            aspect = 1f,
        )

        assertTrue(session.registerTap(0.5f, 0.5f, 200))
        assertFalse(session.isFinished)
        assertFalse(session.registerTap(0.9f, 0.9f, 400))
        assertTrue(session.isFinished)

        val result = session.result()
        assertEquals(1, result.hits)
        assertEquals(2, result.total)
        assertEquals(300, result.avgReactionMs)
        assertEquals(200, result.bestReactionMs)
        assertEquals(400, result.worstReactionMs)
        assertEquals(100, result.consistencyMs)
        assertEquals(50, result.accuracyPercent)
        // Second tap is far outside the ring and is clamped before averaging.
        assertEquals(1.5f, result.avgErrorRatio, 0.0001f)
    }

    @Test
    fun `taps after the last target are ignored`() {
        val session = AimDrillSession(listOf(AimTarget(0.5f, 0.5f)))
        session.registerTap(0.5f, 0.5f, 100)
        assertTrue(session.isFinished)
        assertFalse(session.registerTap(0.5f, 0.5f, 100))
        assertEquals(1, session.result().total)
    }

    @Test
    fun `encoded results round trip through storage`() {
        val original = AimDrillResult(
            timestamp = 1_700_000_000_000L,
            hits = 18,
            total = 24,
            avgReactionMs = 412,
            bestReactionMs = 233,
            worstReactionMs = 890,
            avgErrorRatio = 0.734f,
            consistencyMs = 96,
        )

        val decoded = AimDrillResult.decode(original.encode())
        assertNotNull(decoded)
        requireNotNull(decoded)

        assertEquals(original.timestamp, decoded.timestamp)
        assertEquals(original.hits, decoded.hits)
        assertEquals(original.total, decoded.total)
        assertEquals(original.avgReactionMs, decoded.avgReactionMs)
        assertEquals(original.bestReactionMs, decoded.bestReactionMs)
        assertEquals(original.worstReactionMs, decoded.worstReactionMs)
        assertEquals(original.avgErrorRatio, decoded.avgErrorRatio, 0.01f)
        assertEquals(original.consistencyMs, decoded.consistencyMs)
        assertEquals(75, decoded.accuracyPercent)
    }

    @Test
    fun `malformed stored lines are rejected instead of crashing`() {
        assertEquals(null, AimDrillResult.decode(""))
        assertEquals(null, AimDrillResult.decode("1,2,3"))
        assertEquals(null, AimDrillResult.decode("a,b,c,d,e,f,g,h"))
    }
}
