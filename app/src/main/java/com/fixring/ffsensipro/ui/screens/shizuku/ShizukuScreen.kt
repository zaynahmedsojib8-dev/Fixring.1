package com.fixring.ffsensipro.ui.screens.shizuku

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
import androidx.compose.material.icons.rounded.Android
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material.icons.rounded.Wifi
import androidx.compose.material3.Icon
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.fixring.ffsensipro.core.shizuku.PermissionState
import com.fixring.ffsensipro.ui.ScreenFrame
import com.fixring.ffsensipro.ui.components.GhostButton
import com.fixring.ffsensipro.ui.components.GlassCard
import com.fixring.ffsensipro.ui.components.HintBanner
import com.fixring.ffsensipro.ui.components.InfoRow
import com.fixring.ffsensipro.ui.components.NeonButton
import com.fixring.ffsensipro.ui.components.PulseDot
import com.fixring.ffsensipro.ui.components.SectionHeader
import com.fixring.ffsensipro.ui.components.StatusPill
import com.fixring.ffsensipro.ui.formatTime
import com.fixring.ffsensipro.ui.theme.Charcoal
import com.fixring.ffsensipro.ui.theme.NeonRed
import com.fixring.ffsensipro.ui.theme.SuccessGreen
import com.fixring.ffsensipro.ui.theme.TextMuted
import com.fixring.ffsensipro.ui.theme.TextPrimary
import com.fixring.ffsensipro.ui.theme.TextSecondary
import com.fixring.ffsensipro.ui.theme.WarnAmber

