package com.fixring.ffsensipro.ui.screens.trainer

import android.os.SystemClock
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.fixring.ffsensipro.AppContainer
import com.fixring.ffsensipro.domain.AimDrillResult
import com.fixring.ffsensipro.domain.AimDrillRules
import com.fixring.ffsensipro.domain.AimDrillSession
import com.fixring.ffsensipro.domain.AimTarget
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.random.Random

enum class DrillPhase { IDLE, RUNNING, SUMMARY }

data class TrainerUiState(
    val phase: DrillPhase = DrillPhase.IDLE,
    val index: Int = 0,
    val total: Int = AimDrillRules.TOTAL_TARGETS,
    val hits: Int = 0,
    val lastHit: Boolean? = null,
    val lastReactionMs: Int = 0,
    val targets: List<AimTarget> = emptyList(),
    val result: AimDrillResult? = null,
    val history: List<AimDrillResult> = emptyList(),
) {
    val current: AimTarget? get() = targets.getOrNull(index)
}

class AimTrainerViewModel(private val container: AppContainer) : ViewModel() {

    private val _uiState = MutableStateFlow(TrainerUiState())
    val uiState: StateFlow<TrainerUiState> = _uiState.asStateFlow()

    private var session: AimDrillSession? = null
    private var targetShownAt: Long = 0L

    init {
        viewModelScope.launch {
            container.preferences.drillHistory.collect { history ->
                _uiState.update { it.copy(history = history) }
            }
        }
    }

    fun start() {
        val targets = AimDrillRules.generateTargets(Random.Default)
        session = AimDrillSession(targets, aspect = 1f)
        targetShownAt = SystemClock.elapsedRealtime()
        _uiState.update {
            it.copy(
                phase = DrillPhase.RUNNING,
                targets = targets,
                index = 0,
                total = targets.size,
                hits = 0,
                lastHit = null,
                lastReactionMs = 0,
                result = null,
            )
        }
    }

    /** [x] and [y] are 0…1 inside the drill area. */
    fun onTap(x: Float, y: Float) {
        val active = session ?: return
        val reaction = (SystemClock.elapsedRealtime() - targetShownAt).toInt()
        val hit = active.registerTap(x, y, reaction)
        targetShownAt = SystemClock.elapsedRealtime()

        if (active.isFinished) {
            val result = active.result()
            _uiState.update {
                it.copy(
                    phase = DrillPhase.SUMMARY,
                    index = active.index,
                    hits = active.hits,
                    lastHit = hit,
                    lastReactionMs = reaction,
                    result = result,
                )
            }
            viewModelScope.launch { container.preferences.appendDrillResult(result) }
        } else {
            _uiState.update {
                it.copy(
                    index = active.index,
                    hits = active.hits,
                    lastHit = hit,
                    lastReactionMs = reaction,
                )
            }
        }
    }

    fun reset() {
        session = null
        _uiState.update {
            it.copy(phase = DrillPhase.IDLE, result = null, lastHit = null, index = 0, hits = 0)
        }
    }

    fun clearHistory() {
        viewModelScope.launch { container.preferences.clearDrillHistory() }
    }

    companion object {
        fun factory(container: AppContainer): ViewModelProvider.Factory = viewModelFactory {
            initializer { AimTrainerViewModel(container) }
        }
    }
}
