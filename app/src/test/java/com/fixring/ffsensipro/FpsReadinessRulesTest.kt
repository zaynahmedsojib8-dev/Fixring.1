package com.fixring.ffsensipro

import com.fixring.ffsensipro.domain.CheckStatus
import com.fixring.ffsensipro.domain.FpsReadinessRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class FpsReadinessRulesTest {

    @Test
    fun `summary states the panel ceiling and never promises more fps`() {
        val summary = FpsReadinessRules.summaryFor(panelMaxHz = 90, currentHz = 60)
        assertTrue(summary.contains("90 Hz"))
        assertTrue(summary.contains("60 Hz"))
        assertTrue(summary.contains("no app can raise that cap", ignoreCase = true))

        val unknown = FpsReadinessRules.summaryFor(panelMaxHz = 0, currentHz = 0)
        assertTrue(unknown.contains("does not report", ignoreCase = true))
    }

    @Test
    fun `refresh check flags a system running below the panel maximum`() {
        assertEquals(
            CheckStatus.GOOD,
            FpsReadinessRules.refreshCheck(panelMaxHz = 120, currentHz = 120).status,
        )
        assertEquals(
            CheckStatus.GOOD,
            FpsReadinessRules.refreshCheck(panelMaxHz = 120, currentHz = 119).status,
        )
        val below = FpsReadinessRules.refreshCheck(panelMaxHz = 120, currentHz = 60)
        assertEquals(CheckStatus.WARN, below.status)
        assertEquals("display.peak_refresh_rate", below.relatedControlId)
        assertEquals(
            CheckStatus.INFO,
            FpsReadinessRules.refreshCheck(panelMaxHz = 0, currentHz = 0).status,
        )
    }

    @Test
    fun `memory pressure thresholds escalate`() {
        assertEquals(CheckStatus.GOOD, FpsReadinessRules.memoryCheck(40).status)
        assertEquals(CheckStatus.INFO, FpsReadinessRules.memoryCheck(80).status)
        assertEquals(CheckStatus.WARN, FpsReadinessRules.memoryCheck(95).status)
    }

    @Test
    fun `storage thresholds escalate`() {
        assertEquals(CheckStatus.WARN, FpsReadinessRules.storageCheck(500L * 1024 * 1024).status)
        assertEquals(CheckStatus.INFO, FpsReadinessRules.storageCheck(2L * 1024 * 1024 * 1024).status)
        assertEquals(CheckStatus.GOOD, FpsReadinessRules.storageCheck(10L * 1024 * 1024 * 1024).status)
    }

    @Test
    fun `battery saver and low battery are reported as throttles`() {
        assertEquals(
            CheckStatus.WARN,
            FpsReadinessRules.batteryCheck(percent = 80, charging = false, saverOn = true).status,
        )
        assertEquals(
            CheckStatus.WARN,
            FpsReadinessRules.batteryCheck(percent = 9, charging = false, saverOn = false).status,
        )
        assertEquals(
            CheckStatus.GOOD,
            FpsReadinessRules.batteryCheck(percent = 60, charging = true, saverOn = false).status,
        )
    }

    @Test
    fun `thermal throttling outranks a warm battery`() {
        assertEquals(
            CheckStatus.WARN,
            FpsReadinessRules.thermalCheck(temperatureC = 38f, thermalStatusLabel = "Moderate").status,
        )
        assertEquals(
            CheckStatus.INFO,
            FpsReadinessRules.thermalCheck(temperatureC = 44f, thermalStatusLabel = null).status,
        )
        assertEquals(
            CheckStatus.GOOD,
            FpsReadinessRules.thermalCheck(temperatureC = 33f, thermalStatusLabel = null).status,
        )
    }

    @Test
    fun `animation check understands unreadable and reduced states`() {
        assertEquals(CheckStatus.INFO, FpsReadinessRules.animationCheck(emptyList()).status)
        assertEquals(
            CheckStatus.GOOD,
            FpsReadinessRules.animationCheck(listOf(0.5f, 0.5f, 0f)).status,
        )
        assertEquals(
            CheckStatus.INFO,
            FpsReadinessRules.animationCheck(listOf(1f, 1f, 1f)).status,
        )
    }
}
