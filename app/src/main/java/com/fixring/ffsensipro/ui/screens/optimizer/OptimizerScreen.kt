package com.fixring.ffsensipro.ui.screens.optimizer

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BatteryFull
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Memory
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Restore
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material.icons.rounded.Straighten
import androidx.compose.material.icons.rounded.Warning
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.fixring.ffsensipro.core.device.DeviceInfo
import com.fixring.ffsensipro.core.settings.ControlReading
import com.fixring.ffsensipro.core.settings.DensityControl
import com.fixring.ffsensipro.core.settings.OptimizationCategory
import com.fixring.ffsensipro.core.settings.ResolutionControl
import com.fixring.ffsensipro.core.settings.RiskLevel
import com.fixring.ffsensipro.core.settings.SettingControl
import com.fixring.ffsensipro.core.settings.SettingRegistry
import com.fixring.ffsensipro.data.db.SettingBackupEntity
import com.fixring.ffsensipro.domain.CheckStatus
import com.fixring.ffsensipro.domain.FpsReadiness
import com.fixring.ffsensipro.domain.ReadinessCheck
import com.fixring.ffsensipro.ui.ScreenFrame
import com.fixring.ffsensipro.ui.components.ConfirmDialog
import com.fixring.ffsensipro.ui.components.EmptyState
import com.fixring.ffsensipro.ui.components.GhostButton
import com.fixring.ffsensipro.ui.components.GlassCard
import com.fixring.ffsensipro.ui.components.HintBanner
import com.fixring.ffsensipro.ui.components.InfoRow
import com.fixring.ffsensipro.ui.components.LoadingBlock
import com.fixring.ffsensipro.ui.components.MetaChip
import com.fixring.ffsensipro.ui.components.NeonButton
import com.fixring.ffsensipro.ui.components.NeonMeter
import com.fixring.ffsensipro.ui.components.ResultDialog
import com.fixring.ffsensipro.ui.components.SectionHeader
import com.fixring.ffsensipro.ui.components.StatTile
import com.fixring.ffsensipro.ui.components.StatusPill
import com.fixring.ffsensipro.ui.components.ValueChip
import com.fixring.ffsensipro.ui.formatBytes
import com.fixring.ffsensipro.ui.formatRelative
import com.fixring.ffsensipro.ui.theme.NeonRed
import com.fixring.ffsensipro.ui.theme.SuccessGreen
import com.fixring.ffsensipro.ui.theme.TextMuted
import com.fixring.ffsensipro.ui.theme.TextPrimary
import com.fixring.ffsensipro.ui.theme.TextSecondary
import com.fixring.ffsensipro.ui.theme.WarnAmber

@Composable
fun OptimizerScreen(
    viewModel: OptimizerViewModel,
    onOpenShizuku: () -> Unit,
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
            title = "Optimizer",
            subtitle = "Reversible system tuning through Shizuku",
            trailing = {
                GhostButton(
                    text = "Log",
                    icon = Icons.Rounded.History,
                    onClick = onOpenLogs,
                )
            },
        ) {
            OptimizerTabBar(
                selected = state.tab,
                onSelect = viewModel::selectTab,
            )

            when (state.tab) {
                OptimizerTab.TOUCH -> ControlsTab(
                    modifier = Modifier.weight(1f),
                    category = OptimizationCategory.TOUCH,
                    controls = SettingRegistry.touchControls,
                    state = state,
                    viewModel = viewModel,
                    onOpenShizuku = onOpenShizuku,
                )
                OptimizerTab.DISPLAY -> ControlsTab(
                    modifier = Modifier.weight(1f),
                    category = OptimizationCategory.DISPLAY,
                    controls = SettingRegistry.displayControls,
                    state = state,
                    viewModel = viewModel,
                    onOpenShizuku = onOpenShizuku,
                )
                OptimizerTab.PERFORMANCE -> PerformanceTab(
                    modifier = Modifier.weight(1f),
                    state = state,
                    viewModel = viewModel,
                    onOpenLogs = onOpenLogs,
                )
            }
        }

        SnackbarHost(
            hostState = snackbarHostState,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(16.dp),
        )
    }

    val pending = state.pendingAction
    if (pending != null) {
        PendingActionDialog(
            action = pending,
            state = state,
            onConfirm = viewModel::confirmPending,
            onDismiss = viewModel::cancelPending,
        )
    }

    state.lastResult?.let { result ->
        ResultDialog(
            title = if (result.success) "Done · ${result.title}" else "Failed · ${result.title}",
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
private fun OptimizerTabBar(selected: OptimizerTab, onSelect: (OptimizerTab) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(Color.White.copy(alpha = 0.04f))
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        OptimizerTab.entries.forEach { tab ->
            val isSelected = tab == selected
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(11.dp))
                    .background(if (isSelected) NeonRed.copy(alpha = 0.18f) else Color.Transparent)
                    .clickable { onSelect(tab) }
                    .padding(vertical = 9.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = tab.label,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (isSelected) NeonRed else TextMuted,
                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                )
            }
        }
    }
}

