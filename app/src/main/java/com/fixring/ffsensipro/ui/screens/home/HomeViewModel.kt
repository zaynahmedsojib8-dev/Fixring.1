package com.fixring.ffsensipro.ui.screens.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.fixring.ffsensipro.AppContainer
import com.fixring.ffsensipro.core.device.DeviceInfo
import com.fixring.ffsensipro.core.game.GameTarget
import com.fixring.ffsensipro.core.game.LaunchOutcome
import com.fixring.ffsensipro.core.settings.OperationResult
import com.fixring.ffsensipro.core.settings.SettingControl
import com.fixring.ffsensipro.core.settings.SettingRegistry
import com.fixring.ffsensipro.core.shizuku.ShizukuEvent
import com.fixring.ffsensipro.core.shizuku.ShizukuSnapshot
import com.fixring.ffsensipro.data.db.SensitivityProfileEntity
import com.fixring.ffsensipro.data.prefs.UserSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class HomeUiState(
    val deviceInfo: DeviceInfo? = null,
    val shizuku: ShizukuSnapshot = ShizukuSnapshot(),
    val activeProfile: SensitivityProfileEntity? = null,
    val profileCount: Int = 0,
    val backupCount: Int = 0,
    val commandCount: Int = 0,
    val preferences: UserSettings = UserSettings(),
    val busyLabel: String? = null,
    val result: OperationResult? = null,
    val message: String? = null,
    val games: List<GameTarget> = emptyList(),
    val matchPlan: List<MatchReadyStep>? = null,
    val matchBusy: Boolean = false,
    val matchStatus: String? = null,
)

/**
 * One reversible command that "Match ready" will run before opening the game.
 * The user sees every command in the confirmation dialog before anything executes.
 */
data class MatchReadyStep(
    val controlId: String,
    val title: String,
    val value: String,
    val command: String,
    val beforePretty: String,
)

class HomeViewModel(private val container: AppContainer) : ViewModel() {

    private val _uiState = MutableStateFlow(HomeUiState())
    val uiState: StateFlow<HomeUiState> = _uiState.asStateFlow()

    init {
        observeState()
        viewModelScope.launch { runCatching { container.profileRepository.ensureSeeded() } }
        refreshDeviceInfo()
        refreshGames()

        viewModelScope.launch {
            container.shizukuManager.events.collect { event ->
                when (event) {
                    is ShizukuEvent.PermissionGranted ->
                        _uiState.update { it.copy(message = "Shizuku permission granted.") }
                    is ShizukuEvent.PermissionDenied ->
                        _uiState.update { it.copy(message = "Shizuku permission was denied.") }
                    is ShizukuEvent.ServiceConnected ->
                        _uiState.update { it.copy(message = "Shizuku service connected.") }
                    is ShizukuEvent.ServiceDisconnected ->
                        _uiState.update { it.copy(message = "Shizuku service disconnected.") }
                    is ShizukuEvent.Failure ->
                        _uiState.update { it.copy(message = event.message) }
                }
            }
        }
    }

    private fun observeState() {
        val counts = combine(
            container.backupRepository.observeCount(),
            container.logRepository.observeCount(),
        ) { backups, commands -> backups to commands }

        viewModelScope.launch {
            combine(
                container.shizukuManager.state,
                container.profileRepository.observeActiveProfile(),
                container.profileRepository.observeProfiles(),
                counts,
                container.preferences.settings,
            ) { shizuku, active, profiles, countPair, prefs ->
                _uiState.update {
                    it.copy(
                        shizuku = shizuku,
                        activeProfile = active,
                        profileCount = profiles.size,
                        backupCount = countPair.first,
                        commandCount = countPair.second,
                        preferences = prefs,
                    )
                }
            }.collect { }
        }
    }

    fun refreshDeviceInfo() {
        viewModelScope.launch(Dispatchers.Default) {
            val info = runCatching { container.deviceInfoProvider.snapshot() }.getOrNull()
            _uiState.update { it.copy(deviceInfo = info) }
        }
    }

    fun refreshAll() {
        container.shizukuManager.refresh()
        refreshDeviceInfo()
    }

    fun requestShizukuPermission() {
        container.shizukuManager.requestPermission()
    }

    fun backupCurrentSettings() {
        if (_uiState.value.busyLabel != null) return
        viewModelScope.launch {
            _uiState.update { it.copy(busyLabel = "Backing up current settings…") }
            val readings = container.settingsController.backupCurrentSettings(SettingRegistry.all)
            val captured = readings.count { it.error == null && it.supported }
            container.preferences.markBackupTaken()
            _uiState.update {
                it.copy(
                    busyLabel = null,
                    message = "Backup captured $captured supported setting${if (captured == 1) "" else "s"}.",
                )
            }
        }
    }

    fun restoreAll() {
        if (_uiState.value.busyLabel != null) return
        viewModelScope.launch {
            _uiState.update { it.copy(busyLabel = "Restoring previous values…") }
            val result = container.settingsController.restoreAll()
            _uiState.update {
                it.copy(
                    busyLabel = null,
                    message = result.message,
                    result = result.results.firstOrNull { !it.success },
                )
            }
        }
    }

    // ------------------------------------------------------------- Game launch

    fun refreshGames() {
        viewModelScope.launch(Dispatchers.Default) {
            val games = runCatching { container.gameLauncher.installedTargets() }
                .getOrDefault(emptyList())
            _uiState.update { it.copy(games = games) }
        }
    }

