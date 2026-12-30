package com.fixring.ffsensipro.core.settings

import com.fixring.ffsensipro.core.shell.ShellExecutor
import com.fixring.ffsensipro.core.shell.ShellResult
import com.fixring.ffsensipro.data.prefs.UserPreferences
import com.fixring.ffsensipro.data.repo.BackupRepository
import com.fixring.ffsensipro.data.repo.ExecutionLogRepository

/** Outcome of one apply / restore operation, ready to be rendered in a dialog or snackbar. */
data class OperationResult(
    val success: Boolean,
    val controlId: String,
    val title: String,
    val command: String,
    val beforePretty: String,
    val afterPretty: String,
    val message: String,
    val warning: String? = null,
)

/** Aggregate outcome of a restore-all / reset-all pass. */
data class BulkResult(
    val results: List<OperationResult>,
    val failures: Int,
    val message: String,
) {
    val successCount: Int get() = results.size - failures
}

/**
 * The only class in the app that is allowed to change device settings.
 *
 * Safety contract:
 *  1. Reads first, so we always know the before value.
 *  2. Validates the requested value through [SettingControl.isValidValue] — the UI cannot
 *     inject shell text, only values the control accepts.
 *  3. Captures the pre-change state into the backup vault before writing.
 *  4. Writes, then reads back and verifies; a silent OEM ignore is surfaced as a warning.
 *  5. Logs the command, its previous value and the result.
 */
