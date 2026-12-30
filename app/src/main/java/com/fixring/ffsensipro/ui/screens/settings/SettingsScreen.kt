package com.fixring.ffsensipro.ui.screens.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Restore
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.fixring.ffsensipro.BuildConfig
import com.fixring.ffsensipro.core.settings.SettingRegistry
import com.fixring.ffsensipro.data.db.SettingBackupEntity
import com.fixring.ffsensipro.ui.ScreenFrame
import com.fixring.ffsensipro.ui.components.ConfirmDialog
import com.fixring.ffsensipro.ui.components.EmptyState
import com.fixring.ffsensipro.ui.components.GhostButton
import com.fixring.ffsensipro.ui.components.GlassCard
import com.fixring.ffsensipro.ui.components.HintBanner
import com.fixring.ffsensipro.ui.components.InfoRow
import com.fixring.ffsensipro.ui.components.NavRow
import com.fixring.ffsensipro.ui.components.NeonButton
import com.fixring.ffsensipro.ui.components.ResultDialog
import com.fixring.ffsensipro.ui.components.SectionHeader
import com.fixring.ffsensipro.ui.formatTime
import com.fixring.ffsensipro.ui.theme.NeonRed
import com.fixring.ffsensipro.ui.theme.SuccessGreen
import com.fixring.ffsensipro.ui.theme.TextMuted
import com.fixring.ffsensipro.ui.theme.TextPrimary
import com.fixring.ffsensipro.ui.theme.TextSecondary
import com.fixring.ffsensipro.ui.theme.WarnAmber

