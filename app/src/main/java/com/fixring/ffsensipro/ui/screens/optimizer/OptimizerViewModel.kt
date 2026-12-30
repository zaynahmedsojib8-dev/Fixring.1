package com.fixring.ffsensipro.ui.screens.optimizer

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.fixring.ffsensipro.AppContainer
import com.fixring.ffsensipro.core.device.DeviceInfo
import com.fixring.ffsensipro.core.settings.BulkResult
import com.fixring.ffsensipro.core.settings.ControlReading
import com.fixring.ffsensipro.core.settings.OperationResult
import com.fixring.ffsensipro.core.settings.SettingControl
import com.fixring.ffsensipro.core.settings.SettingRegistry
import com.fixring.ffsensipro.domain.FpsReadiness
import com.fixring.ffsensipro.core.shizuku.ShizukuSnapshot
import com.fixring.ffsensipro.data.db.SettingBackupEntity
import com.fixring.ffsensipro.data.prefs.UserSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

enum class OptimizerTab(val label: String) { TOUCH("Touch"), DISPLAY("Display"), PERFORMANCE("Performance") }

sealed interface PendingAction {
    data class Apply(val controlId: String, val value: String) : PendingAction
    data class Restore(val controlId: String) : PendingAction
    data object RestoreAll : PendingAction
    data object BackupAll : PendingAction
    data object ResetAll : PendingAction

    /** Re-applies every remembered value in one pass, skipping anything already matching. */
    data object ReapplySaved : PendingAction
}