@Composable
private fun ControlsTab(
    modifier: Modifier,
    category: OptimizationCategory,
    controls: List<SettingControl>,
    state: OptimizerUiState,
    viewModel: OptimizerViewModel,
    onOpenShizuku: () -> Unit,
) {
    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = category.label.uppercase(),
                        style = MaterialTheme.typography.labelMedium,
                        color = NeonRed,
                        letterSpacing = 1.4.sp,
                    )
                    Text(
                        text = category.blurb,
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                    )
                }
                StatusPill(
                    text = if (state.shizuku.ready) "Shell ready" else "No shell",
                    color = if (state.shizuku.ready) SuccessGreen else WarnAmber,
                    pulsing = state.shizuku.ready,
                )
            }
        }

        if (!state.shizuku.ready) {
            item {
                EmptyState(
                    title = "Shizuku needed",
                    message = state.error ?: "Grant Shizuku permission to read and change these settings.",
                    icon = Icons.Rounded.Shield,
                    action = {
                        NeonButton(
                            text = "Open Shizuku dashboard",
                            onClick = onOpenShizuku,
                        )
                    },
                )
            }
        } else if (state.loading && state.readings.isEmpty()) {
            item { LoadingBlock("Reading device settings…") }
        } else {
            items(controls, key = { it.id }) { control ->
                val reading = state.readings[control.id]
                if (reading != null && (reading.error != null || !reading.supported)) {
                    UnsupportedCard(control = control, reading = reading)
                } else {
                    ControlCard(
                        control = control,
                        reading = reading,
                        backup = state.backups[control.id],
                        value = viewModel.effectiveValue(control),
                        deviceInfo = state.deviceInfo,
                        busy = state.busyControlId == control.id,
                        savedValue = state.savedValues[control.id],
                        savedIsActive = viewModel.savedValueIsActive(control),
                        onValueChange = { viewModel.setDraft(control.id, it) },
                        onApply = { viewModel.requestApply(control) },
                        onRestore = { viewModel.requestRestore(control) },
                    )
                }
            }

            item {
                BulkActions(
                    state = state,
                    viewModel = viewModel,
                )
            }
        }
    }
}

@Composable
private fun UnsupportedCard(control: SettingControl, reading: ControlReading) {
    GlassCard(contentPadding = PaddingValues(14.dp)) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    Icons.Rounded.Warning,
                    contentDescription = null,
                    tint = WarnAmber,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    text = control.title,
                    style = MaterialTheme.typography.titleSmall,
                    color = TextPrimary,
                )
                Spacer(Modifier.weight(1f))
                MetaChip(text = "Unsupported")
            }
            Spacer(Modifier.height(6.dp))
            Text(
                text = "This firmware does not expose `${control.keyLabel}`, so FF SENSI PRO will not " +
                    "attempt to change it. Nothing was executed.",
                style = MaterialTheme.typography.bodySmall,
                color = TextMuted,
            )
            if (reading.error != null) {
                Spacer(Modifier.height(4.dp))
                Text(
                    text = reading.error,
                    style = MaterialTheme.typography.bodySmall,
                    color = WarnAmber,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 11.sp,
                )
            }
        }
    }
}

