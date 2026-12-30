package com.fixring.ffsensipro

import com.fixring.ffsensipro.core.settings.DensityControl
import com.fixring.ffsensipro.core.settings.OptimizationCategory
import com.fixring.ffsensipro.core.settings.ResolutionControl
import com.fixring.ffsensipro.core.settings.SettingRegistry
import com.fixring.ffsensipro.core.settings.SystemSettingControl
import com.fixring.ffsensipro.core.settings.ValueType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Guards the "no arbitrary shell text" contract: a control only ever renders a command for a
 * value that its validator accepted.
 */
class SettingControlTest {

    private val animationScale = SystemSettingControl(
        id = "test.animation",
        category = OptimizationCategory.TOUCH,
        title = "Animation",
        description = "test",
        namespace = "global",
        key = "window_animation_scale",
        proposedValue = "0.5",
        valueType = ValueType.DECIMAL,
        numericRange = 0f..2f,
        unitSuffix = "×",
    )

    @Test
    fun `decimal control validates range and rejects injection`() {
        assertTrue(animationScale.isValidValue("0.5"))
        assertTrue(animationScale.isValidValue("0"))
        assertTrue(animationScale.isValidValue("2"))
        assertFalse(animationScale.isValidValue("2.5"))
        assertFalse(animationScale.isValidValue("-1"))
        assertFalse(animationScale.isValidValue("0.5; reboot"))
        assertFalse(animationScale.isValidValue("nan"))
        assertFalse(animationScale.isValidValue(""))
    }

    @Test
    fun `integer control rejects decimals`() {
        val timeout = SettingRegistry.byId("touch.long_press_timeout")
        assertNotNull(timeout)
        requireNotNull(timeout)
        assertTrue(timeout.isValidValue("300"))
        assertFalse(timeout.isValidValue("300.5"))
        assertFalse(timeout.isValidValue("50"))
        assertFalse(timeout.isValidValue("9999"))
    }

    @Test
    fun `commands are composed from the namespace and key`() {
        assertEquals("settings get global window_animation_scale", animationScale.readCommand())
        assertEquals(
            "settings put global window_animation_scale 0.5",
            animationScale.applyCommand("0.5"),
        )
        assertEquals(
            "settings delete global window_animation_scale",
            animationScale.resetCommand(),
        )
    }

    @Test
    fun `unset keys normalise to null and pretty print as stock`() {
        assertNull(animationScale.extractRaw("null"))
        assertNull(animationScale.extractRaw(""))
        assertEquals("1.0", animationScale.extractRaw("1.0\n"))
        assertEquals("Stock default", animationScale.pretty(null))
        assertEquals("0.5×", animationScale.pretty("0.5"))
    }

    @Test
    fun `probe only controls are unsupported until the key exists`() {
        val pointerSpeed = SettingRegistry.byId("touch.pointer_speed")
        assertNotNull(pointerSpeed)
        requireNotNull(pointerSpeed)
        assertFalse(pointerSpeed.isSupported(null))
        assertTrue(pointerSpeed.isSupported("0"))
    }

    @Test
    fun `density control parses the wm override`() {
        val density = DensityControl()
        val output = "Physical density: 420\nOverride density: 480"
        assertEquals("480", density.extractRaw(output))
        assertNull(density.extractRaw("Physical density: 420"))
        assertTrue(density.isValidValue("480"))
        assertFalse(density.isValidValue("120"))
        assertFalse(density.isValidValue("480; rm -rf /"))
        assertEquals("wm density 480", density.applyCommand("480"))
        assertEquals("wm density reset", density.resetCommand())
    }

    @Test
    fun `resolution control only accepts WxH in sane bounds`() {
        val resolution = ResolutionControl()
        assertEquals("720x1600", resolution.extractRaw("Physical size: 1080x2400\nOverride size: 720x1600"))
        assertNull(resolution.extractRaw("Physical size: 1080x2400"))
        assertTrue(resolution.isValidValue("720x1600"))
        assertFalse(resolution.isValidValue("720"))
        assertFalse(resolution.isValidValue("12x34"))
        assertFalse(resolution.isValidValue("5000x9000"))
        assertFalse(resolution.isValidValue("720x1600 && reboot"))
    }

    @Test
    fun `registry ids are unique and every control has a reset command`() {
        val ids = SettingRegistry.all.map { it.id }
        assertEquals(ids.size, ids.distinct().size)
        SettingRegistry.all.forEach { control ->
            assertTrue(control.resetCommand().isNotBlank())
            assertTrue(control.readCommand().isNotBlank())
            assertTrue(control.title.isNotBlank())
            assertTrue(control.description.isNotBlank())
        }
    }
}
