package com.fixring.ffsensipro.core.shell

import android.content.ComponentName
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.IBinder
import android.util.Log
import com.fixring.ffsensipro.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import rikka.shizuku.Shizuku

/**
 * Serialised, time-boxed shell execution through the **official Shizuku UserService API**.
 *
 * Why a user service instead of `Shizuku.newProcess`? `newProcess` was made private in the
 * Shizuku API (removal planned for API 14). A user service is the documented, future-proof way
 * to run code with shell power: the Shizuku server starts [ShellUserService] inside a
 * privileged process and hands us an [IRemoteShell] binder. The app itself never gains
 * shell rights and never touches SELinux.
 *
 * Safety properties:
 *  - refuses to run unless the Shizuku binder is alive and permission is granted;
 *  - one mutex around every invocation, so settings can never be mutated concurrently;
 *  - hard timeout enforced inside the user service, plus a second guard on the binder call;
 *  - failures are returned as values ([ShellResult]) and never thrown into the UI.
 */
class ShellExecutor {

    private val mutex = Mutex()

    @Volatile
    private var remote: IRemoteShell? = null

    @Volatile
    private var bindingRequested = false

    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            remote = binder?.let { IRemoteShell.Stub.asInterface(it) }
            Log.i(TAG, "Shizuku user service connected")
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            remote = null
            Log.i(TAG, "Shizuku user service disconnected")
        }
    }

    private val userServiceArgs: Shizuku.UserServiceArgs = Shizuku.UserServiceArgs(
        ComponentName(BuildConfig.APPLICATION_ID, ShellUserService::class.java.name),
    )
        .daemon(false)
        .processNameSuffix("shell")
        .debuggable(BuildConfig.DEBUG)
        .version(USER_SERVICE_VERSION)
        .tag(TAG)

    init {
        runCatching {
            Shizuku.addBinderDeadListener {
                remote = null
                bindingRequested = false
            }
            Shizuku.addBinderReceivedListener {
                // A fresh server means a fresh user service; force a rebind.
                bindingRequested = false
            }
        }
    }

    suspend fun execute(
        command: String,
        timeoutMs: Long = DEFAULT_TIMEOUT_MS,
    ): ShellResult = mutex.withLock {
        withContext(Dispatchers.IO) { runCommand(command, timeoutMs) }
    }

    private suspend fun runCommand(command: String, timeoutMs: Long): ShellResult {
        val startedAt = System.currentTimeMillis()

        if (!runCatching { Shizuku.pingBinder() }.getOrDefault(false)) {
            return ShellResult(command = command, error = "Shizuku service is not running.")
        }

        val preV11 = runCatching { Shizuku.isPreV11() }.getOrDefault(false)
        val granted = preV11 || runCatching {
            Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
        }.getOrDefault(false)

        if (!granted) {
            return ShellResult(
                command = command,
                error = "Shizuku permission is not granted for FF SENSI PRO.",
            )
        }

        val service = obtainService()
            ?: return ShellResult(
                command = command,
                error = "Shizuku shell service is starting. Try again in a moment.",
                durationMs = System.currentTimeMillis() - startedAt,
            )

        val payload = runCatching {
            service.exec(command, timeoutMs.coerceIn(1_000L, 60_000L).toInt())
        }.getOrElse { throwable ->
            remote = null
            bindingRequested = false
            Log.w(TAG, "Binder call failed for: $command", throwable)
            return ShellResult(
                command = command,
                error = "Shell call failed: ${throwable.message ?: throwable.javaClass.simpleName}",
                durationMs = System.currentTimeMillis() - startedAt,
            )
        }

        return parse(command, payload, System.currentTimeMillis() - startedAt)
    }

    /** Binds (once) and waits briefly for the user service to come up. */
    private suspend fun obtainService(): IRemoteShell? {
        remote?.let { return it }
        bindIfPossible()
        return withTimeoutOrNull(SERVICE_WAIT_MS) {
            while (remote == null) delay(100)
            remote
        } ?: remote
    }

    private fun bindIfPossible() {
        if (bindingRequested) return
        val bound = runCatching {
            Shizuku.bindUserService(userServiceArgs, connection)
            true
        }.getOrElse { throwable ->
            Log.w(TAG, "bindUserService failed", throwable)
            false
        }
        bindingRequested = bound
    }

    private fun parse(command: String, payload: String?, durationMs: Long): ShellResult {
        if (payload.isNullOrBlank()) {
            return ShellResult(command = command, error = "Empty response from the shell service.", durationMs = durationMs)
        }
        val json = runCatching { JSONObject(payload) }.getOrElse {
            return ShellResult(
                command = command,
                error = "Unreadable shell response.",
                stdout = payload,
                durationMs = durationMs,
            )
        }

        val transportError = json.optString("error").takeIf { it.isNotBlank() }
        return ShellResult(
            command = command,
            stdout = json.optString("stdout"),
            stderr = json.optString("stderr"),
            exitCode = json.optInt("code", -1),
            error = transportError,
            timedOut = json.optBoolean("timedOut", false),
            durationMs = durationMs,
        )
    }

    companion object {
        private const val TAG = "FFSensiShell"
        const val USER_SERVICE_VERSION = 1
        const val DEFAULT_TIMEOUT_MS = 20_000L
        private const val SERVICE_WAIT_MS = 4_000L
    }
}
