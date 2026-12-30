package com.fixring.ffsensipro.ui.screens.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Restore
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.fixring.ffsensipro.core.device.DeviceInfo
import com.fixring.ffsensipro.data.db.SensitivityProfileEntity
import com.fixring.ffsensipro.data.repo.fieldValues
import com.fixring.ffsensipro.domain.SensitivityField
import com.fixring.ffsensipro.ui.Destination
import com.fixring.ffsensipro.ui.components.ConfirmDialog
import com.fixring.ffsensipro.ui.components.EmptyState
import com.fixring.ffsensipro.ui.components.FFLogo
import com.fixring.ffsensipro.ui.components.GhostButton
import com.fixring.ffsensipro.ui.components.GlassCard
import com.fixring.ffsensipro.ui.components.HintBanner
import com.fixring.ffsensipro.ui.components.IconActionButton
import com.fixring.ffsensipro.ui.components.InfoRow
import com.fixring.ffsensipro.ui.components.MetaChip
import com.fixring.ffsensipro.ui.components.NavRow
import com.fixring.ffsensipro.ui.components.NeonButton
import com.fixring.ffsensipro.ui.components.NeonMeter
import com.fixring.ffsensipro.ui.components.ResultDialog
import com.fixring.ffsensipro.ui.components.SectionHeader
import com.fixring.ffsensipro.ui.components.StatTile
import com.fixring.ffsensipro.ui.components.StatusPill
import com.fixring.ffsensipro.ui.theme.NeonRed
import com.fixring.ffsensipro.ui.theme.SuccessGreen
import com.fixring.ffsensipro.ui.theme.TextMuted
import com.fixring.ffsensipro.ui.theme.TextPrimary
import com.fixring.ffsensipro.ui.theme.TextSecondary
import com.fixring.ffsensipro.ui.theme.WarnAmber

