package com.fixring.ffsensipro

import com.fixring.ffsensipro.core.settings.DensityControl
import com.fixring.ffsensipro.core.settings.OptimizationCategory
import com.fixring.ffsensipro.core.settings.ResolutionControl
import com.fixring.ffsensipro.core.settings.SystemSettingControl
import com.fixring.ffsensipro.core.settings.ValueType
import com.fixring.ffsensipro.domain.AppliedValueCodec
import com.fixring.ffsensipro.domain.SensitivityField
import com.fixring.ffsensipro.domain.SensitivityText
import com.fixring.ffsensipro.domain.SensitivityValues
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Covers the two things that made the Optimizer feel unreliable on a real phone:
 *  1. Android echoes numbers back as floats (`120.0`), which used to be reported as
 *     "the device ignored the write" even though the write worked.
 *  2. A chosen value was forgotten once the screen was left, so the app looked like it had
 *     not saved anything.
 */
class SavedSetupTest {

    private val peakRefresh = SystemSettingControl(
        id = "display.peak_refresh_rate",
        category = OptimizationCategory.DISPLAY,
        title = "Peak refresh rate",
        description = "test",
        namespace = "system",
        key = "peak_refresh_rate",
        proposedValue = "120",
        valueType = ValueType.DECIMAL,
    )

    private val integerControl = SystemSettingControl(
        id = "test.long_press",
        category = OptimizationCategory.TOUCH,
        title = "Long press timeout",
        description = "test",
        namespace = "secure",
        key = "long_press_timeout",
        proposedValue = "400",
        valueType = ValueType.INTEGER,
    )

    @Test
    fun numericReadBackIsNotAFalseFailure() {
        assertTrue(peakRefresh.valuesMatch("120.0", "120"))
        assertTrue(peakRefresh.valuesMatch(" 90.0 ", "90"))
        assertTrue(integerControl.valuesMatch("400", "400"))
        assertFalse(peakRefresh.valuesMatch("60.0", "120"))
        assertFalse(peakRefresh.valuesMatch(null, "120"))
    }

    @Test
    fun densityAndResolutionCompareLoosely() {
        val density = DensityControl()
        assertTrue(density.valuesMatch("440", "440"))
        assertFalse(density.valuesMatch("420", "440"))
        val resolution = ResolutionControl()
        assertTrue(resolution.valuesMatch("1080x2400", "1080x2400"))
        assertFalse(resolution.valuesMatch(null, "1080x2400"))
    }

    @Test
    fun appliedValuesSurviveEncodeDecode() {
        val original = mapOf(
            "display.peak_refresh_rate" to "120",
            "touch.window_animation_scale" to "0.5",
            "display.resolution" to "1080x2400",
        )
        assertEquals(original, AppliedValueCodec.decode(AppliedValueCodec.encode(original)))
    }

    @Test
    fun appliedValuesIgnoreBrokenLines() {
        val decoded = AppliedValueCodec.decode("good=1\nbroken\n=nothing\nid=\nworse==x")
        assertEquals(mapOf("good" to "1", "worse" to "=x"), decoded)
        assertTrue(AppliedValueCodec.decode(null).isEmpty())
        assertTrue(AppliedValueCodec.decode("").isEmpty())
    }

    @Test
    fun exportTextListsEverySliderInGameOrder() {
        val values = SensitivityValues(60, 55, 50, 45, 35, 65)
        val text = SensitivityText.exportText("Balanced", values)
        val lines = text.lines()
        assertEquals("FF SENSI PRO · Balanced", lines[0])
        assertEquals("General: 60", lines[1])
        assertEquals("Red Dot: 55", lines[2])
        assertEquals("2X: 50", lines[3])
        assertEquals("4X: 45", lines[4])
        assertEquals("Sniper: 35", lines[5])
        assertEquals("Free Look: 65", lines[6])
    }

    @Test
    fun everySliderHasPracticalGuidance() {
        SensitivityField.entries.forEach { field ->
            assertTrue("${field.name} needs a hint", field.tuningHint.length > 40)
        }
        assertTrue(SensitivityText.inGameSteps.size >= 4)
    }
}
