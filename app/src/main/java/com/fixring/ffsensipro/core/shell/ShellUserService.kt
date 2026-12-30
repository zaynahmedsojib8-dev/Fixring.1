package com.fixring.ffsensipro.core.shell

import java.util.concurrent.TimeUnit
import org.json.JSONObject

/**
 * Runs inside the shell (uid 2000) process that the Shizuku server creates for us.
 *
 * It is deliberately dumb: it executes exactly one `sh -c` command with a timeout and returns
 * a structured result. All validation happens in the app process before the call, so nothing
 * arbitrary can be smuggled in through this boundary except what [IRemoteShell] receives from
 * [ShellExecutor], which only ever forwards commands built by the SettingControl registry.
 *
 * R8 keep rules for this class live in `proguard-rules.pro` — Shizuku instantiates it
 * reflectively inside its own process.
 */
class ShellUserService : IRemoteShell.Stub() {

    override fun exec(command: String, timeoutMs: Int): String {
        val safeTimeout = timeoutMs.coerceIn(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS)
        return try {
            val process = ProcessBuilder("sh", "-c", command)
                .redirectErrorStream(false)
                .start()

            val stdoutBuffer = StringBuilder()
            val stderrBuffer = StringBuilder()

            val stdoutReader = Thread({
                runCatching {
                    process.inputStream.bufferedReader().use { stdoutBuffer.append(it.readText()) }
                }
            }, "ffsensi-stdout")

            val stderrReader = Thread({
                runCatching {
                    process.errorStream.bufferedReader().use { stderrBuffer.append(it.readText()) }
                }
            }, "ffsensi-stderr")

            stdoutReader.isDaemon = true
            stderrReader.isDaemon = true
            stdoutReader.start()
            stderrReader.start()

            val finished = process.waitFor(safeTimeout.toLong(), TimeUnit.MILLISECONDS)
            if (!finished) {
                runCatching { process.destroy() }
            }
            runCatching { process.waitFor(FORCE_KILL_GRACE_MS, TimeUnit.MILLISECONDS) }

            stdoutReader.join(STREAM_JOIN_MS)
            stderrReader.join(STREAM_JOIN_MS)

            val exitCode = if (finished) runCatching { process.exitValue() }.getOrDefault(-1) else -1

            JSONObject()
                .put("code", exitCode)
                .put("stdout", stdoutBuffer.toString())
                .put("stderr", stderrBuffer.toString())
                .put("timedOut", !finished)
                .toString()
        } catch (throwable: Throwable) {
            JSONObject()
                .put("code", -1)
                .put("stdout", "")
                .put("stderr", "")
                .put("timedOut", false)
                .put("error", throwable.message ?: throwable.javaClass.simpleName)
                .toString()
        }
    }

    override fun serviceVersion(): Int = VERSION

    private companion object {
        const val VERSION = 1
        const val MIN_TIMEOUT_MS = 1_000
        const val MAX_TIMEOUT_MS = 60_000
        const val FORCE_KILL_GRACE_MS = 500L
        const val STREAM_JOIN_MS = 800L
    }
}