data class OptimizerUiState(
    val tab: OptimizerTab = OptimizerTab.TOUCH,
    val readings: Map<String, ControlReading> = emptyMap(),
    val drafts: Map<String, String> = emptyMap(),
    val backups: Map<String, SettingBackupEntity> = emptyMap(),
    val loading: Boolean = false,
    val busyControlId: String? = null,
    val bulkBusy: Boolean = false,
    val shizuku: ShizukuSnapshot = ShizukuSnapshot(),
    val deviceInfo: DeviceInfo? = null,
    val preferences: UserSettings = UserSettings(),
    val pendingAction: PendingAction? = null,
    val lastResult: OperationResult? = null,
    val message: String? = null,
    val error: String? = null,
    val lastReadingAt: Long = 0L,
    val readiness: FpsReadiness? = null,
    val readinessBusy: Boolean = false,
    /** Value the user last applied for each control (DataStore backed, survives restarts). */
    val savedValues: Map<String, String> = emptyMap(),
) {

class OptimizerViewModel(private val container: AppContainer) : ViewModel() {

    private val _uiState = MutableStateFlow(OptimizerUiState())
    val uiState: StateFlow<OptimizerUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            container.shizukuManager.state.collect { snapshot ->
                _uiState.update { it.copy(shizuku = snapshot) }
                if (snapshot.ready && _uiState.value.readings.isEmpty()) refresh()
            }
        }
        viewModelScope.launch {
            container.backupRepository.observeAll().collect { rows ->
                _uiState.update { it.copy(backups = rows.associateBy { row -> row.controlId }) }
            }
        }
        viewModelScope.launch {
            container.preferences.appliedValues.collect { saved ->
                _uiState.update { it.copy(savedValues = saved) }
            }
        }
        viewModelScope.launch {
            container.preferences.settings.collect { prefs ->
                _uiState.update { it.copy(preferences = prefs) }
            }
        }
        refresh()
    }

    fun selectTab(tab: OptimizerTab) = _uiState.update { it.copy(tab = tab) }

    fun refresh() {
        viewModelScope.launch {
            _uiState.update { it.copy(loading = true, error = null) }
            val snapshot = container.shizukuManager.awaitRefresh()
            if (!snapshot.ready) {
                _uiState.update {
                    it.copy(
                        loading = false,
                        shizuku = snapshot,
                        error = when {
                            !snapshot.installed -> "Shizuku is not installed on this device."
                            !snapshot.running -> "Shizuku service is not running."
                            else -> "Shizuku permission is not granted for FF SENSI PRO."
                        },
                    )
                }
                return@launch
            }

            val readings = withContext(Dispatchers.IO) {
                container.settingsController.readAll(SettingRegistry.all)
            }
            val deviceInfo = runCatching { container.deviceInfoProvider.snapshot() }.getOrNull()
            container.preferences.markOptimizerRefreshed()

            _uiState.update { state ->
                val stillValidDrafts = state.drafts.filterKeys { id ->
                    readings.firstOrNull { it.controlId == id }?.let { reading ->
                        reading.error == null && reading.supported
                    } ?: false
                }
                state.copy(
                    loading = false,
                    readings = readings.associateBy { it.controlId },
                    drafts = stillValidDrafts,
                    deviceInfo = deviceInfo,
                    error = null,
                    lastReadingAt = System.currentTimeMillis(),
                )
            }
        }
    }

    fun setDraft(controlId: String, value: String) = _uiState.update { state ->
        state.copy(drafts = state.drafts + (controlId to value))
    }

    /** The value the Apply button will use: user draft, else current value, else the proposal. */
    fun effectiveValue(control: SettingControl): String {
        val state = _uiState.value
        return state.drafts[control.id]
            ?: state.savedValues[control.id]
            ?: state.readings[control.id]?.raw
            ?: control.proposedValue.ifBlank { control.suggestedValues.firstOrNull().orEmpty() }
    }

    /** True when the device is currently at the value the user saved for this control. */
    fun savedValueIsActive(control: SettingControl): Boolean {
        val state = _uiState.value
        val saved = state.savedValues[control.id] ?: return false
        val reading = state.readings[control.id] ?: return false
        return control.valuesMatch(reading.raw, saved)
    }

    // ------------------------------------------------------------- Guarded ops

    fun requestApply(control: SettingControl) {
        val value = effectiveValue(control).trim()
        if (value.isEmpty()) {
            _uiState.update { it.copy(message = "Pick a value for ${control.title} first.") }
            return
        }
        if (!control.isValidValue(value)) {
            _uiState.update {
                it.copy(message = "\"$value\" is not a valid value for ${control.title}.")
            }
            return
        }
        if (!_uiState.value.shizuku.ready) {
            _uiState.update { it.copy(message = "Connect Shizuku before changing settings.") }
            return
        }
        if (_uiState.value.preferences.confirmBeforeApply) {
            _uiState.update { it.copy(pendingAction = PendingAction.Apply(control.id, value)) }
        } else {
            performApply(control, value)
        }
    }

    private fun performApply(control: SettingControl, value: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(busyControlId = control.id) }
            val result = container.settingsController.apply(
                control = control,
                value = value,
                reason = "Applied from Optimizer",
            )
            _uiState.update { state ->
                state.copy(
                    busyControlId = null,
                    lastResult = result,
                    drafts = state.drafts - control.id,
                )
            }
            val updated = container.settingsController.read(control)
            _uiState.update { state ->
                state.copy(
                    readings = state.readings + (control.id to updated),
                    deviceInfo = runCatching { container.deviceInfoProvider.snapshot() }.getOrNull()
                        ?: state.deviceInfo,
                )
            }
        }
    }

    fun requestRestore(control: SettingControl) {
        if (!_uiState.value.shizuku.ready) {
            _uiState.update { it.copy(message = "Connect Shizuku before restoring settings.") }
            return
        }
        if (_uiState.value.preferences.confirmBeforeApply) {
            _uiState.update { it.copy(pendingAction = PendingAction.Restore(control.id)) }
        } else {
            performRestore(control)
        }
    }

    private fun performRestore(control: SettingControl) {
        viewModelScope.launch {
            _uiState.update { it.copy(busyControlId = control.id) }
            val result = container.settingsController.restore(control.id)
            val updated = container.settingsController.read(control)
            _uiState.update { state ->
                state.copy(
                    busyControlId = null,
                    lastResult = result,
                    readings = state.readings + (control.id to updated),
                    drafts = state.drafts - control.id,
                )
            }
        }
    }

    fun requestBulk(action: PendingAction) {
        if (!_uiState.value.shizuku.ready) {
            _uiState.update { it.copy(message = "Connect Shizuku first.") }
            return
        }
        if (_uiState.value.preferences.confirmBeforeApply) {
            _uiState.update { it.copy(pendingAction = action) }
        } else {
            performBulk(action)
        }
    }

    fun confirmPending() {
        val action = _uiState.value.pendingAction ?: return
        _uiState.update { it.copy(pendingAction = null) }
        when (action) {
            is PendingAction.Apply -> {
                val control = SettingRegistry.byId(action.controlId) ?: return
                performApply(control, action.value)
            }
            is PendingAction.Restore -> {
                val control = SettingRegistry.byId(action.controlId) ?: return
                performRestore(control)
            }
            else -> performBulk(action)
        }
    }

    fun cancelPending() = _uiState.update { it.copy(pendingAction = null) }

    private fun performBulk(action: PendingAction) {
        viewModelScope.launch {
            _uiState.update { it.copy(bulkBusy = true) }
            when (action) {
                PendingAction.BackupAll -> {
                    val readings = withContext(Dispatchers.IO) {
                        container.settingsController.backupCurrentSettings(SettingRegistry.all)
                    }
                    container.preferences.markBackupTaken()
                    val count = readings.count { it.error == null && it.supported }
                    _uiState.update {
                        it.copy(
                            bulkBusy = false,
                            message = "Backup captured $count supported setting${if (count == 1) "" else "s"}.",
                        )
                    }
                }
                PendingAction.RestoreAll -> {
                    val result = withContext(Dispatchers.IO) {
                        container.settingsController.restoreAll()
                    }
                    refresh()
                    _uiState.update {
                        it.copy(bulkBusy = false, message = result.message, lastResult = result.results.firstOrNull { r -> !r.success })
                    }
                }
                PendingAction.ResetAll -> {
                    val result: BulkResult = withContext(Dispatchers.IO) {
                        container.settingsController.resetAllToStock()
                    }
                    refresh()
                    _uiState.update {
                        it.copy(bulkBusy = false, message = result.message)
                    }
                }
                PendingAction.ReapplySaved -> {
                    val saved = _uiState.value.savedValues
                    val applied = mutableListOf<String>()
                    val skipped = mutableListOf<String>()
                    val failed = mutableListOf<String>()
                    for ((controlId, value) in saved) {
                        val control = SettingRegistry.byId(controlId)
                        if (control == null || !control.isValidValue(value)) {
                            skipped += controlId
                            continue
                        }
                        val reading = _uiState.value.readings[controlId]
                        if (reading != null && reading.error == null &&
                            control.valuesMatch(reading.raw, value)
                        ) {
                            skipped += control.title
                            continue
                        }
                        val result = container.settingsController.apply(
                            control = control,
                            value = value,
                            reason = "Re-applied saved setup",
                        )
                        if (result.success) applied += control.title else failed += control.title
                    }
                    val updated = withContext(Dispatchers.IO) {
                        container.settingsController.readAll(SettingRegistry.all)
                    }
                    _uiState.update { state ->
                        state.copy(
                            bulkBusy = false,
                            readings = updated.associateBy { it.controlId },
                            message = buildString {
                                append("Saved setup: ${applied.size} applied")
                                if (skipped.isNotEmpty()) append(", ${skipped.size} already correct")
                                if (failed.isNotEmpty()) append(", ${failed.size} failed")
                                append(".")
                            },
                        )
                    }
                }
                else -> _uiState.update { it.copy(bulkBusy = false) }
            }
        }
    }

    /** Runs the honest FPS readiness audit against real platform data. */
    fun runReadinessCheck() {
        viewModelScope.launch {
            _uiState.update { it.copy(readinessBusy = true) }
            val readings = _uiState.value.readings
            val measured = runCatching {
                container.fpsReadinessAuditor.measureRefreshRateHz()
            }.getOrDefault(0)
            val report = withContext(Dispatchers.Default) {
                runCatching {
                    container.fpsReadinessAuditor.audit(readings, measuredHz = measured)
                }.getOrNull()
            }
            _uiState.update {
                it.copy(
                    readinessBusy = false,
                    readiness = report,
                    message = if (report == null) "Could not read device telemetry." else it.message,
                )
            }
        }
    }

    fun consumeMessage() = _uiState.update { it.copy(message = null) }

    fun consumeResult() = _uiState.update { it.copy(lastResult = null) }

    fun requestShizukuPermission() {
        container.shizukuManager.requestPermission()
    }

    companion object {
        fun factory(container: AppContainer): ViewModelProvider.Factory = viewModelFactory {
            initializer { OptimizerViewModel(container) }
        }
    }
}
