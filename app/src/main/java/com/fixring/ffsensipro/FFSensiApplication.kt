package com.fixring.ffsensipro

import android.app.Application
import android.content.Context
import com.fixring.ffsensipro.core.device.DeviceInfoProvider
import com.fixring.ffsensipro.core.device.FpsReadinessAuditor
import com.fixring.ffsensipro.core.game.GameLauncher
import com.fixring.ffsensipro.core.settings.SystemSettingsController
import com.fixring.ffsensipro.core.shell.ShellExecutor
import com.fixring.ffsensipro.core.shizuku.ShizukuManager
import com.fixring.ffsensipro.data.db.AppDatabase
import com.fixring.ffsensipro.data.prefs.UserPreferences
import com.fixring.ffsensipro.data.repo.BackupRepository
import com.fixring.ffsensipro.data.repo.ExecutionLogRepository
import com.fixring.ffsensipro.data.repo.ProfileRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Manual dependency container. Deliberately tiny: no DI framework, no reflection,
 * everything constructed once per process.
 */
class AppContainer(context: Context) {
    val appContext: Context = context.applicationContext
    val appScope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    val database: AppDatabase by lazy { AppDatabase.get(appContext) }
    val profileRepository: ProfileRepository by lazy {
        ProfileRepository(database.sensitivityProfileDao())
    }
    val logRepository: ExecutionLogRepository by lazy {
        ExecutionLogRepository(database.executionLogDao())
    }
    val backupRepository: BackupRepository by lazy {
        BackupRepository(database.settingBackupDao())
    }
    val preferences: UserPreferences by lazy { UserPreferences(appContext) }
    val shellExecutor: ShellExecutor by lazy { ShellExecutor() }
    val deviceInfoProvider: DeviceInfoProvider by lazy { DeviceInfoProvider(appContext) }
    val fpsReadinessAuditor: FpsReadinessAuditor by lazy {
        FpsReadinessAuditor(appContext, deviceInfoProvider)
    }
    val gameLauncher: GameLauncher by lazy { GameLauncher(appContext) }
    val settingsController: SystemSettingsController by lazy {
        SystemSettingsController(shellExecutor, backupRepository, logRepository, preferences)
    }
    val shizukuManager: ShizukuManager by lazy { ShizukuManager(appContext) }
}

class FFSensiApplication : Application() {

    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        // Register the official Shizuku listeners as early as possible so binder death /
        // reconnection is picked up even while the user is on another screen.
        container.shizukuManager.start()
        container.appScope.launch {
            runCatching { container.profileRepository.ensureSeeded() }
        }
    }
}

val Context.appContainer: AppContainer
    get() = (applicationContext as FFSensiApplication).container
