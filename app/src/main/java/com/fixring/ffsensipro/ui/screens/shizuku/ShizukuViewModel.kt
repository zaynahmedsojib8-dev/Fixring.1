package com.fixring.ffsensipro.ui.screens.shizuku

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.fixring.ffsensipro.AppContainer
import com.fixring.ffsensipro.core.device.DeviceInfo
import com.fixring.ffsensipro.core.shizuku.ShizukuEvent
import com.fixring.ffsensipro.core.shizuku.ShizukuManager
import com.fixring.ffsensipro.core.shizuku.ShizukuSnapshot
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ShizukuUiState(
    val snapshot: ShizukuSnapshot = ShizukuSnapshot(),
    val deviceInfo: DeviceInfo? = null,
    val message: String? = null,
    val guideStep: Int = 0,
    val checking: Boolean = false,
)

class ShizukuViewModel(private val container: AppContainer) : ViewModel() {

    private val _uiState = MutableStateFlow(ShizukuUiState())
    val uiState: StateFlow<ShizukuUiState> = _uiState.asStateFlow()

    private val context: Context get() = container.appContext

    init {
        viewModelScope.launch {
            container.shizukuManager.state.collect { snapshot ->
                _uiState.update {
                    it.copy(
                        snapshot = snapshot,
                        guideStep = guideStepFor(snapshot, it.guideStep),
                    )
                }
            }
        }
        viewModelScope.launch {
            container.shizukuManager.events.collect { event ->
                val message = when (event) {
                    is ShizukuEvent.PermissionGranted -> "Permission granted — shell access is live."
                    is ShizukuEvent.PermissionDenied -> "Permission denied. You can grant it again any time."
                    is ShizukuEvent.ServiceConnected -> "Shizuku service connected."
                    is ShizukuEvent.ServiceDisconnected -> "Shizuku service stopped. Restart it to continue."
                    is ShizukuEvent.Failure -> event.message
                }
                _uiState.update { it.copy(message = message) }
            }
        }
        refresh()
    }

    fun refresh() {
        viewModelScope.launch(Dispatchers.Default) {
            _uiState.update { it.copy(checking = true) }
            val snapshot = container.shizukuManager.awaitRefresh()
            val info = runCatching { container.deviceInfoProvider.snapshot() }.getOrNull()
            _uiState.update {
                it.copy(snapshot = snapshot, deviceInfo = info, checking = false)
            }
        }
    }

    fun requestPermission() {
        val snapshot = _uiState.value.snapshot
        if (!snapshot.installed) {
            openPlayStore()
            _uiState.update {
                it.copy(message = "Shizuku is not installed — opening the Play Store listing.")
            }
            return
        }
        if (!snapshot.running) {
            _uiState.update {
                it.copy(
                    message = "Start the Shizuku service first, then grant permission.",
                )
            }
            return
        }
        container.shizukuManager.requestPermission()
    }

    fun openShizukuApp() {
        val launch = context.packageManager.getLaunchIntentForPackage(ShizukuManager.SHIZUKU_PACKAGE)
        if (launch == null) {
            _uiState.update { it.copy(message = "Shizuku is not installed on this device.") }
            return
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startSafely(launch, "Could not open Shizuku.")
    }

    fun openPlayStore() {
        val market = Intent(
            Intent.ACTION_VIEW,
            Uri.parse("market://details?id=${ShizukuManager.SHIZUKU_PACKAGE}"),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val web = Intent(
            Intent.ACTION_VIEW,
            Uri.parse("https://play.google.com/store/apps/details?id=${ShizukuManager.SHIZUKU_PACKAGE}"),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(market)
        } catch (_: ActivityNotFoundException) {
            startSafely(web, "No browser available to open the store listing.")
        }
    }

    fun openDeveloperOptions() {
        val intent = Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            startSafely(
                Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                "Could not open developer options.",
            )
        }
    }

    private fun startSafely(intent: Intent, failureMessage: String) {
        try {
            context.startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            _uiState.update { it.copy(message = failureMessage) }
        } catch (throwable: Throwable) {
            _uiState.update {
                it.copy(message = throwable.message ?: failureMessage)
            }
        }
    }

    fun consumeMessage() = _uiState.update { it.copy(message = null) }

    /** Advances the onboarding stepper based on the live Shizuku state. */
    private fun guideStepFor(snapshot: ShizukuSnapshot, current: Int): Int = when {
        snapshot.ready -> 3
        snapshot.running -> 2
        snapshot.installed -> 1
        else -> maxOf(current, 0)
    }

    companion object {
        const val ADB_START_COMMAND =
            "adb shell sh /storage/emulated/0/Android/data/moe.shizuku.privileged.api/start.sh"

        fun factory(container: AppContainer): ViewModelProvider.Factory = viewModelFactory {
            initializer { ShizukuViewModel(container) }
        }
    }
}
