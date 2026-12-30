package com.fixring.ffsensipro.core.shizuku

/**
 * Everything the UI needs to know about the Shizuku bridge.
 *
 * No value here is ever guessed: each field maps to a documented official
 * Shizuku API call (or a package manager lookup) evaluated at [lastCheckedAt].
 */
data class ShizukuSnapshot(
    /** Is the Shizuku app installed on this device? */
    val installed: Boolean = false,
    /** Version name of the installed Shizuku app, if any. */
    val installedVersion: String? = null,
    /** Is the Shizuku service (binder) reachable right now? */
    val running: Boolean = false,
    /** Shizuku server API version reported by [rikka.shizuku.Shizuku.getVersion]. */
    val apiVersion: Int = 0,
    /** Permission state of this app towards Shizuku. */
    val permission: PermissionState = PermissionState.UNKNOWN,
    /** UID of the running Shizuku server process (2000 = shell/ADB, 0 = root). */
    val serverUid: Int = -1,
    /** Human readable description of how Shizuku was started (ADB / wireless debugging / root). */
    val serverMode: ServerMode = ServerMode.UNKNOWN,
    /** true when the binder is alive and permission is granted. */
    val ready: Boolean = false,
    val lastCheckedAt: Long = 0L,
    /** Any error string captured during the last probe. */
    val error: String? = null,
) {
    val permissionLabel: String
        get() = when {
            !installed -> "Shizuku not installed"
            !running -> "Service offline"
            permission == PermissionState.GRANTED -> "Permission granted"
            permission == PermissionState.DENIED -> "Permission denied"
            permission == PermissionState.NOT_REQUESTED -> "Permission not requested"
            else -> "Unknown"
        }
}

enum class PermissionState { UNKNOWN, GRANTED, DENIED, NOT_REQUESTED }

/**
 * How the Shizuku server process was started. We can only report it honestly from
 * the server UID (2000 = shell / ADB or wireless debugging, 0 = root), so USB ADB and
 * wireless debugging are reported together as [ADB_SHELL].
 */
enum class ServerMode(val label: String) {
    ADB_SHELL("ADB / wireless debugging"),
    ROOT("Root shell"),
    UNKNOWN("Unknown"),
}

/** One-shot events emitted by [ShizukuManager] for snackbar style feedback. */
sealed interface ShizukuEvent {
    data object PermissionGranted : ShizukuEvent
    data object PermissionDenied : ShizukuEvent
    data object ServiceConnected : ShizukuEvent
    data object ServiceDisconnected : ShizukuEvent
    data class Failure(val message: String) : ShizukuEvent
}
