package com.fixring.ffsensipro.ui.screens.sensitivity

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.fixring.ffsensipro.AppContainer
import com.fixring.ffsensipro.data.db.SensitivityProfileEntity
import com.fixring.ffsensipro.data.repo.toValues
import com.fixring.ffsensipro.domain.SENSITIVITY_MAX
import com.fixring.ffsensipro.domain.SENSITIVITY_MIN
import com.fixring.ffsensipro.domain.SensitivityField
import com.fixring.ffsensipro.domain.SensitivityValues
import com.fixring.ffsensipro.domain.StarterPreset
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Editor working copy. `id == null` means "create new". */
data class ProfileDraft(
    val id: Long? = null,
    val name: String = "",
    val values: SensitivityValues = SensitivityValues(),
    val notes: String = "",
    val presetId: String? = null,
    val isActive: Boolean = false,
)

data class SensitivityUiState(
    val profiles: List<SensitivityProfileEntity> = emptyList(),
    val draft: ProfileDraft? = null,
    val busy: Boolean = false,
    val message: String? = null,
    val pendingDelete: SensitivityProfileEntity? = null,
    val nameError: String? = null,
)

class SensitivityViewModel(private val container: AppContainer) : ViewModel() {

    private val _uiState = MutableStateFlow(SensitivityUiState())
    val uiState: StateFlow<SensitivityUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch { runCatching { container.profileRepository.ensureSeeded() } }
        viewModelScope.launch {
            container.profileRepository.observeProfiles().collect { profiles ->
                _uiState.update { it.copy(profiles = profiles) }
            }
        }
    }

    // ---------------------------------------------------------------- Editor

    fun createNew() {
        _uiState.update {
            it.copy(
                draft = ProfileDraft(
                    name = "Profile ${it.profiles.size + 1}",
                    values = SensitivityValues(),
                ),
                nameError = null,
            )
        }
    }

    fun createFromPreset(preset: StarterPreset) {
        _uiState.update {
            it.copy(
                draft = ProfileDraft(
                    name = preset.name,
                    values = preset.values,
                    notes = preset.description,
                    presetId = preset.id,
                ),
                nameError = null,
            )
        }
    }

    fun editProfile(profile: SensitivityProfileEntity) {
        _uiState.update {
            it.copy(
                draft = ProfileDraft(
                    id = profile.id,
                    name = profile.name,
                    values = profile.toValues(),
                    notes = profile.notes,
                    isActive = profile.isActive,
                ),
                nameError = null,
            )
        }
    }

    fun dismissDraft() = _uiState.update { it.copy(draft = null, nameError = null) }

    fun updateDraftName(name: String) = _uiState.update { state ->
        state.copy(
            draft = state.draft?.copy(name = name.take(40)),
            nameError = null,
        )
    }

    fun updateDraftNotes(notes: String) = _uiState.update { state ->
        state.copy(draft = state.draft?.copy(notes = notes.take(240)))
    }

    fun updateDraftValue(field: SensitivityField, value: Int) = _uiState.update { state ->
        val draft = state.draft ?: return@update state
        state.copy(
            draft = draft.copy(
                values = draft.values.with(field, value.coerceIn(SENSITIVITY_MIN, SENSITIVITY_MAX)),
            ),
        )
    }

    fun applyPresetToDraft(preset: StarterPreset) = _uiState.update { state ->
        val draft = state.draft ?: return@update state
        state.copy(draft = draft.copy(values = preset.values, presetId = preset.id))
    }

    fun saveDraft() {
        val state = _uiState.value
        val draft = state.draft ?: return
        if (draft.name.isBlank()) {
            _uiState.update { it.copy(nameError = "Give the profile a name first.") }
            return
        }
        if (!draft.values.isValid()) {
            _uiState.update { it.copy(message = "Sensitivity values must stay between 0 and 100.") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(busy = true) }
            val message = if (draft.id == null) {
                val newId = container.profileRepository.create(
                    name = draft.name,
                    values = draft.values,
                    notes = draft.notes,
                )
                if (state.profiles.none { it.isActive }) {
                    container.profileRepository.activate(newId)
                }
                "Profile \"${draft.name.trim()}\" saved."
            } else {
                val existing = container.profileRepository.byId(draft.id)
                if (existing == null) {
                    "That profile no longer exists."
                } else {
                    container.profileRepository.update(
                        existing.copy(
                            name = draft.name.trim(),
                            general = draft.values.general,
                            redDot = draft.values.redDot,
                            scope2x = draft.values.scope2x,
                            scope4x = draft.values.scope4x,
                            sniper = draft.values.sniper,
                            freeLook = draft.values.freeLook,
                            notes = draft.notes,
                        ),
                    )
                    "Profile \"${draft.name.trim()}\" updated."
                }
            }
            _uiState.update { it.copy(busy = false, draft = null, message = message) }
        }
    }

    // ------------------------------------------------------------ List actions

    fun activate(profile: SensitivityProfileEntity) {
        viewModelScope.launch {
            container.profileRepository.activate(profile.id)
            _uiState.update { it.copy(message = "\"${profile.name}\" is now the active profile.") }
        }
    }

    fun duplicate(profile: SensitivityProfileEntity) {
        viewModelScope.launch {
            container.profileRepository.duplicate(profile)
            _uiState.update { it.copy(message = "Duplicated \"${profile.name}\".") }
        }
    }

    fun requestDelete(profile: SensitivityProfileEntity) =
        _uiState.update { it.copy(pendingDelete = profile) }

    fun cancelDelete() = _uiState.update { it.copy(pendingDelete = null) }

    fun confirmDelete() {
        val target = _uiState.value.pendingDelete ?: return
        viewModelScope.launch {
            container.profileRepository.delete(target.id)
            _uiState.update {
                it.copy(pendingDelete = null, message = "Deleted \"${target.name}\".")
            }
        }
    }

    /** Shows a one-off snackbar (used by copy / share actions in the screen). */
    fun notify(message: String) = _uiState.update { it.copy(message = message) }

    fun consumeMessage() = _uiState.update { it.copy(message = null) }

    companion object {
        fun factory(container: AppContainer): ViewModelProvider.Factory = viewModelFactory {
            initializer { SensitivityViewModel(container) }
        }
    }
}