class SystemSettingsController(
    private val shell: ShellExecutor,
    private val backups: BackupRepository,
    private val logs: ExecutionLogRepository,
    private val preferences: UserPreferences? = null,
) {

    suspend fun read(control: SettingControl): ControlReading {
        val result = shell.execute(control.readCommand())
        if (!result.isSuccess) {
            return ControlReading(
                controlId = control.id,
                raw = null,
                pretty = "Unavailable",
                supported = false,
                overrideActive = false,
                rawOutput = result.describe(),
                error = result.describe(),
            )
        }
        val raw = control.extractRaw(result.output)
        return ControlReading(
            controlId = control.id,
            raw = raw,
            pretty = control.pretty(raw),
            supported = control.isSupported(raw),
            overrideActive = raw != null,
            rawOutput = result.output,
            error = null,
        )
    }

    suspend fun readAll(controls: List<SettingControl>): List<ControlReading> =
        controls.map { read(it) }

    /** Captures current values of every readable control without changing anything. */
    suspend fun backupCurrentSettings(controls: List<SettingControl>): List<ControlReading> {
        val readings = controls.map { read(it) }
        readings.filter { it.error == null && it.supported }.forEach { reading ->
            val control = SettingRegistry.byId(reading.controlId) ?: return@forEach
            backups.capture(
                controlId = control.id,
                title = control.title,
                originalRaw = reading.raw,
                appliedRaw = reading.raw,
            )
        }
        return readings
    }

    suspend fun apply(
        control: SettingControl,
        value: String,
        reason: String,
    ): OperationResult {
        val trimmed = value.trim()
        if (!control.isValidValue(trimmed)) {
            return OperationResult(
                success = false,
                controlId = control.id,
                title = control.title,
                command = "",
                beforePretty = "—",
                afterPretty = "—",
                message = "Value \"$trimmed\" is not valid for ${control.title}. Nothing was executed.",
            )
        }

        val before = read(control)
        if (before.error != null) {
            return OperationResult(
                success = false,
                controlId = control.id,
                title = control.title,
                command = control.readCommand(),
                beforePretty = "—",
                afterPretty = "—",
                message = before.error,
            )
        }
        if (!before.supported) {
            return OperationResult(
                success = false,
                controlId = control.id,
                title = control.title,
                command = "",
                beforePretty = before.pretty,
                afterPretty = "—",
                message = "${control.title} is not supported by this device. Nothing was executed.",
            )
        }

        val command = control.applyCommand(trimmed)
        backups.capture(
            controlId = control.id,
            title = control.title,
            originalRaw = before.raw,
            appliedRaw = trimmed,
        )

        val execution = shell.execute(command)
        val after = read(control)

        val verified = execution.isSuccess && control.valuesMatch(after.raw, trimmed)
        val warning = when {
            !execution.isSuccess -> null
            !verified && after.raw == null -> "The device did not report a value after the write."
            !verified -> "Written, but the device reads back \"${after.pretty}\"."
            else -> null
        }

        val message = when {
            !execution.isSuccess -> execution.describe()
            warning != null -> "$reason · $warning"
            else -> "$reason · verified"
        }

        logs.record(
            controlId = control.id,
            title = control.title,
            command = command,
            previousValue = before.raw,
            newValue = after.raw ?: trimmed,
            success = execution.isSuccess,
            message = message,
        )

        // Remember the value the user chose, so their setup survives an app restart, a
        // reboot or a Shizuku reconnect without them having to re-enter anything.
        if (execution.isSuccess) {
            runCatching { preferences?.recordAppliedValue(control.id, trimmed) }
        }

        return OperationResult(
            success = execution.isSuccess,
            controlId = control.id,
            title = control.title,
            command = command,
            beforePretty = before.pretty,
            afterPretty = after.pretty,
            message = message,
            warning = warning,
        )
    }

    /** Replays the captured stock state for one control. */
    suspend fun restore(controlId: String): OperationResult {
        val control = SettingRegistry.byId(controlId)
            ?: return OperationResult(
                success = false,
                controlId = controlId,
                title = controlId,
                command = "",
                beforePretty = "—",
                afterPretty = "—",
                message = "Unknown control id: $controlId",
            )

        val backup = backups.byId(controlId)
            ?: return OperationResult(
                success = false,
                controlId = controlId,
                title = control.title,
                command = "",
                beforePretty = "—",
                afterPretty = "—",
                message = "No saved value for ${control.title}. Nothing to restore.",
            )

        val before = read(control)
        val command = backup.originalRaw?.let { control.applyCommand(it) } ?: control.resetCommand()
        val execution = shell.execute(command)
        val after = read(control)

        logs.record(
            controlId = control.id,
            title = control.title,
            command = command,
            previousValue = before.raw,
            newValue = after.raw,
            success = execution.isSuccess,
            message = if (execution.isSuccess) {
                "Restored value captured on ${formatTimestamp(backup.capturedAt)}"
            } else {
                execution.describe()
            },
        )

        if (execution.isSuccess) {
            backups.remove(controlId)
            runCatching { preferences?.forgetAppliedValue(control.id) }
        }

        return OperationResult(
            success = execution.isSuccess,
            controlId = control.id,
            title = control.title,
            command = command,
            beforePretty = before.pretty,
            afterPretty = after.pretty,
            message = if (execution.isSuccess) {
                "${control.title} restored to ${control.pretty(backup.originalRaw)}."
            } else {
                execution.describe()
            },
        )
    }

    /** Restores every captured control. Leaves untouched controls alone. */
    suspend fun restoreAll(): BulkResult {
        val saved = backups.all()
        if (saved.isEmpty()) {
            return BulkResult(
                results = emptyList(),
                failures = 0,
                message = "Nothing to restore — no saved values yet.",
            )
        }
        val results = saved.map { restore(it.controlId) }
        val failures = results.count { !it.success }
        return BulkResult(
            results = results,
            failures = failures,
            message = if (failures == 0) {
                "Restored ${results.size} setting${if (results.size == 1) "" else "s"} to their previous values."
            } else {
                "Restored ${results.size - failures} of ${results.size} settings. $failures failed."
            },
        )
    }

    /**
     * Hard reset: sends every supported control back to stock and forgets all backups.
     * This is the "Reset optimization settings" action in Settings.
     */
    suspend fun resetAllToStock(controls: List<SettingControl> = SettingRegistry.all): BulkResult {
        val results = controls.map { control ->
            val before = read(control)
            if (before.error != null || !before.supported) {
                OperationResult(
                    success = false,
                    controlId = control.id,
                    title = control.title,
                    command = "",
                    beforePretty = before.pretty,
                    afterPretty = before.pretty,
                    message = before.error ?: "Not supported on this device — skipped.",
                )
            } else {
                val command = control.resetCommand()
                val execution = shell.execute(command)
                val after = read(control)
                logs.record(
                    controlId = control.id,
                    title = control.title,
                    command = command,
                    previousValue = before.raw,
                    newValue = after.raw,
                    success = execution.isSuccess,
                    message = if (execution.isSuccess) "Reset to stock" else execution.describe(),
                )
                OperationResult(
                    success = execution.isSuccess,
                    controlId = control.id,
                    title = control.title,
                    command = command,
                    beforePretty = before.pretty,
                    afterPretty = after.pretty,
                    message = if (execution.isSuccess) "Reset to stock value." else execution.describe(),
                )
            }
        }
        backups.clear()
        val realFailures = results.count { !it.success && it.command.isNotEmpty() }
        return BulkResult(
            results = results,
            failures = realFailures,
            message = "All supported settings were sent back to their stock values.",
        )
    }

    suspend fun executeRawForDiagnostics(command: String): ShellResult = shell.execute(command)
}

internal fun formatTimestamp(timestamp: Long): String {
    val formatter = java.text.SimpleDateFormat("dd MMM yyyy, HH:mm", java.util.Locale.getDefault())
    return formatter.format(java.util.Date(timestamp))
}