@Composable
fun ShizukuScreen(
    viewModel: ShizukuViewModel,
    onOpenOptimizer: () -> Unit,
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }
    val clipboard = LocalClipboardManager.current

    LaunchedEffect(state.message) {
        val message = state.message
        if (message != null) {
            snackbarHostState.showSnackbar(message)
            viewModel.consumeMessage()
        }
    }

    Box(Modifier.fillMaxSize()) {
        ScreenFrame(
            title = "Shizuku",
            subtitle = "Official Shizuku API · no root, no bypass",
            trailing = {
                GhostButton(
                    text = "Re-check",
                    icon = Icons.Rounded.Refresh,
                    onClick = viewModel::refresh,
                    loading = state.checking,
                )
            },
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item { StatusHeroCard(state = state, viewModel = viewModel) }

                item {
                    SectionHeader(
                        title = "Connection report",
                        subtitle = "Read from Shizuku's public API",
                    )
                }
                item {
                    val snapshot = state.snapshot
                    GlassCard {
                        Column {
                            InfoRow("Shizuku installed", if (snapshot.installed) "Yes" else "No")
                            InfoRow("App version", snapshot.installedVersion ?: "—")
                            InfoRow(
                                "Service",
                                if (snapshot.running) "Running" else "Offline",
                                valueColor = if (snapshot.running) SuccessGreen else WarnAmber,
                            )
                            InfoRow(
                                "Permission",
                                when (snapshot.permission) {
                                    PermissionState.GRANTED -> "Granted"
                                    PermissionState.DENIED -> "Denied"
                                    PermissionState.NOT_REQUESTED -> "Not requested"
                                    PermissionState.UNKNOWN -> "Unknown"
                                },
                                valueColor = if (snapshot.permission == PermissionState.GRANTED) {
                                    SuccessGreen
                                } else {
                                    WarnAmber
                                },
                            )
                            InfoRow(
                                "ADB service status",
                                when {
                                    snapshot.serverMode.label == "Root shell" -> "Root shell (not required)"
                                    snapshot.running -> "ADB / wireless shell online"
                                    else -> "Not connected"
                                },
                            )
                            InfoRow("Shizuku API", if (snapshot.running) "v${snapshot.apiVersion}" else "—")
                            InfoRow(
                                "Server UID",
                                if (snapshot.serverUid >= 0) snapshot.serverUid.toString() else "—",
                            )
                            InfoRow("Last check", formatTime(snapshot.lastCheckedAt))
                            snapshot.error?.let {
                                InfoRow("Last error", it, valueColor = WarnAmber)
                            }
                        }
                    }
                }

                item {
                    SectionHeader(
                        title = "Activation guide",
                        subtitle = "Two supported ways to start Shizuku",
                    )
                }
                item {
                    GlassCard {
                        Column {
                            GuideStep(
                                index = 1,
                                title = "Install Shizuku",
                                body = "Install the official Shizuku app, then enable Developer options.",
                                done = state.snapshot.installed,
                                actions = {
                                    GhostButton(
                                        text = "Play Store",
                                        onClick = viewModel::openPlayStore,
                                    )
                                    GhostButton(
                                        text = "Developer options",
                                        onClick = viewModel::openDeveloperOptions,
                                    )
                                },
                            )
                            GuideStep(
                                index = 2,
                                title = "Start the service",
                                body = "Android 11+: Developer options → Wireless debugging → pair, then " +
                                    "start Shizuku from its own app. On older versions use USB ADB.",
                                done = state.snapshot.running,
                                actions = {
                                    GhostButton(
                                        text = "Open Shizuku",
                                        icon = Icons.Rounded.PlayArrow,
                                        onClick = viewModel::openShizukuApp,
                                    )
                                    GhostButton(
                                        text = "Developer options",
                                        onClick = viewModel::openDeveloperOptions,
                                    )
                                },
                            )
                            GuideStep(
                                index = 3,
                                title = "Grant permission to FF SENSI PRO",
                                body = "Shizuku shows its own system-level dialog. FF SENSI PRO can only " +
                                    "run shell commands after you approve it.",
                                done = state.snapshot.permission == PermissionState.GRANTED,
                                actions = {
                                    NeonButton(
                                        text = "Grant permission",
                                        onClick = viewModel::requestPermission,
                                        enabled = state.snapshot.running,
                                    )
                                },
                            )
                            GuideStep(
                                index = 4,
                                title = "Run the optimiser",
                                body = "Every change is validated, confirmed and reversible.",
                                done = state.snapshot.ready,
                                showDivider = false,
                                actions = {
                                    GhostButton(
                                        text = "Open optimiser",
                                        onClick = onOpenOptimizer,
                                    )
                                },
                            )
                        }
                    }
                }

                item {
                    GlassCard(contentPadding = PaddingValues(16.dp)) {
                        Column {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    Icons.Rounded.Terminal,
                                    contentDescription = null,
                                    tint = NeonRed,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    text = "USB ADB starter command",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = TextPrimary,
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            Text(
                                text = ShizukuViewModel.ADB_START_COMMAND,
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 11.sp,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color.Black.copy(alpha = 0.4f))
                                    .padding(10.dp),
                            )
                            Spacer(Modifier.height(10.dp))
                            GhostButton(
                                text = "Copy command",
                                icon = Icons.Rounded.ContentCopy,
                                onClick = {
                                    clipboard.setText(AnnotatedString(ShizukuViewModel.ADB_START_COMMAND))
                                },
                            )
                        }
                    }
                }

                item {
                    SectionHeader(title = "Device context", subtitle = "Compatibility check")
                }
                item {
                    GlassCard {
                        Column {
                            InfoRow("Android", state.deviceInfo?.let { "${it.androidRelease} (SDK ${it.sdkInt})" } ?: "—")
                            InfoRow(
                                "Device",
                                state.deviceInfo?.let { "${it.manufacturer} ${it.model}" } ?: "—",
                            )
                            InfoRow("Shizuku minimum", "Android 8.0 (API 26) or newer")
                            InfoRow(
                                "This device",
                                if ((state.deviceInfo?.sdkInt ?: 26) >= 26) "Compatible" else "Not supported",
                                valueColor = if ((state.deviceInfo?.sdkInt ?: 26) >= 26) SuccessGreen else WarnAmber,
                            )
                        }
                    }
                }

                item {
                    SectionHeader(title = "Troubleshooting", subtitle = "What each state means")
                }
                item {
                    GlassCard {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            TroubleRow(
                                title = "Permission revoked",
                                body = "Android can revoke Shizuku permission after a reboot or an app " +
                                    "update. Tap Grant permission again — saved backups stay untouched.",
                            )
                            TroubleRow(
                                title = "Service offline",
                                body = "Shizuku must be restarted after every reboot. Open the Shizuku app " +
                                    "and start it over wireless debugging.",
                            )
                            TroubleRow(
                                title = "Command rejected",
                                body = "A shell error is captured verbatim in the execution log. Nothing is " +
                                    "retried silently.",
                            )
                        }
                    }
                }

                item {
                    HintBanner(
                        text = "FF SENSI PRO never asks for root and never disables SELinux or Play Protect. " +
                            "The app only sends validated `settings` / `wm` commands through the Shizuku " +
                            "server you authorised.",
                        color = TextMuted,
                        icon = Icons.Rounded.Lock,
                    )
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
}

