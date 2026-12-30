package com.fixring.ffsensipro.core.game

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Log

/** A game FF SENSI PRO can open with a normal launcher intent. Nothing is injected. */
data class GameTarget(
    val packageName: String,
    val label: String,
    val versionName: String? = null,
)

sealed interface LaunchOutcome {
    data class Launched(val label: String) : LaunchOutcome
    data class NotInstalled(val label: String) : LaunchOutcome
    data class Failed(val message: String) : LaunchOutcome
}

/**
 * Opens a game with the standard `getLaunchIntentForPackage` intent — the same thing the
 * home screen does when you tap the icon. There is no deep link into a match, no overlay,
 * no process hook: this is a launcher shortcut, nothing more.
 */
class GameLauncher(private val context: Context) {

    fun installedTargets(): List<GameTarget> = KNOWN_GAMES.mapNotNull { game ->
        val version = installedVersion(game.packageName) ?: return@mapNotNull null
        game.copy(versionName = version)
    }

    fun launch(packageName: String): LaunchOutcome {
        val game = KNOWN_GAMES.firstOrNull { it.packageName == packageName }
        val label = game?.label ?: packageName

        if (installedVersion(packageName) == null) {
            return LaunchOutcome.NotInstalled(label)
        }

        val intent = runCatching {
            context.packageManager.getLaunchIntentForPackage(packageName)
        }.getOrNull()

        if (intent == null) {
            return LaunchOutcome.Failed("$label has no launchable activity on this device.")
        }

        return try {
            context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            LaunchOutcome.Launched(label)
        } catch (error: ActivityNotFoundException) {
            LaunchOutcome.Failed("Could not open $label: ${error.message ?: "activity not found"}")
        } catch (error: Throwable) {
            Log.w(TAG, "Launch failed for $packageName", error)
            LaunchOutcome.Failed(error.message ?: "Could not open $label.")
        }
    }

    fun openStoreListing(game: GameTarget) {
        val web = Intent(
            Intent.ACTION_VIEW,
            Uri.parse("https://play.google.com/store/apps/details?id=${game.packageName}"),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val market = Intent(
            Intent.ACTION_VIEW,
            Uri.parse("market://details?id=${game.packageName}"),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        runCatching { context.startActivity(market) }
            .recoverCatching { context.startActivity(web) }
            .onFailure { Log.w(TAG, "No store app available", it) }
    }

    @Suppress("DEPRECATION")
    private fun installedVersion(packageName: String): String? = runCatching {
        val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.packageManager.getPackageInfo(
                packageName,
                PackageManager.PackageInfoFlags.of(0L),
            )
        } else {
            context.packageManager.getPackageInfo(packageName, 0)
        }
        info.versionName ?: "installed"
    }.getOrNull()

    companion object {
        private const val TAG = "GameLauncher"

        /** Free Fire and its 64-bit "MAX" build. Both are plain launchable packages. */
        val KNOWN_GAMES: List<GameTarget> = listOf(
            GameTarget(packageName = "com.dts.freefireth", label = "Free Fire"),
            GameTarget(packageName = "com.dts.freefiremax", label = "Free Fire MAX"),
        )
    }
}
