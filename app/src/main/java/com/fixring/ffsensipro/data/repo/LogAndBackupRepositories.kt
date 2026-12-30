package com.fixring.ffsensipro.data.repo

import com.fixring.ffsensipro.data.db.ExecutionLogDao
import com.fixring.ffsensipro.data.db.ExecutionLogEntity
import com.fixring.ffsensipro.data.db.SettingBackupDao
import com.fixring.ffsensipro.data.db.SettingBackupEntity
import kotlinx.coroutines.flow.Flow

/** Append-only audit trail of every privileged command that ran. */
class ExecutionLogRepository(private val dao: ExecutionLogDao) {

    fun observeRecent(limit: Int = 200): Flow<List<ExecutionLogEntity>> = dao.observeRecent(limit)

    fun observeCount(): Flow<Int> = dao.observeCount()

    suspend fun record(
        controlId: String,
        title: String,
        command: String,
        previousValue: String?,
        newValue: String?,
        success: Boolean,
        message: String,
    ) {
        dao.insert(
            ExecutionLogEntity(
                controlId = controlId,
                title = title,
                command = command,
                previousValue = previousValue,
                newValue = newValue,
                success = success,
                message = message,
            ),
        )
    }

    suspend fun clear() = dao.clear()
}

/**
 * Stock-value vault.
 *
 * The first time a control is touched we capture what the device looked like *before* the
 * change (`originalRaw == null` means "the device was on its built-in default"). Restore then
 * replays exactly that state instead of guessing a "factory" value.
 */
class BackupRepository(private val dao: SettingBackupDao) {

    fun observeAll(): Flow<List<SettingBackupEntity>> = dao.observeAll()

    fun observeCount(): Flow<Int> = dao.observeCount()

    suspend fun all(): List<SettingBackupEntity> = dao.getAll()

    suspend fun byId(controlId: String): SettingBackupEntity? = dao.byId(controlId)

    /** Captures the pre-change state once; later applies only refresh `lastAppliedRaw`. */
    suspend fun capture(
        controlId: String,
        title: String,
        originalRaw: String?,
        appliedRaw: String?,
    ) {
        val now = System.currentTimeMillis()
        dao.insertIfAbsent(
            SettingBackupEntity(
                controlId = controlId,
                title = title,
                originalRaw = originalRaw,
                lastAppliedRaw = appliedRaw,
                capturedAt = now,
                updatedAt = now,
            ),
        )
        dao.byId(controlId)?.let { existing ->
            dao.update(existing.copy(lastAppliedRaw = appliedRaw, updatedAt = now))
        }
    }

    suspend fun remove(controlId: String) = dao.deleteById(controlId)

    suspend fun clear() = dao.clear()
}
