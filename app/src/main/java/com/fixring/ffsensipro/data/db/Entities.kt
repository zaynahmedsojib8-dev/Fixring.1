package com.fixring.ffsensipro.data.db

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * A saved Free Fire sensitivity profile.
 *
 * Values are 0…100 user preferences — recommendations the user tunes, never a claim about
 * gameplay outcome. There is no "auto headshot" data anywhere in this table by design.
 */
@Entity(tableName = "sensitivity_profiles")
data class SensitivityProfileEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val name: String,
    val general: Int = 60,
    val redDot: Int = 55,
    val scope2x: Int = 50,
    val scope4x: Int = 45,
    val sniper: Int = 35,
    val freeLook: Int = 65,
    val notes: String = "",
    val isActive: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

/** One auditable row per privileged operation that actually ran. */
@Entity(tableName = "execution_logs")
data class ExecutionLogEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val controlId: String,
    val title: String,
    val command: String,
    val previousValue: String?,
    val newValue: String?,
    val success: Boolean,
    val message: String,
    val timestamp: Long = System.currentTimeMillis(),
)

/**
 * The stock value captured the first time a control was modified.
 * [originalRaw] is `null` when the device was using its built-in default, which lets
 * restore replay `settings delete` / `wm … reset` exactly as needed.
 */
@Entity(tableName = "setting_backups")
data class SettingBackupEntity(
    @PrimaryKey val controlId: String,
    val title: String,
    val originalRaw: String?,
    val lastAppliedRaw: String?,
    val capturedAt: Long,
    val updatedAt: Long,
)
