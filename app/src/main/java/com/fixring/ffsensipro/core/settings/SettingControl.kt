package com.fixring.ffsensipro.core.settings

/**
 * Every optimiser row in the app is backed by a [SettingControl].
 *
 * A control is a *typed, auditable description* of one reversible setting:
 *  - exactly one read command,
 *  - exactly one write command template built from a validated value,
 *  - exactly one reset command that returns the device to stock,
 *  - a validator, so arbitrary shell text can never reach the device.
 *
 * The UI never builds a shell string itself: it can only ask a control to render
 * a command for a value that passed [isValidValue].
 */
sealed interface SettingControl {
    val id: String
    val category: OptimizationCategory
    val title: String
    val description: String
    val risk: RiskLevel

    /** Machine readable key shown in the details sheet, e.g. `settings global window_animation_scale`. */
    val keyLabel: String

    /** Plain language explanation of what "restore" does for this row. */
    val restoreHint: String

    /** The value this row proposes by default (still requires user confirmation). */
    val proposedValue: String

    /** Extra honest caveat, if the OEM may ignore the key. */
    val caution: String?

    fun readCommand(): String
    fun applyCommand(value: String): String
    fun resetCommand(): String

    /** True when [value] is safe and in range for this control. */
    fun isValidValue(value: String): Boolean

    /** Turns raw command output into a normalised scalar. `null` means "stock / unset". */
    fun extractRaw(output: String): String?

    /** Human readable rendering of a normalised raw value. */
    fun pretty(raw: String?): String

    /** Whether this device actually exposes the underlying knob. */
    fun isSupported(raw: String?): Boolean

    /**
     * Compares a value read back from the device with the value we asked for.
     *
     * Android stores numbers as floats, so `settings put system peak_refresh_rate 120` reads
     * back as `120.0`. A plain string comparison reported a false "the device ignored the
     * write" warning on almost every phone, so numeric controls compare numerically.
     */
    fun valuesMatch(actual: String?, expected: String): Boolean =
        actual?.trim() == expected.trim()

    /** Values the UI can offer as quick chips. */
    val suggestedValues: List<String>
}

enum class OptimizationCategory(val label: String, val blurb: String) {
    TOUCH("Touch", "Input latency & touch response behaviour"),
    DISPLAY("Display", "Density, resolution & refresh rate"),
    PERFORMANCE("Performance", "Read-only device & runtime telemetry"),
}

enum class RiskLevel(val label: String) {
    LOW("Low risk"),
    MEDIUM("Medium risk"),
}

enum class ValueType { DECIMAL, INTEGER, TOGGLE }

/** Snapshot of one control at a moment in time. */
data class ControlReading(
    val controlId: String,
    /** Normalised current value, `null` when the device uses its stock default. */
    val raw: String?,
    val pretty: String,
    val supported: Boolean,
    val overrideActive: Boolean,
    val rawOutput: String = "",
    val error: String? = null,
    val capturedAt: Long = System.currentTimeMillis(),
)
