package com.fixring.ffsensipro.data.prefs

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.fixring.ffsensipro.domain.AimDrillResult
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.preferenceStore: DataStore<Preferences> by preferencesDataStore(
    name = "ff_sensi_prefs",
)

/** User facing preference snapshot (DataStore backed, survives process death). */
data class UserSettings(
    val confirmBeforeApply: Boolean = true,
    val hapticsEnabled: Boolean = true,
    val safetyAcknowledged: Boolean = false,
    val lastBackupAt: Long = 0L,
    val lastOptimizerRefreshAt: Long = 0L,
)

class UserPreferences(private val context: Context) {

    /** Last [DRILL_HISTORY_LIMIT] aim-drill sessions, newest first. */
    val drillHistory: Flow<List<AimDrillResult>> = context.preferenceStore.data.map { prefs ->
        prefs[KEY_DRILLS].orEmpty()
            .lineSequence()
            .mapNotNull { AimDrillResult.decode(it) }
            .sortedByDescending { it.timestamp }
            .toList()
    }

    val settings: Flow<UserSettings> = context.preferenceStore.data.map { prefs ->
        UserSettings(
            confirmBeforeApply = prefs[KEY_CONFIRM] ?: true,
            hapticsEnabled = prefs[KEY_HAPTICS] ?: true,
            safetyAcknowledged = prefs[KEY_SAFETY] ?: false,
            lastBackupAt = prefs[KEY_LAST_BACKUP] ?: 0L,
            lastOptimizerRefreshAt = prefs[KEY_LAST_REFRESH] ?: 0L,
        )
    }

    suspend fun setConfirmBeforeApply(enabled: Boolean) {
        context.preferenceStore.edit { it[KEY_CONFIRM] = enabled }
    }

    suspend fun setHapticsEnabled(enabled: Boolean) {
        context.preferenceStore.edit { it[KEY_HAPTICS] = enabled }
    }

    suspend fun acknowledgeSafety() {
        context.preferenceStore.edit { it[KEY_SAFETY] = true }
    }

    suspend fun markBackupTaken(timestamp: Long = System.currentTimeMillis()) {
        context.preferenceStore.edit { it[KEY_LAST_BACKUP] = timestamp }
    }

    suspend fun markOptimizerRefreshed(timestamp: Long = System.currentTimeMillis()) {
        context.preferenceStore.edit { it[KEY_LAST_REFRESH] = timestamp }
    }

    /** Appends a drill session, keeping only the newest [DRILL_HISTORY_LIMIT] entries. */
    suspend fun appendDrillResult(result: AimDrillResult) {
        context.preferenceStore.edit { prefs ->
            val existing = prefs[KEY_DRILLS].orEmpty()
                .lineSequence()
                .filter { it.isNotBlank() }
                .toList()
            val updated = (listOf(result.encode()) + existing).take(DRILL_HISTORY_LIMIT)
            prefs[KEY_DRILLS] = updated.joinToString("\n")
        }
    }

    suspend fun clearDrillHistory() {
        context.preferenceStore.edit { it.remove(KEY_DRILLS) }
    }

    private companion object {
        val KEY_CONFIRM = booleanPreferencesKey("confirm_before_apply")
        val KEY_HAPTICS = booleanPreferencesKey("haptics_enabled")
        val KEY_SAFETY = booleanPreferencesKey("safety_acknowledged")
        val KEY_LAST_BACKUP = longPreferencesKey("last_backup_at")
        val KEY_LAST_REFRESH = longPreferencesKey("last_optimizer_refresh_at")
        val KEY_DRILLS = stringPreferencesKey("aim_drill_history")
        const val DRILL_HISTORY_LIMIT = 20
    }
}
