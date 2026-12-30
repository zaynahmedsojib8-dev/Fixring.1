package com.fixring.ffsensipro.data.repo

import com.fixring.ffsensipro.data.db.SensitivityProfileDao
import com.fixring.ffsensipro.data.db.SensitivityProfileEntity
import com.fixring.ffsensipro.domain.SensitivityField
import com.fixring.ffsensipro.domain.SensitivityValues
import com.fixring.ffsensipro.domain.StarterPresets
import kotlinx.coroutines.flow.Flow

/**
 * Room backed profile store. Every mutation is a real database write — no in-memory fakes.
 *
 * Invariant maintained here: exactly one profile is active whenever the table is non-empty.
 */
class ProfileRepository(private val dao: SensitivityProfileDao) {

    fun observeProfiles(): Flow<List<SensitivityProfileEntity>> = dao.observeAll()

    fun observeActiveProfile(): Flow<SensitivityProfileEntity?> = dao.observeActive()

    suspend fun ensureSeeded() {
        if (dao.count() == 0) {
            val starter = StarterPresets.balanced
            val id = dao.insert(starter.toEntity("Starter · Balanced", active = true))
            dao.activate(id)
            return
        }
        if (dao.activeOnce() == null) {
            dao.allOnce().firstOrNull()?.let { dao.activate(it.id) }
        }
    }

    suspend fun create(
        name: String,
        values: SensitivityValues,
        notes: String = "",
    ): Long = dao.insert(values.toEntity(name = name.trim().ifBlank { "Untitled profile" }, notes = notes))

    suspend fun update(profile: SensitivityProfileEntity) {
        dao.update(profile.copy(updatedAt = System.currentTimeMillis()))
    }

    suspend fun duplicate(profile: SensitivityProfileEntity): Long = dao.insert(
        profile.copy(
            id = 0L,
            name = "${profile.name} copy",
            isActive = false,
            createdAt = System.currentTimeMillis(),
            updatedAt = System.currentTimeMillis(),
        ),
    )

    /** Deletes a profile and guarantees an active profile still exists afterwards. */
    suspend fun delete(id: Long) {
        dao.deleteById(id)
        if (dao.activeOnce() == null) {
            dao.allOnce().firstOrNull()?.let { dao.activate(it.id) }
        }
    }

    suspend fun activate(id: Long) = dao.activate(id)

    suspend fun byId(id: Long): SensitivityProfileEntity? = dao.byId(id)
}

internal fun SensitivityValues.toEntity(
    name: String,
    notes: String = "",
    active: Boolean = false,
): SensitivityProfileEntity = SensitivityProfileEntity(
    name = name,
    general = general,
    redDot = redDot,
    scope2x = scope2x,
    scope4x = scope4x,
    sniper = sniper,
    freeLook = freeLook,
    notes = notes,
    isActive = active,
    createdAt = System.currentTimeMillis(),
    updatedAt = System.currentTimeMillis(),
)

internal fun SensitivityProfileEntity.toValues(): SensitivityValues = SensitivityValues(
    general = general,
    redDot = redDot,
    scope2x = scope2x,
    scope4x = scope4x,
    sniper = sniper,
    freeLook = freeLook,
)

/** Field -> value map used by the editor. */
fun SensitivityProfileEntity.fieldValues(): Map<SensitivityField, Int> = mapOf(
    SensitivityField.GENERAL to general,
    SensitivityField.RED_DOT to redDot,
    SensitivityField.SCOPE_2X to scope2x,
    SensitivityField.SCOPE_4X to scope4x,
    SensitivityField.SNIPER to sniper,
    SensitivityField.FREE_LOOK to freeLook,
)