    fun openStoreForGame() {
        val target = container.gameLauncher.installedTargets().firstOrNull()
            ?: com.fixring.ffsensipro.core.game.GameLauncher.KNOWN_GAMES.first()
        container.gameLauncher.openStoreListing(target)
        _uiState.update { it.copy(message = "Opening the Play Store listing for ${target.label}.") }
    }

    /**
     * Builds the "match ready" plan: reduce animation work and request the panel's peak
     * refresh rate — only for controls this device actually supports, and only when the value
     * would really change. Nothing runs until the user confirms the exact commands.
     */
    fun requestMatchReady() {
        if (_uiState.value.matchBusy) return
        val game = _uiState.value.games.firstOrNull()
        if (game == null) {
            _uiState.update { it.copy(message = "Free Fire is not installed on this device.") }
            return
        }
        if (!_uiState.value.shizuku.ready) {
            launchGame(game.packageName)
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(matchBusy = true, matchStatus = "Reading current values…") }
            val device = _uiState.value.deviceInfo
                ?: runCatching { container.deviceInfoProvider.snapshot() }.getOrNull()
            val plan = runCatching { buildMatchReadyPlan(device) }.getOrDefault(emptyList())
            _uiState.update {
                it.copy(matchBusy = false, matchStatus = null, matchPlan = plan.takeIf { p -> p.isNotEmpty() })
            }
            if (plan.isEmpty()) {
                _uiState.update {
                    it.copy(message = "Nothing to tune — your system is already set up. Opening the game.")
                }
                launchGame(game.packageName)
            }
        }
    }

    private suspend fun buildMatchReadyPlan(device: DeviceInfo?): List<MatchReadyStep> {
        val steps = mutableListOf<MatchReadyStep>()

        val animationControls = listOf(
            "touch.window_animation_scale",
            "touch.transition_animation_scale",
            "touch.animator_duration_scale",
        ).mapNotNull { SettingRegistry.byId(it) }

        animationControls.forEach { control ->
            val reading = container.settingsController.read(control)
            if (reading.error != null || !reading.supported) return@forEach
            val current = reading.raw?.toFloatOrNull()
            if (current == null || current > 0.5f) {
                steps += MatchReadyStep(
                    controlId = control.id,
                    title = control.title,
                    value = "0.5",
                    command = control.applyCommand("0.5"),
                    beforePretty = reading.pretty,
                )
            }
        }

        val peakControl: SettingControl? = SettingRegistry.byId("display.peak_refresh_rate")
        val panelMax = device?.supportedRefreshRates?.maxOrNull()
        if (peakControl != null && panelMax != null && panelMax > 0) {
            val reading = container.settingsController.read(peakControl)
            val current = reading.raw?.toFloatOrNull() ?: device.refreshRateHz
            if (reading.error == null && reading.supported && current < panelMax - 1f) {
                val value = panelMax.toInt().toString()
                steps += MatchReadyStep(
                    controlId = peakControl.id,
                    title = peakControl.title,
                    value = value,
                    command = peakControl.applyCommand(value),
                    beforePretty = reading.pretty,
                )
            }
        }

        return steps
    }

    fun confirmMatchPlan() {
        val plan = _uiState.value.matchPlan ?: return
        val game = _uiState.value.games.firstOrNull()
        viewModelScope.launch {
            _uiState.update {
                it.copy(matchPlan = null, matchBusy = true, matchStatus = "Applying 0/${plan.size}…")
            }
            var applied = 0
            for ((position, step) in plan.withIndex()) {
                val control = SettingRegistry.byId(step.controlId) ?: continue
                _uiState.update {
                    it.copy(matchStatus = "Applying ${position + 1}/${plan.size}: ${step.title}…")
                }
                val result = container.settingsController.apply(
                    control = control,
                    value = step.value,
                    reason = "Match ready",
                )
                if (result.success) applied += 1
            }
            _uiState.update {
                it.copy(
                    matchBusy = false,
                    matchStatus = null,
                    message = "$applied of ${plan.size} tweak(s) applied and logged.",
                )
            }
            refreshDeviceInfo()
            if (game != null) launchGame(game.packageName)
        }
    }

    fun cancelMatchPlan() = _uiState.update { it.copy(matchPlan = null) }

    fun launchGame(packageName: String? = null) {
        val target = packageName ?: _uiState.value.games.firstOrNull()?.packageName
        if (target == null) {
            _uiState.update { it.copy(message = "Free Fire is not installed on this device.") }
            return
        }
        when (val outcome = container.gameLauncher.launch(target)) {
            is LaunchOutcome.Launched ->
                _uiState.update { it.copy(message = "Opening ${outcome.label}…") }
            is LaunchOutcome.NotInstalled ->
                _uiState.update { it.copy(message = "${outcome.label} is not installed.") }
            is LaunchOutcome.Failed ->
                _uiState.update { it.copy(message = outcome.message) }
        }
    }

    fun consumeMessage() = _uiState.update { it.copy(message = null) }

    fun consumeResult() = _uiState.update { it.copy(result = null) }

    companion object {
        fun factory(container: AppContainer): ViewModelProvider.Factory = viewModelFactory {
            initializer { HomeViewModel(container) }
        }
    }
}
