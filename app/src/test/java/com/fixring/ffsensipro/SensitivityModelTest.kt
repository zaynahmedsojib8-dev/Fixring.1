package com.fixring.ffsensipro

import com.fixring.ffsensipro.domain.SENSITIVITY_MAX
import com.fixring.ffsensipro.domain.SENSITIVITY_MIN
import com.fixring.ffsensipro.domain.SensitivityField
import com.fixring.ffsensipro.domain.SensitivityValues
import com.fixring.ffsensipro.domain.StarterPresets
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SensitivityModelTest {

    @Test
    fun `values clamp into the documented range`() {
        val values = SensitivityValues()
            .with(SensitivityField.GENERAL, 400)
            .with(SensitivityField.SNIPER, -20)

        assertEquals(SENSITIVITY_MAX, values.general)
        assertEquals(SENSITIVITY_MIN, values.sniper)
        assertTrue(values.isValid())
    }

    @Test
    fun `field accessors stay in sync with the holder`() {
        val values = SensitivityValues(
            general = 10,
            redDot = 20,
            scope2x = 30,
            scope4x = 40,
            sniper = 50,
            freeLook = 60,
        )

        assertEquals(10, values[SensitivityField.GENERAL])
        assertEquals(20, values[SensitivityField.RED_DOT])
        assertEquals(30, values[SensitivityField.SCOPE_2X])
        assertEquals(40, values[SensitivityField.SCOPE_4X])
        assertEquals(50, values[SensitivityField.SNIPER])
        assertEquals(60, values[SensitivityField.FREE_LOOK])
        assertEquals(35, values.average)
    }

    @Test
    fun `presets are all inside the valid range`() {
        StarterPresets.all.forEach { preset ->
            assertTrue("preset ${preset.id} must be valid", preset.values.isValid())
            assertTrue(preset.name.isNotBlank())
            assertTrue(preset.description.isNotBlank())
        }
    }

    @Test
    fun `out of range values are rejected by the validator`() {
        val invalid = SensitivityValues(general = 140)
        assertFalse(invalid.isValid())
    }
}