@Composable
fun HomeScreen(
    viewModel: HomeViewModel,
    onNavigate: (String) -> Unit,
    onOpenTrainer: () -> Unit,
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

    BoxWithSnackbar(snackbarHostState) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item { Spacer(Modifier.windowInsetsTopHeight(WindowInsets.statusBars)) }
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    FFLogo(markSize = 40)
                    StatusPill(
                        text = if (state.shizuku.ready) "Live" else "Offline",
                        color = if (state.shizuku.ready) SuccessGreen else WarnAmber,
                        pulsing = state.shizuku.ready,
                    )
                }
            }

            // ------------------------------------------------ Shizuku connection
            item {
                ShizukuConnectionCard(
                    state = state,
                    onGrant = viewModel::requestShizukuPermission,
                    onOpenDashboard = { onNavigate(Destination.SHIZUKU.route) },
                    onRefresh = viewModel::refreshAll,
                )
            }

            // ------------------------------------------------------- Match ready
            item {
                MatchReadyCard(
                    state = state,
                    onMatchReady = viewModel::requestMatchReady,
                    onLaunch = { viewModel.launchGame() },
                    onStore = viewModel::openStoreForGame,
                    onRefresh = viewModel::refreshGames,
                )
            }

            // ------------------------------------------------------ Device card
            item {
                DeviceCard(
                    device = state.deviceInfo,
                    onOpenPerformance = { onNavigate(Destination.OPTIMIZER.route) },
                )
            }

            // -------------------------------------------------- Overview counts
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    StatTile(
                        label = "Profiles",
                        value = state.profileCount.toString(),
                        caption = "saved locally",
                        modifier = Modifier.weight(1f),
                    )
                    StatTile(
                        label = "Backups",
                        value = state.backupCount.toString(),
                        caption = "restorable",
                        modifier = Modifier.weight(1f),
                    )
                    StatTile(
                        label = "Commands",
                        value = state.commandCount.toString(),
                        caption = "in log",
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            // ------------------------------------------------------ Quick actions
            item {
                SectionHeader(
                    title = "Quick actions",
                    subtitle = "Every action runs immediately and is written to the log",
                )
            }
            item {
                QuickActionRow(
                    actions = listOf(
                        QuickAction(
                            icon = Icons.Rounded.Refresh,
                            label = "Re-sync",
                            onClick = viewModel::refreshAll,
                        ),
                        QuickAction(
                            icon = Icons.Rounded.Save,
                            label = "Backup",
                            onClick = viewModel::backupCurrentSettings,
                            enabled = state.shizuku.ready && state.busyLabel == null,
                        ),
                        QuickAction(
                            icon = Icons.Rounded.Restore,
                            label = "Restore",
                            onClick = viewModel::restoreAll,
                            enabled = state.shizuku.ready && state.backupCount > 0 &&
                                state.busyLabel == null,
                        ),
                        QuickAction(
                            icon = Icons.Rounded.Speed,
                            label = "Tune",
                            onClick = { onNavigate(Destination.OPTIMIZER.route) },
                        ),
                    ),
                )
            }
            if (state.busyLabel != null) {
                item {
                    HintBanner(
                        text = state.busyLabel!!,
                        color = NeonRed,
                        icon = Icons.Rounded.Info,
                    )
                }
            }

            item {
                GlassCard(contentPadding = PaddingValues(6.dp)) {
                    NavRow(
                        icon = Icons.Rounded.Speed,
                        title = "Aim drill",
                        subtitle = "Measure your tap precision and reaction time",
                        onClick = onOpenTrainer,
                    )
                }
            }

            // ------------------------------------------------------ Active profile
            item {
                SectionHeader(
                    title = "Active profile",
                    subtitle = "Recommendations only — tune them to your own hand",
                )
            }
            item {
                ActiveProfileCard(
                    profile = state.activeProfile,
                    onOpenSensitivity = { onNavigate(Destination.SENSITIVITY.route) },
                )
            }

            item {
                HintBanner(
                    text = "FF SENSI PRO never touches game files, never injects touch events and never " +
                        "automates aiming. System tweaks are reversible at any time and no FPS gain is promised.",
                    color = TextMuted,
                    icon = Icons.Rounded.Info,
                )
            }
        }
    }

    state.matchPlan?.let { plan ->
        ConfirmDialog(
            title = "Match ready",
            message = "These reversible commands run through Shizuku, then Free Fire opens. " +
                "Every command is logged and can be restored from the Optimizer.",
            confirmLabel = "Apply & open",
            details = plan.map { step -> step.title to "${step.beforePretty} → ${step.value}" } +
                listOf(
                    "Then" to ("Open " + (state.games.firstOrNull()?.label ?: "the game")),
                ),
            onConfirm = viewModel::confirmMatchPlan,
            onDismiss = viewModel::cancelMatchPlan,
        )
    }

    state.result?.let { result ->
        ResultDialog(
            title = "Restore issue · ${result.title}",
            message = result.message,
            success = result.success,
            onDismiss = viewModel::consumeResult,
        )
    }
}

/**
 * One quick action. Kept as data so [QuickActionRow] can re-flow it for narrow phones: four
 * buttons with text labels do not fit a 360 dp screen without truncating.
 */
private data class QuickAction(
    val icon: ImageVector,
    val label: String,
    val onClick: () -> Unit,
    val enabled: Boolean = true,
)