@Composable
fun SettingsScreen(
    viewModel: SettingsViewModel,
    onOpenLogs: () -> Unit,
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(state.message) {
        val message = state.message
        if (message != null) {
            snackbarHostState.showSnackbar(message)
            viewModel.consumeMessage()
        }
    }

    Box(Modifier.fillMaxSize()) {
        ScreenFrame(
            title = "Settings",
            subtitle = "Safety, restore and preferences",
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (!state.preferences.safetyAcknowledged) {
                    item {
                        GlassCard(glow = true) {
                            Column {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(
                                        Icons.Rounded.Shield,
                                        contentDescription = null,
                                        tint = NeonRed,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        text = "Read before you tune",
                                        style = MaterialTheme.typography.titleMedium,
                                        color = TextPrimary,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                                Spacer(Modifier.height(8.dp))
                                Text(
                                    text = "FF SENSI PRO changes documented Android system settings " +
                                        "through Shizuku. It does not modify Free Fire, inject touches, " +
                                        "automate aim or promise higher FPS. Every change is confirmed, " +
                                        "logged and reversible.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextSecondary,
                                    lineHeight = 17.sp,
                                )
                                Spacer(Modifier.height(12.dp))
                                NeonButton(
                                    text = "I understand",
                                    onClick = viewModel::acknowledgeSafety,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                    }
                }

                item { SectionHeader(title = "Preferences", subtitle = "Stored with DataStore") }
                item {
                    GlassCard {
                        Column {
                            ToggleRow(
                                title = "Confirm before applying",
                                subtitle = "Show the before/after dialog before every write. Recommended.",
                                checked = state.preferences.confirmBeforeApply,
                                onCheckedChange = viewModel::setConfirmBeforeApply,
                            )
                            Spacer(Modifier.height(4.dp))
                            ToggleRow(
                                title = "Haptic feedback",
                                subtitle = "Vibrate on primary actions and tab changes.",
                                checked = state.preferences.hapticsEnabled,
                                onCheckedChange = viewModel::setHaptics,
                            )
                        }
                    }
                }

                item {
                    SectionHeader(
                        title = "Backup vault",
                        subtitle = "${state.backups.size} captured value(s) · last backup " +
                            formatTime(state.preferences.lastBackupAt),
                    )
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        GhostButton(
                            text = "Backup now",
                            icon = Icons.Rounded.Save,
                            onClick = { viewModel.request(SettingsAction.BackupNow) },
                            modifier = Modifier.weight(1f),
                            enabled = state.shizuku.ready && !state.busy,
                        )
                        GhostButton(
                            text = "Restore all",
                            icon = Icons.Rounded.Restore,
                            onClick = { viewModel.request(SettingsAction.RestoreAll) },
                            modifier = Modifier.weight(1f),
                            enabled = state.shizuku.ready && state.backups.isNotEmpty() && !state.busy,
                        )
                    }
                }
                if (state.backups.isEmpty()) {
                    item {
                        EmptyState(
                            title = "Vault is empty",
                            message = "Run a backup, or change a setting from the Optimizer — the previous " +
                                "value is captured automatically.",
                            icon = Icons.Rounded.Download,
                        )
                    }
                } else {
                    items(state.backups.size) { index ->
                        val backup = state.backups[index]
                        BackupRow(
                            backup = backup,
                            busy = state.busy,
                            onRestore = {
                                viewModel.request(SettingsAction.RestoreOne(backup.controlId))
                            },
                        )
                    }
                }

                item { SectionHeader(title = "Execution history", subtitle = "Every command is logged") }
                item {
                    GlassCard(contentPadding = PaddingValues(6.dp)) {
                        Column {
                            NavRow(
                                icon = Icons.Rounded.History,
                                title = "Open execution log",
                                subtitle = "${state.logCount} entries recorded",
                                onClick = onOpenLogs,
                            )
                        }
                    }
                }

                item { SectionHeader(title = "Danger zone", subtitle = "Irreversible housekeeping") }
                item {
                    GlassCard {
                        Column {
                            GhostButton(
                                text = "Reset every optimisation to stock",
                                onClick = { viewModel.request(SettingsAction.ResetAll) },
                                modifier = Modifier.fillMaxWidth(),
                                enabled = state.shizuku.ready && !state.busy,
                                tint = WarnAmber,
                            )
                            Spacer(Modifier.height(8.dp))
                            GhostButton(
                                text = "Clear backup vault",
                                onClick = { viewModel.request(SettingsAction.ClearBackups) },
                                modifier = Modifier.fillMaxWidth(),
                                enabled = state.busy.not(),
                                tint = NeonRed,
                            )
                            Spacer(Modifier.height(8.dp))
                            GhostButton(
                                text = "Forget saved setup (${state.savedValueCount})",
                                onClick = { viewModel.request(SettingsAction.ClearSavedValues) },
                                modifier = Modifier.fillMaxWidth(),
                                enabled = state.busy.not() && state.savedValueCount > 0,
                                tint = NeonRed,
                            )
                            Spacer(Modifier.height(8.dp))
                            GhostButton(
                                text = "Clear execution log",
                                onClick = { viewModel.request(SettingsAction.ClearLogs) },
                                modifier = Modifier.fillMaxWidth(),
                                tint = NeonRed,
                            )
                        }
                    }
                }

                item { SectionHeader(title = "About") }
                item {
                    GlassCard {
                        Column {
                            InfoRow("App", "FF SENSI PRO")
                            InfoRow("Version", "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
                            InfoRow("Package", BuildConfig.APPLICATION_ID)
                            InfoRow("Minimum Android", "8.0 (API 26)")
                            InfoRow("Shizuku API", "13.1.5 · official")
                            InfoRow("Network permissions", "None requested")
                            InfoRow("Root required", "No")
                            InfoRow(
                                "Device",
                                state.deviceInfo?.let { "${it.manufacturer} ${it.model} · Android ${it.androidRelease}" }
                                    ?: "—",
                            )
                            InfoRow("Supported knobs", "${SettingRegistry.all.size} reversible settings")
                        }
                    }
                }

                item {
                    HintBanner(
                        text = "FF SENSI PRO runs fully offline. There is no account, no subscription and " +
                            "no analytics. Profiles and logs stay in the local Room database.",
                        color = TextMuted,
                        icon = Icons.Rounded.Lock,
                    )
                }

                item {
                    GlassCard {
                        Column {
                            Text(
                                text = "SAFETY MODEL",
                                style = MaterialTheme.typography.labelMedium,
                                color = NeonRed,
                                letterSpacing = 1.2.sp,
                            )
                            Spacer(Modifier.height(8.dp))
                            listOf(
                                "Only fixed, documented settings from a closed registry can run.",
                                "Every value is validated before it becomes a command.",
                                "The previous value is saved before the first change.",
                                "Nothing runs in the background or after a reboot.",
                                "Root is never requested and security features are never disabled.",
                            ).forEach { line ->
                                Row(
                                    modifier = Modifier.padding(vertical = 3.dp),
                                    verticalAlignment = Alignment.Top,
                                ) {
                                    Box(
                                        Modifier
                                            .padding(top = 6.dp)
                                            .size(4.dp)
                                            .clip(RoundedCornerShape(50))
                                            .background(NeonRed),
                                    )
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        text = line,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = TextSecondary,
                                        lineHeight = 16.sp,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        SnackbarHost(
            hostState = snackbarHostState,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(16.dp),
        )
    }

    state.pending?.let { action ->
        PendingSettingsDialog(
            action = action,
            onConfirm = viewModel::confirm,
            onDismiss = viewModel::cancel,
        )
    }

    state.result?.let { result ->
        ResultDialog(
            title = if (result.success) "Restored" else "Restore failed",
            message = result.message,
            success = result.success,
            details = buildList {
                if (result.command.isNotBlank()) add("Command" to result.command)
                add("Before" to result.beforePretty)
                add("After" to result.afterPretty)
            },
            onDismiss = viewModel::consumeResult,
        )
    }
}

@Composable
private fun ToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                color = TextPrimary,
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = TextMuted,
                lineHeight = 16.sp,
            )
        }
        Spacer(Modifier.width(10.dp))
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = NeonRed,
                checkedBorderColor = NeonRed,
                uncheckedThumbColor = TextMuted,
                uncheckedTrackColor = Color.White.copy(alpha = 0.08f),
                uncheckedBorderColor = Color.White.copy(alpha = 0.15f),
            ),
        )
    }
}

@Composable
private fun BackupRow(
    backup: SettingBackupEntity,
    busy: Boolean,
    onRestore: () -> Unit,
) {
    val control = SettingRegistry.byId(backup.controlId)
    GlassCard(contentPadding = PaddingValues(14.dp)) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = backup.title,
                        style = MaterialTheme.typography.titleSmall,
                        color = TextPrimary,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = control?.keyLabel ?: backup.controlId,
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                        fontFamily = FontFamily.Monospace,
                        fontSize = 10.sp,
                    )
                }
                GhostButton(
                    text = "Restore",
                    onClick = onRestore,
                    enabled = !busy,
                )
            }
            Spacer(Modifier.height(8.dp))
            InfoRow(
                "Saved stock value",
                control?.pretty(backup.originalRaw) ?: (backup.originalRaw ?: "stock default"),
                valueColor = SuccessGreen,
            )
            InfoRow(
                "Last applied",
                control?.pretty(backup.lastAppliedRaw) ?: (backup.lastAppliedRaw ?: "—"),
            )
            InfoRow("Captured", formatTime(backup.capturedAt))
        }
    }
}

