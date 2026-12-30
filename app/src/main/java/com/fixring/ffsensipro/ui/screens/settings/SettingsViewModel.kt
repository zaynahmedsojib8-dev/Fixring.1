package com.fixring.ffsensipro.ui.screens.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.fixring.ffsensipro.AppContainer
import com.fixring.ffsensipro.core.device.DeviceInfo
import com.fixring.ffsensipro.core.settings.OperationResult
import com.fixring.ffsensipro.core.settings.SettingRegistry
import com.fixring.ffsensipro.core.shizuku.ShizukuSnapshot
import com.fixring.ffsensipro.data.db.SettingBackupEntity
import com.fixring.ffsensipro.data.prefs.UserSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

sealed interface SettingsAction {
    data object RestoreAll : SettingsAction
    data object ResetAll : SettingsAction
    data object ClearLogs : SettingsAction
    data object ClearBackups : SettingsAction
    data object BackupNow : SettingsAction
    data object ClearSavedValues : SettingsAction
    data class RestoreOne(val controlId: String) : SettingsAction
}

data class SettingsUiState(
    val preferences: UserSettings = UserSettings(),
    val backups: List<SettingBackupEntity> = emptyList(),
    val logCount: Int = 0,
    val shizuku: ShizukuSnapshot = ShizukuSnapshot(),
    val deviceInfo: DeviceInfo? = null,
    val busy: Boolean = false,
    val pending: SettingsAction? = null,
    val message: String? = null,
    val result: OperationResult? = null,
    /** How many controls have a remembered value on this phone. */
    val savedValueCount: Int = 0,
)

class SettingsViewModel(private val container: AppContainer) : ViewModel() {

    private val _uiState = MutableStateFlow(SettingsUiState())
    val uiState: StateFlow<SettingsUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            combine(
                container.preferences.settings,
                container.backupRepository.observeAll(),
                container.shizukuManager.state,
            ) { prefs, backups, shizuku ->
                Triple(prefs, backups, shizuku)
            }.collect { (prefs, backups, shizuku) ->
                _uiState.update {
                    it.copy(preferences = prefs, backups = backups, shizuku = shizuku)
                }
            }
        }
        viewModelScope.launch {
            container.logRepository.observeCount().collect { count ->
                _uiState.update { it.copy(logCount = count) }
            }
        }
        viewModelScope.launch {
            container.preferences.appliedValues.collect { saved ->
                _uiState.update { it.copy(savedValueCount = saved.size) }
            }
        }
        viewModelScope.launch(Dispatchers.Default) {
            val info = runCatching { container.deviceInfoProvider.snapshot() }.getOrNull()
            _uiState.update { it.copy(deviceInfo = info) }
        }
    }

    fun setConfirmBeforeApply(enabled: Boolean) {
        viewModelScope.launch { container.preferences.setConfirmBeforeApply(enabled) }
    }

    fun setHaptics(enabled: Boolean) {
        viewModelScope.launch { container.preferences.setHapticsEnabled(enabled) }
    }

    fun acknowledgeSafety() {
        viewModelScope.launch { container.preferences.acknowledgeSafety() }
    }

    fun request(action: SettingsAction) {
        // Housekeeping that only touches app data never needs Shizuku.
        val localOnly = action is SettingsAction.ClearLogs ||
            action is SettingsAction.ClearBackups ||
            action is SettingsAction.ClearSavedValues
        if (!localOnly && !_uiState.value.shizuku.ready) {
            _uiState.update {
                it.copy(message = "Connect Shizuku before running setting operations.")
            }
            return
        }
        _uiState.update { it.copy(pending = action) }
    }

    fun cancel() = _uiState.update { it.copy(pending = null) }

    fun confirm() {
        val action = _uiState.value.pending ?: return
        _uiState.update { it.copy(pending = null, busy = true) }
        viewModelScope.launch {
            val message: String = when (action) {
                SettingsAction.RestoreAll -> {
                    val result = withContext(Dispatchers.IO) {
                        container.settingsController.restoreAll()
                    }
                    _uiState.update { it.copy(result = result.results.firstOrNull { r -> !r.success }) }
                    result.message
                }
                SettingsAction.ResetAll -> {
                    val result = withContext(Dispatchers.IO) {
                        container.settingsController.resetAllToStock(SettingRegistry.all)
                    }
                    result.message
                }
                SettingsAction.ClearLogs -> {
                    withContext(Dispatchers.IO) { container.logRepository.clear() }
                    "Execution log cleared."
                }
                SettingsAction.ClearBackups -> {
                    withContext(Dispatchers.IO) { container.backupRepository.clear() }
                    "Backup vault cleared."
                }
                SettingsAction.ClearSavedValues -> {
                    container.preferences.clearAppliedValues()
                    "Saved setup forgotten. The values already written to the device are unchanged."
                }
                SettingsAction.BackupNow -> {
                    val readings = withContext(Dispatchers.IO) {
                        container.settingsController.backupCurrentSettings(SettingRegistry.all)
                    }
                    container.preferences.markBackupTaken()
                    val count = readings.count { it.error == null && it.supported }
                    "Captured $count supported setting${if (count == 1) "" else "s"}."
                }
                is SettingsAction.RestoreOne -> {
                    val result = withContext(Dispatchers.IO) {
                        container.settingsController.restore(action.controlId)
                    }
                    _uiState.update { it.copy(result = result) }
                    result.message
                }
            }
            _uiState.update { it.copy(busy = false, message = message) }
        }
    }

    fun consumeMessage() = _uiState.update { it.copy(message = null) }

    fun consumeResult() = _uiState.update { it.copy(result = null) }

    companion object {
        fun factory(container: AppContainer): ViewModelProvider.Factory = viewModelFactory {
            initializer { SettingsViewModel(container) }
        }
    }
}
