package com.fixring.ffsensipro.domain

/**
 * Result of one honest frame-rate audit.
 *
 * FF SENSI PRO never claims to raise FPS. This model only records what the hardware and the
 * system actually report so the user can see where the real ceiling comes from.
 */
data class FpsReadiness(
    val panelMaxHz: Int,
    val currentHz: Int,
    val checks: List<ReadinessCheck>,
    val summary: String,
    /** Live measurement taken over ~1 s of samples; 0 when it could not be measured. */
    val measuredHz: Int = 0,
) {
    val warningCount: Int get() = checks.count { it.status == CheckStatus.WARN }
    val goodCount: Int get() = checks.count { it.status == CheckStatus.GOOD }
}

data class ReadinessCheck(
    val title: String,
    val detail: String,
    val status: CheckStatus,
    /** Control that can improve this check, when one exists. */
    val relatedControlId: String? = null,
)

enum class CheckStatus { GOOD, INFO, WARN }

/**
 * Pure logic for building the honest ceiling statement, kept out of Android so it can be
 * unit tested.
 */
object FpsReadinessRules {

    /**
     * The real ceiling is the lower of the panel's capability and the game's own frame cap.
     * We can only measure the panel, so the summary states that limit plainly.
     */
    fun summaryFor(panelMaxHz: Int, currentHz: Int): String {
        if (panelMaxHz <= 0) {
            return "This device does not report its refresh modes, so no ceiling can be estimated."
        }
        val panelPart = "Your panel tops out at $panelMaxHz Hz (currently running at $currentHz Hz)."
        val honest = "Free Fire decides its own frame cap per device and graphics setting — " +
            "no app can raise that cap. FF SENSI PRO can only make sure the system is not " +
            "throttling you below the panel's limit."
        return "$panelPart $honest"
    }

    fun refreshCheck(panelMaxHz: Int, currentHz: Int): ReadinessCheck = when {
        panelMaxHz <= 0 -> ReadinessCheck(
            title = "Refresh rate",
            detail = "The platform did not report supported refresh modes.",
            status = CheckStatus.INFO,
        )
        currentHz >= panelMaxHz - 1 -> ReadinessCheck(
            title = "Refresh rate",
            detail = "Already running at the panel maximum ($currentHz Hz). Nothing left to unlock here.",
            status = CheckStatus.GOOD,
        )
        else -> ReadinessCheck(
            title = "Refresh rate below panel maximum",
            detail = "Panel supports $panelMaxHz Hz but the system is at $currentHz Hz. " +
                "A peak refresh request is supported on many devices and may help the game " +
                "keep up its own frame pacing.",
            status = CheckStatus.WARN,
            relatedControlId = "display.peak_refresh_rate",
        )
    }

    fun animationCheck(scales: List<Float?>): ReadinessCheck {
        val known = scales.filterNotNull()
        val reduced = known.count { it <= 0.5f }
        return when {
            known.isEmpty() -> ReadinessCheck(
                title = "Animation work",
                detail = "Animation scales could not be read (Shizuku not connected).",
                status = CheckStatus.INFO,
                relatedControlId = "touch.window_animation_scale",
            )
            reduced == known.size -> ReadinessCheck(
                title = "Animation work",
                detail = "System animations are already reduced — less frame work in the background.",
                status = CheckStatus.GOOD,
            )
            else -> ReadinessCheck(
                title = "Animation work",
                detail = "System animations are still at full duration. Lowering them frees a " +
                    "little frame time for the foreground app.",
                status = CheckStatus.INFO,
                relatedControlId = "touch.window_animation_scale",
            )
        }
    }

    fun memoryCheck(usedPercent: Int): ReadinessCheck = when {
        usedPercent >= 90 -> ReadinessCheck(
            title = "Memory pressure",
            detail = "$usedPercent% of RAM in use. Android will start paging; expect stutter.",
            status = CheckStatus.WARN,
        )
        usedPercent >= 78 -> ReadinessCheck(
            title = "Memory pressure",
            detail = "$usedPercent% of RAM in use. Close background apps before a match.",
            status = CheckStatus.INFO,
        )
        else -> ReadinessCheck(
            title = "Memory pressure",
            detail = "$usedPercent% of RAM in use — healthy headroom.",
            status = CheckStatus.GOOD,
        )
    }

    fun storageCheck(freeBytes: Long): ReadinessCheck {
        val freeGb = freeBytes / 1024.0 / 1024.0 / 1024.0
        return when {
            freeBytes <= 0L -> ReadinessCheck(
                title = "Storage",
                detail = "Free storage could not be measured.",
                status = CheckStatus.INFO,
            )
            freeGb < 1.0 -> ReadinessCheck(
                title = "Storage",
                detail = "Only ${"%.1f".format(freeGb)} GB free. Game caches need room to stream assets.",
                status = CheckStatus.WARN,
            )
            freeGb < 3.0 -> ReadinessCheck(
                title = "Storage",
                detail = "${"%.1f".format(freeGb)} GB free — fine, but keep an eye on it.",
                status = CheckStatus.INFO,
            )
            else -> ReadinessCheck(
                title = "Storage",
                detail = "${"%.1f".format(freeGb)} GB free.",
                status = CheckStatus.GOOD,
            )
        }
    }

    fun batteryCheck(percent: Int, charging: Boolean, saverOn: Boolean): ReadinessCheck = when {
        saverOn -> ReadinessCheck(
            title = "Battery saver",
            detail = "Battery saver is ON. Android caps CPU/GPU and often locks the refresh rate.",
            status = CheckStatus.WARN,
        )
        percent in 1..14 && !charging -> ReadinessCheck(
            title = "Battery level",
            detail = "$percent% and not charging. Most devices throttle hard below 15%.",
            status = CheckStatus.WARN,
        )
        else -> ReadinessCheck(
            title = "Battery level",
            detail = "$percent%${if (charging) " (charging)" else ""} — no power-related throttling detected.",
            status = CheckStatus.GOOD,
        )
    }

    fun thermalCheck(temperatureC: Float?, thermalStatusLabel: String?): ReadinessCheck {
        val hot = temperatureC != null && temperatureC >= 42f
        val throttling = thermalStatusLabel != null && thermalStatusLabel != "None"
        return when {
            throttling -> ReadinessCheck(
                title = "Thermal state",
                detail = "The system reports thermal throttling ($thermalStatusLabel). " +
                    "Frames drop because the SoC is being clocked down — let the phone cool.",
                status = CheckStatus.WARN,
            )
            hot -> ReadinessCheck(
                title = "Thermal state",
                detail = "Battery at ${"%.1f".format(temperatureC)} °C is getting warm. " +
                    "Sustained heat is the most common cause of a " +
                    "frame rate that starts high and then drops.",
                status = CheckStatus.INFO,
            )
            else -> ReadinessCheck(
                title = "Thermal state",
                detail = temperatureC?.let { "Battery at ${"%.1f".format(it)} °C — cool enough to hold clocks." }
                    ?: "Thermal status looks normal.",
                status = CheckStatus.GOOD,
            )
        }
    }
}
