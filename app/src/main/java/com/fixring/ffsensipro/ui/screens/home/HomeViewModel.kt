package com.fixring.ffsensipro.ui.screens.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.fixring.ffsensipro.AppContainer
import com.fixring.ffsensipro.core.device.DeviceInfo
import com.fixring.ffsensipro.core.settings.OperationResult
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
)

class HomeViewModel(private val container: AppContainer) : ViewModel() {

    private val _uiState = MutableStateFlow(HomeUiState())
    val uiState: StateFlow<HomeUiState> = _uiState.asStateFlow()

    init {
        observeState()
        viewModelScope.launch { runCatching { container.profileRepository.ensureSeeded() } }
        refreshDeviceInfo()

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

    fun consumeMessage() = _uiState.update { it.copy(message = null) }

    fun consumeResult() = _uiState.update { it.copy(result = null) }

    companion object {
        fun factory(container: AppContainer): ViewModelProvider.Factory = viewModelFactory {
            initializer { HomeViewModel(container) }
        }
    }
}
