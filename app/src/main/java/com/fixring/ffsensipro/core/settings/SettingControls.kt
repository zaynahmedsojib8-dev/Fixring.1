package com.fixring.ffsensipro.core.settings

/**
 * A single key inside the Android `settings` provider (global / system / secure).
 * Writes are strictly typed and range checked before they are turned into a command.
 */
class SystemSettingControl(
    override val id: String,
    override val category: OptimizationCategory,
    override val title: String,
    override val description: String,
    val namespace: String,
    val key: String,
    override val proposedValue: String,
    private val valueType: ValueType,
    private val numericRange: ClosedFloatingPointRange<Float>? = null,
    private val unitSuffix: String = "",
    private val supportedWhenUnset: Boolean = true,
    override val risk: RiskLevel = RiskLevel.LOW,
    override val caution: String? = null,
    override val suggestedValues: List<String> = emptyList(),
) : SettingControl {

    override val keyLabel: String = "settings $namespace $key"

    override val restoreHint: String =
        "Deletes `$namespace/$key` again so the stock Android value takes over."

    override fun readCommand(): String = "settings get $namespace $key"

    override fun applyCommand(value: String): String = "settings put $namespace $key $value"

    override fun resetCommand(): String = "settings delete $namespace $key"

    override fun extractRaw(output: String): String? {
        val trimmed = output.trim()
        return when {
            trimmed.isEmpty() -> null
            trimmed.equals("null", ignoreCase = true) -> null
            else -> trimmed.lineSequence().firstOrNull()?.trim()
        }
    }

    override fun pretty(raw: String?): String = when {
        raw == null -> "Stock default"
        valueType == ValueType.TOGGLE -> when (raw.lowercase()) {
            "1", "true", "on" -> "On"
            "0", "false", "off" -> "Off"
            else -> raw
        }
        else -> "$raw$unitSuffix"
    }

    override fun isSupported(raw: String?): Boolean = raw != null || supportedWhenUnset

    override fun valuesMatch(actual: String?, expected: String): Boolean {
        if (actual == null) return false
        return when (valueType) {
            ValueType.TOGGLE -> super.valuesMatch(actual, expected) ||
                (actual.trim() == "1" && expected.trim() == "true") ||
                (actual.trim() == "0" && expected.trim() == "false")
            ValueType.INTEGER, ValueType.DECIMAL -> {
                val a = actual.trim().toFloatOrNull()
                val b = expected.trim().toFloatOrNull()
                if (a != null && b != null) kotlin.math.abs(a - b) < 0.001f
                else super.valuesMatch(actual, expected)
            }
        }
    }

    override fun isValidValue(value: String): Boolean {
        val candidate = value.trim()
        if (candidate.isEmpty()) return false
        return when (valueType) {
            ValueType.TOGGLE -> candidate == "0" || candidate == "1"
            ValueType.INTEGER -> {
                val parsed = candidate.toIntOrNull() ?: return false
                numericRange == null || parsed.toFloat() in numericRange
            }
            ValueType.DECIMAL -> {
                val parsed = candidate.toFloatOrNull() ?: return false
                numericRange == null || parsed in numericRange
            }
        }
    }
}

/**
 * Display density override (`wm density`). Reversible with `wm density reset`.
 */
class DensityControl : SettingControl {
    override val id: String = ID
    override val category: OptimizationCategory = OptimizationCategory.DISPLAY
    override val title: String = "Display density (DPI)"
    override val description: String =
        "Raises or lowers the logical density. A slightly lower density frees UI space and " +
            "can make touch targets smaller; a higher density makes them bigger."
    override val risk: RiskLevel = RiskLevel.LOW
    override val keyLabel: String = "wm density"
    override val restoreHint: String = "Runs `wm density reset`, restoring the panel's physical density."
    override val proposedValue: String = "480"
    override val caution: String? = null
    override val suggestedValues: List<String> = listOf("400", "440", "480", "520", "560")

    override fun readCommand(): String = "wm density"
    override fun applyCommand(value: String): String = "wm density $value"
    override fun resetCommand(): String = "wm density reset"

    override fun extractRaw(output: String): String? {
        val override = output.lineSequence()
            .firstOrNull { it.contains("Override density", ignoreCase = true) }
        return override?.substringAfter(':')?.trim()?.takeIf { it.toIntOrNull() != null }
    }

    override fun pretty(raw: String?): String =
        if (raw == null) "Stock density" else "$raw dpi (override)"

    override fun isSupported(raw: String?): Boolean = true

    override fun valuesMatch(actual: String?, expected: String): Boolean {
        val a = actual?.trim()?.toIntOrNull()
        val b = expected.trim().toIntOrNull()
        return a != null && a == b
    }

    override fun isValidValue(value: String): Boolean {
        val parsed = value.trim().toIntOrNull() ?: return false
        return parsed in 200..1200
    }

    companion object {
        const val ID = "display.density"
    }
}

/**
 * Display resolution override (`wm size`). Only sane scale factors are accepted and the
 * change is always reversible with `wm size reset`.
 */
class ResolutionControl : SettingControl {
    override val id: String = ID
    override val category: OptimizationCategory = OptimizationCategory.DISPLAY
    override val title: String = "Render resolution"
    override val description: String =
        "Overrides the reported display size. Most games render relative to this value, so a " +
            "9:16 scaled resolution reduces GPU load. Reversible at any time."
    override val risk: RiskLevel = RiskLevel.MEDIUM
    override val keyLabel: String = "wm size"
    override val restoreHint: String = "Runs `wm size reset`, restoring the panel's physical resolution."
    override val proposedValue: String = ""
    override val caution: String =
        "Resolution overrides are respected by the window manager, not every app. Some launchers " +
            "re-layout after the change. Always keep the reset option handy."
    override val suggestedValues: List<String> = emptyList()

    override fun readCommand(): String = "wm size"
    override fun applyCommand(value: String): String = "wm size $value"
    override fun resetCommand(): String = "wm size reset"

    override fun extractRaw(output: String): String? {
        val override = output.lineSequence()
            .firstOrNull { it.contains("Override size", ignoreCase = true) }
        return override?.substringAfter(':')?.trim()?.takeIf { SIZE_REGEX.matches(it) }
    }

    override fun pretty(raw: String?): String =
        if (raw == null) "Stock resolution" else "$raw (override)"

    override fun isSupported(raw: String?): Boolean = true

    override fun valuesMatch(actual: String?, expected: String): Boolean =
        actual?.trim().equals(expected.trim(), ignoreCase = true)

    override fun isValidValue(value: String): Boolean {
        if (!SIZE_REGEX.matches(value.trim())) return false
        val (width, height) = value.trim().split("x").map { it.toInt() }
        return width in 320..4096 && height in 480..4096
    }

    companion object {
        const val ID = "display.resolution"
        private val SIZE_REGEX = Regex("^\\d{3,4}x\\d{3,4}$")
    }
}
