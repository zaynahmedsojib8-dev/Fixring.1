package com.fixring.ffsensipro.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
abstract class SensitivityProfileDao {

    @Query("SELECT * FROM sensitivity_profiles ORDER BY isActive DESC, updatedAt DESC")
    abstract fun observeAll(): Flow<List<SensitivityProfileEntity>>

    @Query("SELECT * FROM sensitivity_profiles WHERE isActive = 1 ORDER BY updatedAt DESC LIMIT 1")
    abstract fun observeActive(): Flow<SensitivityProfileEntity?>

    @Query("SELECT * FROM sensitivity_profiles ORDER BY isActive DESC, updatedAt DESC")
    abstract suspend fun allOnce(): List<SensitivityProfileEntity>

    @Query("SELECT * FROM sensitivity_profiles WHERE isActive = 1 LIMIT 1")
    abstract suspend fun activeOnce(): SensitivityProfileEntity?

    @Query("SELECT * FROM sensitivity_profiles WHERE id = :id")
    abstract suspend fun byId(id: Long): SensitivityProfileEntity?

    @Query("SELECT COUNT(*) FROM sensitivity_profiles")
    abstract suspend fun count(): Int

    @Insert
    abstract suspend fun insert(profile: SensitivityProfileEntity): Long

    @Update
    abstract suspend fun update(profile: SensitivityProfileEntity)

    @Query("DELETE FROM sensitivity_profiles WHERE id = :id")
    abstract suspend fun deleteById(id: Long)

    @Query("UPDATE sensitivity_profiles SET isActive = 0")
    abstract suspend fun clearActiveFlags()

    @Query("UPDATE sensitivity_profiles SET isActive = 1, updatedAt = :timestamp WHERE id = :id")
    abstract suspend fun setActiveFlag(id: Long, timestamp: Long)

    @Transaction
    open suspend fun activate(id: Long) {
        clearActiveFlags()
        setActiveFlag(id, System.currentTimeMillis())
    }
}

@Dao
interface ExecutionLogDao {

    @Query("SELECT * FROM execution_logs ORDER BY timestamp DESC LIMIT :limit")
    fun observeRecent(limit: Int = 200): Flow<List<ExecutionLogEntity>>

    @Query("SELECT COUNT(*) FROM execution_logs")
    fun observeCount(): Flow<Int>

    @Insert
    suspend fun insert(log: ExecutionLogEntity)

    @Query("DELETE FROM execution_logs")
    suspend fun clear()
}

@Dao
interface SettingBackupDao {

    @Query("SELECT * FROM setting_backups ORDER BY capturedAt DESC")
    fun observeAll(): Flow<List<SettingBackupEntity>>

    @Query("SELECT * FROM setting_backups ORDER BY capturedAt DESC")
    suspend fun getAll(): List<SettingBackupEntity>

    @Query("SELECT * FROM setting_backups WHERE controlId = :controlId")
    suspend fun byId(controlId: String): SettingBackupEntity?

    @Query("SELECT COUNT(*) FROM setting_backups")
    fun observeCount(): Flow<Int>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertIfAbsent(backup: SettingBackupEntity)

    @Update
    suspend fun update(backup: SettingBackupEntity)

    @Query("DELETE FROM setting_backups WHERE controlId = :controlId")
    suspend fun deleteById(controlId: String)

    @Query("DELETE FROM setting_backups")
    suspend fun clear()
}