@Composable
private fun QuickActionRow(actions: List<QuickAction>) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val columns = if (maxWidth < 400.dp) 2 else actions.size
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            actions.chunked(columns).forEach { rowActions ->
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    rowActions.forEach { action ->
                        IconActionButton(
                            icon = action.icon,
                            label = action.label,
                            onClick = action.onClick,
                            modifier = Modifier.weight(1f),
                            enabled = action.enabled,
                        )
                    }
                    // Keep a short last row aligned with the grid instead of stretching it.
                    repeat(columns - rowActions.size) {
                        Spacer(Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun BoxWithSnackbar(
    snackbarHostState: SnackbarHostState,
    content: @Composable () -> Unit,
) {
    androidx.compose.foundation.layout.Box(Modifier.fillMaxSize()) {
        content()
        SnackbarHost(
            hostState = snackbarHostState,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(16.dp),
        )
    }
}

@Composable
private fun ShizukuConnectionCard(
    state: HomeUiState,
    onGrant: () -> Unit,
    onOpenDashboard: () -> Unit,
    onRefresh: () -> Unit,
) {
    val shizuku = state.shizuku
    GlassCard(glow = true) {
        Column {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = "SHIZUKU LINK",
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted,
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = shizuku.permissionLabel,
                        style = MaterialTheme.typography.titleLarge,
                        color = if (shizuku.ready) SuccessGreen else TextPrimary,
                        fontWeight = FontWeight.Bold,
                    )
                }
                StatusPill(
                    text = when {
                        shizuku.ready -> "Shell ready"
                        shizuku.running -> "No permission"
                        else -> "Service down"
                    },
                    color = when {
                        shizuku.ready -> SuccessGreen
                        shizuku.running -> WarnAmber
                        else -> NeonRed
                    },
                    pulsing = shizuku.running,
                )
            }

            Spacer(Modifier.height(10.dp))
            InfoRow("Server mode", shizuku.serverMode.label)
            InfoRow("Shizuku API", if (shizuku.running) "v${shizuku.apiVersion}" else "—")
            InfoRow("Server UID", if (shizuku.serverUid >= 0) shizuku.serverUid.toString() else "—")

            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                when {
                    !shizuku.installed -> NeonButton(
                        text = "Set up Shizuku",
                        onClick = onOpenDashboard,
                        modifier = Modifier.weight(1f),
                    )
                    shizuku.running && !shizuku.ready -> NeonButton(
                        text = "Grant permission",
                        onClick = onGrant,
                        modifier = Modifier.weight(1f),
                    )
                    shizuku.ready -> NeonButton(
                        text = "Open dashboard",
                        onClick = onOpenDashboard,
                        modifier = Modifier.weight(1f),
                    )
                    else -> NeonButton(
                        text = "Start Shizuku",
                        onClick = onOpenDashboard,
                        modifier = Modifier.weight(1f),
                    )
                }
                com.fixring.ffsensipro.ui.components.GhostButton(
                    text = "Re-check",
                    onClick = onRefresh,
                )
            }
        }
    }
}

@Composable
private fun DeviceCard(device: DeviceInfo?, onOpenPerformance: () -> Unit) {
    GlassCard {
        Column {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = "DEVICE",
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted,
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = device?.displayName ?: "Reading this phone…",
                        style = MaterialTheme.typography.titleLarge,
                        color = TextPrimary,
                        fontWeight = FontWeight.Bold,
                    )
                }
                MetaChip(text = device?.let { "Android ${it.androidRelease} · SDK ${it.sdkInt}" } ?: "—")
            }
            Spacer(Modifier.height(10.dp))
            InfoRow(
                label = "RAM",
                value = device?.let {
                    "${"%.1f".format(it.ramTotalGb)} GB · ${it.ramUsedPercent}% used"
                } ?: "—",
            )
            InfoRow(
                label = "Display",
                value = device?.let {
                    "${it.resolutionLabel} · ${it.densityDpi} dpi · ${it.refreshRateHz.toInt()} Hz"
                } ?: "—",
            )
            InfoRow(label = "CPU", value = device?.cpuLabel ?: "—")
            InfoRow(
                label = "Battery",
                value = device?.let {
                    "${it.batteryPercent}%${if (it.batteryCharging) " · charging" else ""}" +
                        (it.batteryTemperatureC?.let { temp -> " · ${temp.toInt()}°C" } ?: "")
                } ?: "—",
            )
            Spacer(Modifier.height(6.dp))
            com.fixring.ffsensipro.ui.components.NavRow(
                icon = Icons.Rounded.Speed,
                title = "Performance information",
                subtitle = "Refresh modes, memory, CPU and battery detail",
                onClick = onOpenPerformance,
            )
        }
    }
}

