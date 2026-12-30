package com.fixring.ffsensipro.data.prefs

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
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

    private companion object {
        val KEY_CONFIRM = booleanPreferencesKey("confirm_before_apply")
        val KEY_HAPTICS = booleanPreferencesKey("haptics_enabled")
        val KEY_SAFETY = booleanPreferencesKey("safety_acknowledged")
        val KEY_LAST_BACKUP = longPreferencesKey("last_backup_at")
        val KEY_LAST_REFRESH = longPreferencesKey("last_optimizer_refresh_at")
    }
}
