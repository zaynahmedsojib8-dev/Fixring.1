package com.fixring.ffsensipro.core.shell

import android.content.pm.PackageManager
import android.util.Log
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import rikka.shizuku.Shizuku

/**
 * Serialised, time-boxed shell execution through Shizuku.
 *
 * Design rules:
 *  - Never runs anything unless the Shizuku binder is alive AND permission is granted.
 *  - All invocations are serialised through a [Mutex] so the device settings can never be
 *    mutated concurrently by two screens.
 *  - Every command has a hard timeout; a hung shell is destroyed instead of ANR-ing the UI.
 *  - This class itself does no validation — callers must pass commands built by
 *    [com.fixring.ffsensipro.core.settings.SettingControl] objects from the fixed registry.
 *    The only user supplied fragments are numeric values validated by those controls.
 */
class ShellExecutor(
    private val defaultTimeoutMs: Long = 20_000L,
) {
    private val mutex = Mutex()

    suspend fun execute(
        command: String,
        timeoutMs: Long = defaultTimeoutMs,
    ): ShellResult = mutex.withLock {
        withContext(Dispatchers.IO) { runCommand(command, timeoutMs) }
    }

    suspend fun executeQuietly(command: String): ShellResult = execute(command)

    private suspend fun runCommand(command: String, timeoutMs: Long): ShellResult {
        if (!runCatching { Shizuku.pingBinder() }.getOrDefault(false)) {
            return ShellResult(
                command = command,
                error = "Shizuku service is not running.",
            )
        }

        val preV11 = runCatching { Shizuku.isPreV11() }.getOrDefault(false)
        val granted = preV11 ||
            runCatching {
                Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
            }.getOrDefault(false)

        if (!granted) {
            return ShellResult(
                command = command,
                error = "Shizuku permission is not granted for FF SENSI PRO.",
            )
        }

        val startedAt = System.currentTimeMillis()
        val process = try {
            Shizuku.newProcess(arrayOf("sh", "-c", command), null, null)
        } catch (throwable: Throwable) {
            Log.w(TAG, "Unable to spawn shell for: $command", throwable)
            return ShellResult(
                command = command,
                error = "Could not start shell: ${throwable.message ?: throwable.javaClass.simpleName}",
                durationMs = System.currentTimeMillis() - startedAt,
            )
        }

        return try {
            coroutineScope {
                val stdoutDeferred = async(Dispatchers.IO) {
                    runCatching {
                        process.inputStream.bufferedReader().use { it.readText() }
                    }.getOrDefault("")
                }
                val stderrDeferred = async(Dispatchers.IO) {
                    runCatching {
                        process.errorStream.bufferedReader().use { it.readText() }
                    }.getOrDefault("")
                }

                val finished = process.waitFor(timeoutMs, TimeUnit.MILLISECONDS)
                val duration = System.currentTimeMillis() - startedAt

                if (!finished) {
                    runCatching { process.destroy() }
                    stdoutDeferred.cancel()
                    stderrDeferred.cancel()
                    ShellResult(
                        command = command,
                        error = "Command timed out after ${timeoutMs}ms.",
                        timedOut = true,
                        durationMs = duration,
                    )
                } else {
                    val stdout = stdoutDeferred.await()
                    val stderr = stderrDeferred.await()
                    val exitCode = runCatching { process.exitValue() }.getOrDefault(-1)
                    ShellResult(
                        command = command,
                        stdout = stdout,
                        stderr = stderr,
                        exitCode = exitCode,
                        durationMs = duration,
                    )
                }
            }
        } catch (throwable: Throwable) {
            runCatching { process.destroy() }
            Log.w(TAG, "Shell execution failed for: $command", throwable)
            ShellResult(
                command = command,
                error = "Shell execution failed: ${throwable.message ?: throwable.javaClass.simpleName}",
                durationMs = System.currentTimeMillis() - startedAt,
            )
        }
    }

    companion object {
        private const val TAG = "ShellExecutor"
    }
}
