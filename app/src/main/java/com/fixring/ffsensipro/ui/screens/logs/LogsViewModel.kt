package com.fixring.ffsensipro.ui.screens.logs

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.fixring.ffsensipro.AppContainer
import com.fixring.ffsensipro.data.db.ExecutionLogEntity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class LogsUiState(
    val logs: List<ExecutionLogEntity> = emptyList(),
    val loading: Boolean = true,
    val pendingClear: Boolean = false,
)

class LogsViewModel(private val container: AppContainer) : ViewModel() {

    private val _uiState = MutableStateFlow(LogsUiState())
    val uiState: StateFlow<LogsUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            container.logRepository.observeRecent(300).collect { logs ->
                _uiState.update { it.copy(logs = logs, loading = false) }
            }
        }
    }

    fun requestClear() = _uiState.update { it.copy(pendingClear = true) }

    fun cancelClear() = _uiState.update { it.copy(pendingClear = false) }

    fun confirmClear() {
        viewModelScope.launch {
            container.logRepository.clear()
            _uiState.update { it.copy(pendingClear = false) }
        }
    }

    companion object {
        fun factory(container: AppContainer): ViewModelProvider.Factory = viewModelFactory {
            initializer { LogsViewModel(container) }
        }
    }
}