@Composable
private fun PendingSettingsDialog(
    action: SettingsAction,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    when (action) {
        SettingsAction.RestoreAll -> ConfirmDialog(
            title = "Restore all saved settings?",
            message = "Each captured value is written back through Shizuku and removed from the vault.",
            confirmLabel = "Restore all",
            onConfirm = onConfirm,
            onDismiss = onDismiss,
        )
        SettingsAction.ResetAll -> ConfirmDialog(
            title = "Reset every optimisation?",
            message = "All supported settings return to stock Android values and the backup vault is cleared.",
            confirmLabel = "Reset all",
            destructive = true,
            onConfirm = onConfirm,
            onDismiss = onDismiss,
        )
        SettingsAction.ClearLogs -> ConfirmDialog(
            title = "Clear execution log?",
            message = "The local history of executed commands will be deleted. Settings are untouched.",
            confirmLabel = "Clear log",
            destructive = true,
            onConfirm = onConfirm,
            onDismiss = onDismiss,
        )
        SettingsAction.ClearBackups -> ConfirmDialog(
            title = "Clear backup vault?",
            message = "Saved stock values will be removed, so automatic restore will no longer be " +
                "available for those settings.",
            confirmLabel = "Clear vault",
            destructive = true,
            onConfirm = onConfirm,
            onDismiss = onDismiss,
        )
        SettingsAction.ClearSavedValues -> ConfirmDialog(
            title = "Forget the saved setup?",
            message = "FF SENSI PRO stops remembering the values you applied. The settings already " +
                "written to this phone are untouched, and Restore / Reset keep working.",
            confirmLabel = "Forget",
            destructive = true,
            onConfirm = onConfirm,
            onDismiss = onDismiss,
        )
        SettingsAction.BackupNow -> ConfirmDialog(
            title = "Capture current settings?",
            message = "Reads every supported setting and stores its current value. Nothing is changed.",
            confirmLabel = "Backup",
            onConfirm = onConfirm,
            onDismiss = onDismiss,
        )
        is SettingsAction.RestoreOne -> ConfirmDialog(
            title = "Restore this setting?",
            message = "The captured stock value is written back through Shizuku.",
            confirmLabel = "Restore",
            onConfirm = onConfirm,
            onDismiss = onDismiss,
        )
    }
}