@Composable
private fun StatusHeroCard(state: ShizukuUiState, viewModel: ShizukuViewModel) {
    val snapshot = state.snapshot
    GlassCard(glow = snapshot.ready) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                PulseDot(
                    color = when {
                        snapshot.ready -> SuccessGreen
                        snapshot.running -> WarnAmber
                        else -> NeonRed
                    },
                    active = snapshot.running,
                    size = 12.dp,
                )
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        text = when {
                            snapshot.ready -> "SHELL ACCESS ACTIVE"
                            snapshot.running -> "SERVICE UP · NO PERMISSION"
                            snapshot.installed -> "SERVICE OFFLINE"
                            else -> "SHIZUKU NOT INSTALLED"
                        },
                        style = MaterialTheme.typography.titleMedium,
                        color = if (snapshot.ready) SuccessGreen else TextPrimary,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = snapshot.serverMode.label,
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                    )
                }
                StatusPill(
                    text = if (snapshot.ready) "Ready" else "Idle",
                    color = if (snapshot.ready) SuccessGreen else WarnAmber,
                    pulsing = snapshot.running,
                )
            }

            Spacer(Modifier.height(14.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                when {
                    !snapshot.installed -> NeonButton(
                        text = "Install Shizuku",
                        icon = Icons.Rounded.Android,
                        onClick = viewModel::openPlayStore,
                        modifier = Modifier.weight(1f),
                    )
                    snapshot.running && !snapshot.ready -> NeonButton(
                        text = "Grant permission",
                        icon = Icons.Rounded.Shield,
                        onClick = viewModel::requestPermission,
                        modifier = Modifier.weight(1f),
                    )
                    else -> NeonButton(
                        text = "Open Shizuku",
                        icon = Icons.Rounded.Shield,
                        onClick = viewModel::openShizukuApp,
                        modifier = Modifier.weight(1f),
                    )
                }
                GhostButton(
                    text = "Wireless debugging",
                    icon = Icons.Rounded.Wifi,
                    onClick = viewModel::openDeveloperOptions,
                )
            }
        }
    }
}

@Composable
private fun GuideStep(
    index: Int,
    title: String,
    body: String,
    done: Boolean,
    showDivider: Boolean = true,
    actions: @Composable () -> Unit,
) {
    Row {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                modifier = Modifier
                    .size(26.dp)
                    .clip(RoundedCornerShape(50))
                    .background(if (done) SuccessGreen.copy(alpha = 0.18f) else Charcoal)
                    .padding(1.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = if (done) "✓" else index.toString(),
                    style = MaterialTheme.typography.labelMedium,
                    color = if (done) SuccessGreen else TextMuted,
                    fontWeight = FontWeight.Bold,
                )
            }
            if (showDivider) {
                Box(
                    Modifier
                        .width(1.dp)
                        .height(84.dp)
                        .background(Color.White.copy(alpha = 0.08f)),
                )
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                color = if (done) SuccessGreen else TextPrimary,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = body,
                style = MaterialTheme.typography.bodySmall,
                color = TextMuted,
                lineHeight = 16.sp,
            )
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                actions()
            }
            if (showDivider) Spacer(Modifier.height(14.dp))
        }
    }
}

@Composable
private fun TroubleRow(title: String, body: String) {
    Row {
        Icon(
            Icons.Rounded.Info,
            contentDescription = null,
            tint = NeonRed.copy(alpha = 0.8f),
            modifier = Modifier
                .padding(top = 2.dp)
                .size(14.dp),
        )
        Spacer(Modifier.width(8.dp))
        Column {
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                color = TextPrimary,
            )
            Text(
                text = body,
                style = MaterialTheme.typography.bodySmall,
                color = TextMuted,
                lineHeight = 16.sp,
            )
        }
    }
}
