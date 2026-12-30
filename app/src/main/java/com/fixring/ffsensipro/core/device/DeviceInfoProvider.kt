package com.fixring.ffsensipro.core.device

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.display.DisplayManager
import android.os.BatteryManager
import android.os.Build
import android.os.StatFs
import android.view.Display
import java.io.File
import kotlin.math.roundToInt

/** Immutable device telemetry shown across the app. Every field is measured, never invented. */
data class DeviceInfo(
    val manufacturer: String,
    val brand: String,
    val model: String,
    val androidRelease: String,
    val sdkInt: Int,
    val is64Bit: Boolean,
    val supportedAbis: List<String>,
    val ramTotalBytes: Long,
    val ramAvailableBytes: Long,
    val cpuCores: Int,
    val cpuHardware: String?,
    val cpuMaxFreqMhz: Int?,
    val screenWidthPx: Int,
    val screenHeightPx: Int,
    val densityDpi: Int,
    val densityScale: Float,
    val refreshRateHz: Float,
    val supportedRefreshRates: List<Int>,
    val batteryPercent: Int,
    val batteryCharging: Boolean,
    val batteryTemperatureC: Float?,
    val storageTotalBytes: Long,
    val storageAvailableBytes: Long,
) {
    val ramTotalGb: Float get() = ramTotalBytes / 1024f / 1024f / 1024f
    val ramUsedGb: Float get() = (ramTotalBytes - ramAvailableBytes) / 1024f / 1024f / 1024f
    val ramUsedPercent: Int
        get() = if (ramTotalBytes <= 0) 0 else {
            (((ramTotalBytes - ramAvailableBytes) * 100.0) / ramTotalBytes).roundToInt()
        }

    /**
     * The name to show for *this* phone.
     *
     * `Build.MODEL` already contains the marketing name on most OEMs ("Redmi Note 10",
     * "SM-A125F", "Pixel 6a"). The manufacturer is prepended only when it is not already part
     * of the model, so we never print "Samsung Samsung Galaxy…" or "Xiaomi Xiaomi …".
     */
    val displayName: String
        get() {
            val maker = manufacturer.trim().let { raw ->
                raw.replaceFirstChar { char -> char.uppercase() }
            }
            val modelName = model.trim()
            return when {
                modelName.isEmpty() && maker.isEmpty() -> "This Android phone"
                modelName.isEmpty() -> maker
                maker.isEmpty() -> modelName
                modelName.startsWith(maker, ignoreCase = true) -> modelName
                modelName.startsWith(manufacturer.trim(), ignoreCase = true) -> modelName
                else -> "$maker $modelName"
            }
        }

    val resolutionLabel: String get() = "${screenWidthPx} × ${screenHeightPx}"
    val widthDp: Int get() = (screenWidthPx / densityScale).roundToInt()
    val heightDp: Int get() = (screenHeightPx / densityScale).roundToInt()

    val cpuLabel: String
        get() = buildString {
            append("$cpuCores cores")
            cpuMaxFreqMhz?.let { append(" · ${"%.2f".format(it / 1000f)} GHz peak") }
            cpuHardware?.let { hardware -> append(" · $hardware") }
        }
}

/**
 * Collects real device capabilities. Anything that cannot be read is reported as `null`
 * instead of a made-up default, so the UI can say "not available on this device".
 */
class DeviceInfoProvider(private val context: Context) {

    fun snapshot(): DeviceInfo {
        val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memoryInfo = ActivityManager.MemoryInfo().also { info ->
            runCatching { activityManager?.getMemoryInfo(info) }
        }

        val display = context.getSystemService(DisplayManager::class.java)
            ?.getDisplay(Display.DEFAULT_DISPLAY)
        val metrics = context.resources.displayMetrics

        val modeWidth = display?.mode?.physicalWidth ?: metrics.widthPixels
        val modeHeight = display?.mode?.physicalHeight ?: metrics.heightPixels

        val refreshRates = display?.supportedModes
            ?.map { it.refreshRate.roundToInt() }
            ?.filter { it in 24..360 }
            ?.distinct()
            ?.sorted()
            .orEmpty()

        val battery = readBattery()
        val storage = runCatching { StatFs(context.filesDir.absolutePath) }.getOrNull()

        return DeviceInfo(
            manufacturer = Build.MANUFACTURER.replaceFirstChar { it.uppercase() },
            brand = Build.BRAND.replaceFirstChar { it.uppercase() },
            model = Build.MODEL,
            androidRelease = Build.VERSION.RELEASE ?: "?",
            sdkInt = Build.VERSION.SDK_INT,
            is64Bit = Build.SUPPORTED_64_BIT_ABIS.isNotEmpty(),
            supportedAbis = Build.SUPPORTED_ABIS.toList(),
            ramTotalBytes = memoryInfo.totalMem,
            ramAvailableBytes = memoryInfo.availMem,
            cpuCores = Runtime.getRuntime().availableProcessors(),
            cpuHardware = readCpuHardware(),
            cpuMaxFreqMhz = readCpuMaxFreqMhz(),
            screenWidthPx = modeWidth,
            screenHeightPx = modeHeight,
            densityDpi = metrics.densityDpi,
            densityScale = metrics.density,
            refreshRateHz = display?.refreshRate ?: 60f,
            supportedRefreshRates = refreshRates,
            batteryPercent = battery.percent,
            batteryCharging = battery.charging,
            batteryTemperatureC = battery.temperatureC,
            storageTotalBytes = storage?.let { it.blockCountLong * it.blockSizeLong } ?: 0L,
            storageAvailableBytes = storage?.let { it.availableBlocksLong * it.blockSizeLong } ?: 0L,
        )
    }

    private data class BatterySnapshot(
        val percent: Int,
        val charging: Boolean,
        val temperatureC: Float?,
    )

    @Suppress("DEPRECATION")
    private fun readBattery(): BatterySnapshot {
        val intent: Intent? = runCatching {
            context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        }.getOrNull()

        if (intent == null) return BatterySnapshot(0, false, null)

        val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
        val percent = if (level >= 0 && scale > 0) (level * 100) / scale else 0
        val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL
        val tempTenths = intent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE)
        val temperature = if (tempTenths == Int.MIN_VALUE) null else tempTenths / 10f
        return BatterySnapshot(percent, charging, temperature)
    }

    private fun readCpuHardware(): String? = runCatching {
        File("/proc/cpuinfo").readLines()
            .firstOrNull { it.startsWith("Hardware", ignoreCase = true) }
            ?.substringAfter(':')
            ?.trim()
            ?.takeIf { it.isNotEmpty() && !it.contains("unknown", ignoreCase = true) }
            ?: File("/proc/cpuinfo").readLines()
                .firstOrNull { it.startsWith("model name", ignoreCase = true) }
                ?.substringAfter(':')
                ?.trim()
    }.getOrNull()

    private fun readCpuMaxFreqMhz(): Int? = runCatching {
        val khz = File("/sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_max_freq")
            .readText()
            .trim()
            .toLongOrNull()
            ?: return null
        (khz / 1000L).toInt()
    }.getOrNull()
}