@Composable
private fun ActiveProfileCard(
    profile: SensitivityProfileEntity?,
    onOpenSensitivity: () -> Unit,
) {
    if (profile == null) {
        EmptyState(
            title = "No active profile",
            message = "Create a sensitivity profile to keep your settings documented.",
            icon = Icons.Rounded.Speed,
            action = {
                com.fixring.ffsensipro.ui.components.GhostButton(
                    text = "Open sensitivity",
                    onClick = onOpenSensitivity,
                )
            },
        )
        return
    }

    val values = profile.fieldValues()
    GlassCard {
        Column {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = "ACTIVE",
                        style = MaterialTheme.typography.labelMedium,
                        color = NeonRed,
                    )
                    Text(
                        text = profile.name,
                        style = MaterialTheme.typography.titleLarge,
                        color = TextPrimary,
                        fontWeight = FontWeight.Bold,
                    )
                }
                MetaChip(text = "avg ${values.values.average().toInt()}")
            }
            Spacer(Modifier.height(12.dp))
            SensitivityField.entries.forEach { field ->
                val value = profile.fieldValues()[field] ?: 0
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = field.label,
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                        modifier = Modifier.width(86.dp),
                    )
                    NeonMeter(
                        fraction = value / 100f,
                        modifier = Modifier.weight(1f),
                        height = 6.dp,
                    )
                    Spacer(Modifier.width(10.dp))
                    Text(
                        text = value.toString(),
                        style = MaterialTheme.typography.labelMedium,
                        color = TextPrimary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
            Spacer(Modifier.height(10.dp))
            com.fixring.ffsensipro.ui.components.GhostButton(
                text = "Edit in Sensitivity",
                onClick = onOpenSensitivity,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun MatchReadyCard(
    state: HomeUiState,
    onMatchReady: () -> Unit,
    onLaunch: () -> Unit,
    onStore: () -> Unit,
    onRefresh: () -> Unit,
) {
    val game = state.games.firstOrNull()

    GlassCard(contentPadding = PaddingValues(16.dp)) {
        Column {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = "MATCH READY",
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted,
                        letterSpacing = 1.2.sp,
                    )
                    Text(
                        text = game?.label ?: "Free Fire not detected",
                        style = MaterialTheme.typography.titleLarge,
                        color = TextPrimary,
                        fontWeight = FontWeight.Bold,
                    )
                }
                StatusPill(
                    text = if (game != null) "Detected" else "Missing",
                    color = if (game != null) SuccessGreen else WarnAmber,
                )
            }

            Spacer(Modifier.height(6.dp))
            Text(
                text = if (game != null) {
                    "Applies your reversible system tweaks, then opens the game with the normal " +
                        "launcher intent — no injection, no overlay."
                } else {
                    "Install Free Fire, then come back. FF SENSI PRO only opens the game with the " +
                        "same intent your home screen uses."
                },
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondary,
                lineHeight = 16.sp,
            )

            Spacer(Modifier.height(12.dp))
            if (game != null) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    NeonButton(
                        text = "Match ready",
                        icon = Icons.Rounded.PlayArrow,
                        onClick = onMatchReady,
                        modifier = Modifier.weight(1.3f),
                        loading = state.matchBusy,
                        enabled = !state.matchBusy,
                    )
                    GhostButton(
                        text = "Launch only",
                        onClick = onLaunch,
                        modifier = Modifier.weight(1f),
                        enabled = !state.matchBusy,
                    )
                }
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    NeonButton(
                        text = "Get Free Fire",
                        onClick = onStore,
                        modifier = Modifier.weight(1.3f),
                    )
                    GhostButton(
                        text = "Re-check",
                        icon = Icons.Rounded.Refresh,
                        onClick = onRefresh,
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            if (state.matchStatus != null) {
                Spacer(Modifier.height(8.dp))
                Text(
                    text = state.matchStatus,
                    style = MaterialTheme.typography.bodySmall,
                    color = NeonRed,
                )
            }
        }
    }
}
