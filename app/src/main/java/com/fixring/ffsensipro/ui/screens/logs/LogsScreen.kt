package com.fixring.ffsensipro.ui.screens.logs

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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.fixring.ffsensipro.data.db.ExecutionLogEntity
import com.fixring.ffsensipro.ui.ScreenFrame
import com.fixring.ffsensipro.ui.components.ConfirmDialog
import com.fixring.ffsensipro.ui.components.EmptyState
import com.fixring.ffsensipro.ui.components.GhostButton
import com.fixring.ffsensipro.ui.components.GlassCard
import com.fixring.ffsensipro.ui.components.LoadingBlock
import com.fixring.ffsensipro.ui.formatTime
import com.fixring.ffsensipro.ui.theme.NeonRed
import com.fixring.ffsensipro.ui.theme.SuccessGreen
import com.fixring.ffsensipro.ui.theme.TextMuted
import com.fixring.ffsensipro.ui.theme.TextPrimary
import com.fixring.ffsensipro.ui.theme.TextSecondary

@Composable
fun LogsScreen(viewModel: LogsViewModel, onBack: () -> Unit) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()

    ScreenFrame(
        title = "Execution log",
        subtitle = "Every privileged command, with before and after values",
        trailing = {
            GhostButton(
                text = "Back",
                icon = Icons.Rounded.ArrowBack,
                onClick = onBack,
                tint = TextSecondary,
            )
        },
    ) {
        Box(Modifier.fillMaxSize()) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (state.logs.isNotEmpty()) {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "${state.logs.size} entries",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextMuted,
                            )
                            GhostButton(
                                text = "Clear",
                                icon = Icons.Rounded.Delete,
                                onClick = viewModel::requestClear,
                                tint = NeonRed,
                            )
                        }
                    }
                }

                when {
                    state.loading -> item { LoadingBlock("Loading history…") }
                    state.logs.isEmpty() -> item {
                        EmptyState(
                            title = "No commands yet",
                            message = "Apply or restore a setting from the Optimizer and it will appear here " +
                                "with the exact command that ran.",
                            icon = Icons.Rounded.History,
                        )
                    }
                    else -> items(state.logs, key = { it.id }) { log -> LogCard(log) }
                }
            }
        }
    }

    if (state.pendingClear) {
        ConfirmDialog(
            title = "Clear execution log?",
            message = "All ${state.logs.size} recorded commands will be deleted from this device.",
            confirmLabel = "Clear log",
            destructive = true,
            onConfirm = viewModel::confirmClear,
            onDismiss = viewModel::cancelClear,
        )
    }
}

@Composable
private fun LogCard(log: ExecutionLogEntity) {
    GlassCard(contentPadding = PaddingValues(14.dp)) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = if (log.success) Icons.Rounded.CheckCircle else Icons.Rounded.Warning,
                    contentDescription = null,
                    tint = if (log.success) SuccessGreen else NeonRed,
                    modifier = Modifier.size(15.dp),
                )
                Spacer(Modifier.width(7.dp))
                Text(
                    text = log.title,
                    style = MaterialTheme.typography.titleSmall,
                    color = TextPrimary,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = formatTime(log.timestamp),
                    style = MaterialTheme.typography.labelSmall,
                    color = TextMuted,
                )
            }

            Spacer(Modifier.height(8.dp))
            Text(
                text = log.command.ifBlank { "(no command)" },
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondary,
                fontFamily = FontFamily.Monospace,
                fontSize = 10.5.sp,
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(androidx.compose.ui.graphics.Color.Black.copy(alpha = 0.35f))
                    .padding(8.dp),
            )

            Spacer(Modifier.height(6.dp))
            Row {
                Text(
                    text = "before ${log.previousValue ?: "stock"}",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextMuted,
                )
                Spacer(Modifier.width(10.dp))
                Text(
                    text = "→ after ${log.newValue ?: "unset"}",
                    style = MaterialTheme.typography.labelSmall,
                    color = NeonRed,
                )
            }
            if (log.message.isNotBlank()) {
                Spacer(Modifier.height(4.dp))
                Text(
                    text = log.message,
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                    lineHeight = 15.sp,
                )
            }
        }
    }
}
