package com.fixring.ffsensipro.core.shizuku

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import rikka.shizuku.Shizuku

/**
 * Single source of truth for the Shizuku connection state.
 *
 * It uses only official Shizuku API surface:
 *  - [Shizuku.pingBinder] to detect a live service,
 *  - [Shizuku.addBinderReceivedListener] / [Shizuku.addBinderDeadListener] for real time
 *    connection + reconnection tracking,
 *  - [Shizuku.checkSelfPermission] / [Shizuku.requestPermission] for the permission flow,
 *  - [Shizuku.getUid] to report whether the server runs as shell (ADB) or root.
 *
 * Root is never requested. We only *report* root mode if the user started Shizuku with root
 * themselves. Security restrictions are never bypassed: every privileged call goes through
 * the Shizuku server which enforces its own permission model.
 */
class ShizukuManager(private val context: Context) {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    private val _state = MutableStateFlow(ShizukuSnapshot())
    val state: StateFlow<ShizukuSnapshot> = _state.asStateFlow()

    private val _events = MutableSharedFlow<ShizukuEvent>(
        replay = 0,
        extraBufferCapacity = 4,
        onBufferOverflow = BufferOverflow.DROP_OLDEST,
    )
    val events: SharedFlow<ShizukuEvent> = _events

    private var listenersRegistered = false

    private val binderReceivedListener = Shizuku.OnBinderReceivedListener {
        Log.i(TAG, "Shizuku binder received")
        _events.tryEmit(ShizukuEvent.ServiceConnected)
        refresh()
    }

    private val binderDeadListener = Shizuku.OnBinderDeadListener {
        Log.i(TAG, "Shizuku binder died")
        _events.tryEmit(ShizukuEvent.ServiceDisconnected)
        refresh()
    }

    private val permissionResultListener =
        Shizuku.OnRequestPermissionResultListener { requestCode, grantResult ->
            if (requestCode == REQUEST_CODE) {
                val granted = grantResult == PackageManager.PERMISSION_GRANTED
                _events.tryEmit(
                    if (granted) ShizukuEvent.PermissionGranted else ShizukuEvent.PermissionDenied,
                )
                refresh()
            }
        }

    /** Registers the official Shizuku listeners. Safe to call more than once. */
    fun start() {
        if (!listenersRegistered) {
            runCatching {
                Shizuku.addBinderReceivedListener(binderReceivedListener)
                Shizuku.addBinderDeadListener(binderDeadListener)
                Shizuku.addRequestPermissionResultListener(permissionResultListener)
                listenersRegistered = true
            }.onFailure { Log.w(TAG, "Unable to register Shizuku listeners", it) }
        }
        refresh()
    }

    fun stop() {
        if (!listenersRegistered) return
        runCatching {
            Shizuku.removeBinderReceivedListener(binderReceivedListener)
            Shizuku.removeBinderDeadListener(binderDeadListener)
            Shizuku.removeRequestPermissionResultListener(permissionResultListener)
        }
        listenersRegistered = false
    }

    /** Re-probes every Shizuku signal and publishes a new [ShizukuSnapshot]. */
    fun refresh() {
        scope.launch {
            _state.value = probe()
        }
    }

    /** Asynchronously re-probes and returns the fresh snapshot. */
    suspend fun awaitRefresh(): ShizukuSnapshot {
        val snapshot = probe()
        _state.value = snapshot
        return snapshot
    }

    /**
     * Opens the official Shizuku permission dialog.
     * Returns false when the request could not even be launched (service offline).
     */
    fun requestPermission(): Boolean {
        val snapshot = _state.value
        if (!snapshot.installed) {
            _events.tryEmit(ShizukuEvent.Failure("Shizuku is not installed on this device."))
            return false
        }
        if (!snapshot.running) {
            _events.tryEmit(
                ShizukuEvent.Failure(
                    "Shizuku service is not running. Start it first (wireless debugging or ADB).",
                ),
            )
            return false
        }
        return runCatching {
            Shizuku.requestPermission(REQUEST_CODE)
            true
        }.getOrElse { error ->
            Log.w(TAG, "requestPermission failed", error)
            _events.tryEmit(
                ShizukuEvent.Failure(
                    "Could not open the Shizuku permission dialog: ${error.message ?: "unknown error"}",
                ),
            )
            false
        }
    }

    /** True when the binder is alive, which is required before any shell call. */
    fun isServiceAlive(): Boolean = runCatching { Shizuku.pingBinder() }.getOrDefault(false)

    /** True when we may execute shell commands right now. */
    fun hasShellAccess(): Boolean = runCatching {
        if (!Shizuku.pingBinder()) return false
        if (Shizuku.isPreV11()) return true
        Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
    }.getOrDefault(false)

    private fun probe(): ShizukuSnapshot {
        val now = System.currentTimeMillis()
        val installedInfo = installedShizukuVersion()

        val running = runCatching { Shizuku.pingBinder() }.getOrDefault(false)
        if (!running) {
            return ShizukuSnapshot(
                installed = installedInfo != null,
                installedVersion = installedInfo,
                running = false,
                permission = if (installedInfo != null) {
                    PermissionState.NOT_REQUESTED
                } else {
                    PermissionState.UNKNOWN
                },
                ready = false,
                lastCheckedAt = now,
            )
        }

        var error: String? = null
        val apiVersion = runCatching { Shizuku.getVersion() }.getOrElse {
            error = it.message
            -1
        }
        val preV11 = runCatching { Shizuku.isPreV11() }.getOrDefault(false)

        val permission = runCatching {
            when {
                preV11 -> PermissionState.GRANTED
                Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED ->
                    PermissionState.GRANTED
                Shizuku.shouldShowRequestPermissionRationale() -> PermissionState.DENIED
                else -> PermissionState.NOT_REQUESTED
            }
        }.getOrElse {
            error = it.message
            PermissionState.UNKNOWN
        }

        val uid = runCatching { Shizuku.getUid() }.getOrDefault(-1)
        val mode = when (uid) {
            0 -> ServerMode.ROOT
            2000 -> ServerMode.ADB_SHELL
            else -> ServerMode.UNKNOWN
        }

        return ShizukuSnapshot(
            installed = installedInfo != null,
            installedVersion = installedInfo,
            running = true,
            apiVersion = apiVersion,
            permission = permission,
            serverUid = uid,
            serverMode = mode,
            ready = permission == PermissionState.GRANTED,
            lastCheckedAt = now,
            error = error,
        )
    }

    @Suppress("DEPRECATION")
    private fun installedShizukuVersion(): String? = runCatching {
        val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.packageManager.getPackageInfo(
                SHIZUKU_PACKAGE,
                PackageManager.PackageInfoFlags.of(0L),
            )
        } else {
            context.packageManager.getPackageInfo(SHIZUKU_PACKAGE, 0)
        }
        info.versionName
    }.getOrNull()

    companion object {
        private const val TAG = "ShizukuManager"
        const val SHIZUKU_PACKAGE = "moe.shizuku.privileged.api"
        const val REQUEST_CODE = 4001
    }
}