@Composable
private fun ControlCard(
    control: SettingControl,
    reading: ControlReading?,
    backup: SettingBackupEntity?,
    value: String,
    deviceInfo: DeviceInfo?,
    busy: Boolean,
    savedValue: String?,
    savedIsActive: Boolean,
    onValueChange: (String) -> Unit,
    onApply: () -> Unit,
    onRestore: () -> Unit,
) {
    val suggestions = suggestionsFor(control, deviceInfo)
    GlassCard(glow = reading?.overrideActive == true) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = control.title,
                        style = MaterialTheme.typography.titleMedium,
                        color = TextPrimary,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = control.keyLabel,
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                        fontFamily = FontFamily.Monospace,
                        fontSize = 10.5.sp,
                    )
                }
                if (savedValue != null && savedIsActive) {
                    MetaChip(text = "SAVED", color = SuccessGreen)
                    Spacer(Modifier.width(6.dp))
                }
                MetaChip(
                    text = control.risk.label,
                    color = if (control.risk == RiskLevel.MEDIUM) WarnAmber else TextSecondary,
                )
            }

            Spacer(Modifier.height(8.dp))
            Text(
                text = control.description,
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondary,
                lineHeight = 17.sp,
            )

            Spacer(Modifier.height(12.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color.White.copy(alpha = 0.04f))
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text("NOW", style = MaterialTheme.typography.labelSmall, color = TextMuted)
                    Text(
                        text = reading?.pretty ?: "—",
                        style = MaterialTheme.typography.titleSmall,
                        color = TextPrimary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                Icon(
                    Icons.Rounded.Straighten,
                    contentDescription = null,
                    tint = NeonRed.copy(alpha = 0.7f),
                    modifier = Modifier.size(16.dp),
                )
                Spacer(Modifier.width(6.dp))
                Column(Modifier.weight(1f)) {
                    Text("PROPOSED", style = MaterialTheme.typography.labelSmall, color = TextMuted)
                    Text(
                        text = control.pretty(value.ifBlank { null }),
                        style = MaterialTheme.typography.titleSmall,
                        color = NeonRed,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }

            if (suggestions.isNotEmpty()) {
                Spacer(Modifier.height(10.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    suggestions.forEach { suggestion ->
                        ValueChip(
                            text = suggestion,
                            selected = suggestion == value,
                            onClick = { onValueChange(suggestion) },
                        )
                    }
                }
            }

            Spacer(Modifier.height(8.dp))
            Text(
                text = control.applyCommand(if (value.ifBlank { null } != null) value else "…"),
                style = MaterialTheme.typography.bodySmall,
                color = TextMuted,
                fontFamily = FontFamily.Monospace,
                fontSize = 10.5.sp,
                maxLines = 1,
            )

            val caution = control.caution
            if (caution != null) {
                Spacer(Modifier.height(8.dp))
                HintBanner(
                    text = caution,
                    color = WarnAmber,
                    icon = Icons.Rounded.Info,
                )
            }

            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                NeonButton(
                    text = "Apply",
                    onClick = onApply,
                    modifier = Modifier.weight(1f),
                    loading = busy,
                    enabled = value.isNotBlank(),
                )
                GhostButton(
                    text = "Restore",
                    icon = Icons.Rounded.Restore,
                    onClick = onRestore,
                    enabled = backup != null && !busy,
                    tint = if (backup != null) NeonRed else TextMuted,
                )
            }
            if (savedValue != null) {
                Spacer(Modifier.height(6.dp))
                Text(
                    text = if (savedIsActive) {
                        "Saved setup: ${control.pretty(savedValue)} — active on this phone"
                    } else {
                        "Saved setup: ${control.pretty(savedValue)} — not active right now"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = if (savedIsActive) SuccessGreen else TextMuted,
                )
            }
            if (backup != null) {
                Spacer(Modifier.height(6.dp))
                Text(
                    text = "Saved stock value: ${control.pretty(backup.originalRaw)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
            }
        }
    }
}

@Composable
private fun BulkActions(state: OptimizerUiState, viewModel: OptimizerViewModel) {
    GlassCard(contentPadding = PaddingValues(16.dp)) {
        Column {
            SectionHeader(
                title = "Safety net",
                subtitle = "Backup stores the current values · Restore replays them",
            )
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GhostButton(
                    text = "Backup all",
                    icon = Icons.Rounded.Save,
                    onClick = { viewModel.requestBulk(PendingAction.BackupAll) },
                    modifier = Modifier.weight(1f),
                    enabled = state.shizuku.ready && !state.bulkBusy,
                    loading = state.bulkBusy,
                )
                GhostButton(
                    text = "Restore all",
                    icon = Icons.Rounded.Restore,
                    onClick = { viewModel.requestBulk(PendingAction.RestoreAll) },
                    modifier = Modifier.weight(1f),
                    enabled = state.shizuku.ready && state.backups.isNotEmpty() && !state.bulkBusy,
                )
            }
            if (state.savedValues.isNotEmpty()) {
                Spacer(Modifier.height(8.dp))
                NeonButton(
                    text = "Re-apply my saved setup (${state.savedValues.size})",
                    onClick = { viewModel.requestBulk(PendingAction.ReapplySaved) },
                    modifier = Modifier.fillMaxWidth(),
                    loading = state.bulkBusy,
                    enabled = state.shizuku.ready && !state.bulkBusy,
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    text = "Your applied values are stored on this phone and survive a restart " +
                        "or a reboot. This writes back only the rows that drifted.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
            }
            Spacer(Modifier.height(8.dp))
            GhostButton(
                text = "Reset every supported setting to stock",
                icon = Icons.Rounded.Refresh,
                onClick = { viewModel.requestBulk(PendingAction.ResetAll) },
                modifier = Modifier.fillMaxWidth(),
                enabled = state.shizuku.ready && !state.bulkBusy,
                tint = WarnAmber,
            )
        }
    }
}

@Composable
private fun PerformanceTab(
    modifier: Modifier,
    state: OptimizerUiState,
    viewModel: OptimizerViewModel,
    onOpenLogs: () -> Unit,
) {
    val device = state.deviceInfo
    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            HintBanner(
                text = "Performance data is read directly from Android APIs. This tab never changes " +
                    "anything and makes no FPS claim.",
                color = TextMuted,
                icon = Icons.Rounded.Info,
            )
        }
        item {
            ReadinessCard(state = state, onRun = viewModel::runReadinessCheck)
        }
        if (device == null) {
            if (state.loading) {
                item { LoadingBlock("Reading device telemetry…") }
            } else {
                item {
                    EmptyState(
                        title = "Telemetry unavailable",
                        message = "Android did not return device statistics on this pass. Re-read to try again.",
                        icon = Icons.Rounded.Info,
                        action = {
                            GhostButton(
                                text = "Re-read telemetry",
                                icon = Icons.Rounded.Refresh,
                                onClick = viewModel::refresh,
                            )
                        },
                    )
                }
            }
        } else {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    StatTile(
                        label = "RAM",
                        value = "${"%.1f".format(device.ramTotalGb)} GB",
                        caption = "${device.ramUsedPercent}% in use",
                        modifier = Modifier.weight(1f),
                    )
                    StatTile(
                        label = "Refresh",
                        value = "${device.refreshRateHz.toInt()} Hz",
                        caption = device.supportedRefreshRates.joinToString(" · "),
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    StatTile(
                        label = "CPU",
                        value = "${device.cpuCores} cores",
                        caption = device.cpuHardware ?: device.supportedAbis.firstOrNull(),
                        modifier = Modifier.weight(1f),
                    )
                    StatTile(
                        label = "Battery",
                        value = "${device.batteryPercent}%",
                        caption = if (device.batteryCharging) "charging" else "on battery",
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            item {
                GlassCard {
                    Column {
                        SectionHeader(title = "Memory", subtitle = "Live snapshot")
                        Spacer(Modifier.height(8.dp))
                        NeonMeter(
                            fraction = device.ramUsedPercent / 100f,
                            color = if (device.ramUsedPercent > 85) WarnAmber else NeonRed,
                        )
                        Spacer(Modifier.height(6.dp))
                        InfoRow("Total RAM", formatBytes(device.ramTotalBytes))
                        InfoRow(
                            "In use",
                            "${formatBytes(device.ramTotalBytes - device.ramAvailableBytes)} " +
                                "(${device.ramUsedPercent}%)",
                        )
                        InfoRow("Available", formatBytes(device.ramAvailableBytes))
                        InfoRow("Storage free", formatBytes(device.storageAvailableBytes))
                    }
                }
            }
            item {
                GlassCard {
                    Column {
                        SectionHeader(title = "Display", subtitle = "Panel capabilities")
                        Spacer(Modifier.height(8.dp))
                        InfoRow("Resolution", device.resolutionLabel)
                        InfoRow("Density", "${device.densityDpi} dpi · ${device.densityScale}×")
                        InfoRow("Logical size", "${device.widthDp} × ${device.heightDp} dp")
                        InfoRow("Current refresh", "${device.refreshRateHz} Hz")
                        InfoRow(
                            "Modes",
                            if (device.supportedRefreshRates.isEmpty()) {
                                "Not reported"
                            } else {
                                device.supportedRefreshRates.joinToString(", ") { "$it Hz" }
                            },
                        )
                    }
                }
            }
            item {
                GlassCard {
                    Column {
                        SectionHeader(title = "System", subtitle = "Reported by the platform")
                        Spacer(Modifier.height(8.dp))
                        InfoRow("Android", "${device.androidRelease} (SDK ${device.sdkInt})")
                        InfoRow("Manufacturer", device.manufacturer)
                        InfoRow("Brand", device.brand)
                        InfoRow("Model", device.model)
                        InfoRow("ABI", device.supportedAbis.joinToString(", "))
                        InfoRow("64-bit", if (device.is64Bit) "Yes" else "No")
                        InfoRow("CPU cores", device.cpuCores.toString())
                        device.cpuMaxFreqMhz?.let { InfoRow("Peak frequency", "$it MHz") }
                        device.batteryTemperatureC?.let {
                            InfoRow("Battery temp", "${"%.1f".format(it)} °C")
                        }
                    }
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    GhostButton(
                        text = "Re-read telemetry",
                        icon = Icons.Rounded.Refresh,
                        onClick = viewModel::refresh,
                        modifier = Modifier.weight(1f),
                    )
                    GhostButton(
                        text = "Execution log",
                        icon = Icons.Rounded.History,
                        onClick = onOpenLogs,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            item {
                Text(
                    text = "Last read ${formatRelative(state.lastReadingAt)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
            }
        }
    }
}

@Composable
private fun PendingActionDialog(
    action: PendingAction,
    state: OptimizerUiState,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    when (action) {
        is PendingAction.Apply -> {
            val control = SettingRegistry.byId(action.controlId)
            val reading = state.readings[action.controlId]
            ConfirmDialog(
                title = "Apply ${control?.title ?: "setting"}?",
                message = "This runs a single validated shell command through Shizuku. " +
                    "The current value is saved first so you can restore it.",
                confirmLabel = "Apply",
                details = buildList {
                    if (control != null) {
                        add("Command" to control.applyCommand(action.value))
                        add("Before" to (reading?.pretty ?: "—"))
                        add("After" to control.pretty(action.value))
                        add("Restore" to control.restoreHint)
                    }
                },
                onConfirm = onConfirm,
                onDismiss = onDismiss,
            )
        }
        is PendingAction.Restore -> {
            val control = SettingRegistry.byId(action.controlId)
            val backup = state.backups[action.controlId]
            ConfirmDialog(
                title = "Restore ${control?.title ?: "setting"}?",
                message = "This replays the value captured before FF SENSI PRO changed it.",
                confirmLabel = "Restore",
                details = buildList {
                    if (control != null) {
                        add(
                            "Command" to (
                                backup?.originalRaw?.let { control.applyCommand(it) }
                                    ?: control.resetCommand()
                                ),
                        )
                        add("Saved value" to control.pretty(backup?.originalRaw))
                        add("Currently" to (state.readings[action.controlId]?.pretty ?: "—"))
                    }
                },
                onConfirm = onConfirm,
                onDismiss = onDismiss,
            )
        }
        PendingAction.RestoreAll -> ConfirmDialog(
            title = "Restore all saved settings?",
            message = "Every captured stock value will be written back, then removed from the " +
                "backup vault. ${state.backups.size} setting(s) are saved.",
            confirmLabel = "Restore all",
            onConfirm = onConfirm,
            onDismiss = onDismiss,
        )
        PendingAction.BackupAll -> ConfirmDialog(
            title = "Backup current settings?",
            message = "Reads every supported setting and stores its current value. Nothing is changed.",
            confirmLabel = "Backup",
            onConfirm = onConfirm,
            onDismiss = onDismiss,
        )
        PendingAction.ReapplySaved -> ConfirmDialog(
            title = "Re-apply your saved setup?",
            message = "FF SENSI PRO remembers the value you applied for every row and writes " +
                "back only the ones that are not already at that value. Nothing you have never " +
                "applied is touched.",
            confirmLabel = "Re-apply",
            details = state.savedValues.entries
                .mapNotNull { (id, value) ->
                    SettingRegistry.byId(id)?.let { control ->
                        control.title to control.pretty(value)
                    }
                }
                .sortedBy { it.first },
            onConfirm = onConfirm,
            onDismiss = onDismiss,
        )
        PendingAction.ResetAll -> ConfirmDialog(
            title = "Reset every optimisation?",
            message = "All supported settings are sent back to their stock Android values and the " +
                "backup vault is cleared. This is the cleanest way back to defaults.",
            confirmLabel = "Reset all",
            destructive = true,
            onConfirm = onConfirm,
            onDismiss = onDismiss,
        )
    }
}

/**
 * Suggested values per control. Density / resolution / refresh rate are derived from what the
 * device actually reports so the chips can never offer an impossible value.
 */
private fun suggestionsFor(control: SettingControl, device: DeviceInfo?): List<String> {
    return when (control.id) {
        DensityControl.ID -> buildList {
            device?.let { add(it.densityDpi.toString()) }
            addAll(listOf("400", "440", "480", "520"))
        }.distinct()
        ResolutionControl.ID -> {
            val info = device ?: return emptyList()
            val width = info.screenWidthPx
            val height = info.screenHeightPx
            if (width <= 0 || height <= 0) return emptyList()
            listOf(1.0, 0.9, 0.85, 0.8).map { scale ->
                val w = (width * scale).toInt() / 2 * 2
                val h = (height * scale).toInt() / 2 * 2
                "${w}x${h}"
            }
        }
        "display.peak_refresh_rate" -> {
            val modes = device?.supportedRefreshRates.orEmpty().map { it.toString() }
            (modes + listOf("60", "90", "120")).distinct()
        }
        else -> control.suggestedValues
    }
}

/**
 * Honest frame-rate audit. It states the real ceiling (the lower of the panel and the game's
 * own cap) instead of promising a number the hardware cannot deliver.
 */
@Composable
private fun ReadinessCard(state: OptimizerUiState, onRun: () -> Unit) {
    val report = state.readiness
    GlassCard(glow = report != null && report.warningCount == 0) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = "FPS READINESS",
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted,
                        letterSpacing = 1.2.sp,
                    )
                    Text(
                        text = if (report == null) {
                            "Not checked yet"
                        } else {
                            val measured = if (report.measuredHz > 0) {
                                " · measured ${report.measuredHz} Hz"
                            } else {
                                ""
                            }
                            "Panel ${report.panelMaxHz} Hz · now ${report.currentHz} Hz$measured"
                        },
                        style = MaterialTheme.typography.titleMedium,
                        color = TextPrimary,
                        fontWeight = FontWeight.Bold,
                    )
                }
                if (report != null) {
                    StatusPill(
                        text = if (report.warningCount == 0) "Ready" else "${report.warningCount} check(s)",
                        color = if (report.warningCount == 0) SuccessGreen else WarnAmber,
                    )
                }
            }

            Spacer(Modifier.height(8.dp))
            Text(
                text = report?.summary
                    ?: "Checks the panel ceiling, thermal state, memory, storage, battery saver and " +
                    "refresh configuration, then tells you what is actually limiting you.",
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondary,
                lineHeight = 17.sp,
            )

            if (report != null) {
                Spacer(Modifier.height(10.dp))
                report.checks.forEach { check -> ReadinessCheckRow(check) }
            }

            Spacer(Modifier.height(12.dp))
            GhostButton(
                text = if (report == null) "Run readiness check" else "Re-run check",
                icon = Icons.Rounded.Refresh,
                onClick = onRun,
                modifier = Modifier.fillMaxWidth(),
                loading = state.readinessBusy,
            )
        }
    }
}

@Composable
private fun ReadinessCheckRow(check: ReadinessCheck) {
    val color = when (check.status) {
        CheckStatus.GOOD -> SuccessGreen
        CheckStatus.INFO -> TextSecondary
        CheckStatus.WARN -> WarnAmber
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 5.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Box(
            Modifier
                .padding(top = 6.dp)
                .size(7.dp)
                .clip(RoundedCornerShape(50))
                .background(color),
        )
        Spacer(Modifier.width(10.dp))
        Column {
            Text(
                text = check.title,
                style = MaterialTheme.typography.titleSmall,
                color = TextPrimary,
            )
            Text(
                text = check.detail,
                style = MaterialTheme.typography.bodySmall,
                color = TextMuted,
                lineHeight = 16.sp,
            )
        }
    }
}
