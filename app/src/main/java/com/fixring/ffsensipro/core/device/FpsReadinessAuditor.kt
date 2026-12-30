package com.fixring.ffsensipro.core.device

import android.content.Context
import android.os.Build
import android.hardware.display.DisplayManager
import android.os.PowerManager
import android.view.Display
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import com.fixring.ffsensipro.core.settings.ControlReading
import com.fixring.ffsensipro.domain.CheckStatus
import com.fixring.ffsensipro.domain.FpsReadiness
import com.fixring.ffsensipro.domain.FpsReadinessRules
import com.fixring.ffsensipro.domain.ReadinessCheck

/**
 * Builds an honest FPS readiness report from real platform data.
 *
 * It never invents a frame rate and never claims to raise one: it reports the panel ceiling,
 * the current mode, and the handful of conditions that actually cause dropped frames
 * (battery saver, thermal throttling, memory pressure, storage, animation work).
 */
class FpsReadinessAuditor(
    private val context: Context,
    private val deviceInfoProvider: DeviceInfoProvider,
) {

    /**
     * Samples the display's real refresh rate for about a second and returns the median.
     *
     * This is what makes the "did the refresh change actually take effect?" question
     * answerable: a single `Display.refreshRate` read can catch an idle or switching mode,
     * so five samples are taken and the middle value is reported.
     */
    suspend fun measureRefreshRateHz(): Int {
        val samples = mutableListOf<Float>()
        repeat(SAMPLES) {
            // DisplayManager works on every supported API level; Context#getDisplay is API 30+.
            val value = runCatching {
                context.getSystemService(DisplayManager::class.java)
                    ?.getDisplay(Display.DEFAULT_DISPLAY)
                    ?.refreshRate
            }.getOrNull()
            if (value != null && value > 0f) samples += value
            delay(SAMPLE_INTERVAL_MS)
        }
        if (samples.isEmpty()) return 0
        samples.sort()
        return samples[samples.size / 2].toInt()
    }

    fun audit(readings: Map<String, ControlReading> = emptyMap(), measuredHz: Int = 0): FpsReadiness {
        val device = runCatching { deviceInfoProvider.snapshot() }.getOrNull()
        val panelMax = device?.supportedRefreshRates?.maxOrNull() ?: 0
        val current = device?.refreshRateHz?.toInt() ?: 0

        val checks = mutableListOf<ReadinessCheck>()
        checks += FpsReadinessRules.refreshCheck(panelMax, current)

        val peakReading = readings["display.peak_refresh_rate"]
        if (peakReading != null && peakReading.error == null) {
            checks += ReadinessCheck(
                title = "Peak refresh request",
                detail = peakReading.raw?.let { "Currently requesting $it Hz." }
                    ?: "Not set — the system uses its own default. You can request the panel maximum.",
                status = if (peakReading.raw == null) CheckStatus.INFO else CheckStatus.GOOD,
                relatedControlId = "display.peak_refresh_rate",
            )
        }

        val scales = listOf(
            "touch.window_animation_scale",
            "touch.transition_animation_scale",
            "touch.animator_duration_scale",
        ).mapNotNull { id -> readings[id]?.raw?.toFloatOrNull() }
        checks += FpsReadinessRules.animationCheck(scales)

        device?.let { info ->
            checks += FpsReadinessRules.memoryCheck(info.ramUsedPercent)
            checks += FpsReadinessRules.storageCheck(info.storageAvailableBytes)
            checks += FpsReadinessRules.batteryCheck(
                percent = info.batteryPercent,
                charging = info.batteryCharging,
                saverOn = isPowerSaveMode(),
            )
            checks += FpsReadinessRules.thermalCheck(info.batteryTemperatureC, thermalLabel())
        }

        return FpsReadiness(
            measuredHz = measuredHz,
            panelMaxHz = panelMax,
            currentHz = current,
            checks = checks,
            summary = FpsReadinessRules.summaryFor(panelMax, current),
        )
    }

    private fun isPowerSaveMode(): Boolean = runCatching {
        (context.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isPowerSaveMode == true
    }.getOrDefault(false)

    /** Human readable thermal status. Only available from Android 10 (API 29). */
    private fun thermalLabel(): String? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
        val manager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return null
        return runCatching {
            when (manager.currentThermalStatus) {
                PowerManager.THERMAL_STATUS_NONE -> "None"
                PowerManager.THERMAL_STATUS_LIGHT -> "Light"
                PowerManager.THERMAL_STATUS_MODERATE -> "Moderate"
                PowerManager.THERMAL_STATUS_SEVERE -> "Severe"
                PowerManager.THERMAL_STATUS_CRITICAL -> "Critical"
                PowerManager.THERMAL_STATUS_EMERGENCY -> "Emergency"
                PowerManager.THERMAL_STATUS_SHUTDOWN -> "Shutdown"
                else -> "Unknown"
            }
        }.getOrNull()
    }

    private companion object {
        const val SAMPLES = 5
        const val SAMPLE_INTERVAL_MS = 220L
    }
}
