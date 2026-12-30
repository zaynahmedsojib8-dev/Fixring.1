package com.fixring.ffsensipro.core.shell

/**
 * Result of a single shell invocation performed through the Shizuku server.
 * Error states are values, never exceptions, so the UI always has something to show.
 */
data class ShellResult(
    val command: String,
    val stdout: String = "",
    val stderr: String = "",
    val exitCode: Int = -1,
    val error: String? = null,
    val timedOut: Boolean = false,
    val durationMs: Long = 0L,
) {
    val isSuccess: Boolean get() = error == null && !timedOut && exitCode == 0
    val output: String get() = stdout.trim()

    fun describe(): String = when {
        timedOut -> "Timed out after ${durationMs}ms"
        error != null -> error
        exitCode != 0 -> stderr.trim().ifBlank { "Command failed with exit code $exitCode" }
        else -> output.ifBlank { "(no output)" }
    }
}
