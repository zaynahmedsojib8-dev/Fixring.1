package com.fixring.ffsensipro.ui.components

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.fixring.ffsensipro.ui.theme.Charcoal
import com.fixring.ffsensipro.ui.theme.DangerRed
import com.fixring.ffsensipro.ui.theme.NeonRed
import com.fixring.ffsensipro.ui.theme.TextMuted
import com.fixring.ffsensipro.ui.theme.TextPrimary
import com.fixring.ffsensipro.ui.theme.TextSecondary

/**
 * Confirmation dialog used before *every* privileged write.
 * Shows what will run, what the current value is and what it becomes.
 */
@Composable
fun ConfirmDialog(
    title: String,
    message: String,
    confirmLabel: String = "Confirm",
    dismissLabel: String = "Cancel",
    destructive: Boolean = false,
    details: List<Pair<String, String>> = emptyList(),
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Charcoal,
        titleContentColor = TextPrimary,
        textContentColor = TextSecondary,
        shape = RoundedCornerShape(22.dp),
        modifier = Modifier.border(
            1.dp,
            if (destructive) DangerRed.copy(alpha = 0.35f) else NeonRed.copy(alpha = 0.30f),
            RoundedCornerShape(22.dp),
        ),
        title = {
            Text(
                text = title,
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
            )
        },
        text = {
            Column {
                Text(text = message, style = MaterialTheme.typography.bodyMedium)
                if (details.isNotEmpty()) {
                    Spacer(Modifier.height(12.dp))
                    details.forEach { (label, value) ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 3.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.bodySmall,
                                color = TextMuted,
                            )
                            Text(
                                text = value,
                                style = MaterialTheme.typography.bodySmall,
                                color = TextPrimary,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(start = 12.dp),
                            )
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onConfirm) {
                Text(
                    text = confirmLabel,
                    color = if (destructive) DangerRed else NeonRed,
                    fontWeight = FontWeight.Bold,
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(text = dismissLabel, color = TextMuted)
            }
        },
    )
}

/** Generic result dialog for apply / restore outcomes. */
@Composable
fun ResultDialog(
    title: String,
    message: String,
    success: Boolean,
    details: List<Pair<String, String>> = emptyList(),
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Charcoal,
        shape = RoundedCornerShape(22.dp),
        modifier = Modifier.border(
            1.dp,
            if (success) NeonRed.copy(alpha = 0.30f) else DangerRed.copy(alpha = 0.35f),
            RoundedCornerShape(22.dp),
        ),
        title = {
            Text(
                text = title,
                style = MaterialTheme.typography.titleLarge,
                color = if (success) TextPrimary else DangerRed,
                fontWeight = FontWeight.Bold,
            )
        },
        text = {
            Column {
                Text(text = message, style = MaterialTheme.typography.bodyMedium, color = TextSecondary)
                if (details.isNotEmpty()) {
                    Spacer(Modifier.height(12.dp))
                    details.forEach { (label, value) ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 3.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(label, style = MaterialTheme.typography.bodySmall, color = TextMuted)
                            Text(
                                text = value,
                                style = MaterialTheme.typography.bodySmall,
                                color = TextPrimary,
                                modifier = Modifier.padding(start = 12.dp),
                            )
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Close", color = NeonRed, fontWeight = FontWeight.Bold)
            }
        },
    )
}

/** Inline error surface (used when Shizuku is unavailable, or a command failed). */
@Composable
fun ErrorSurface(
    message: String,
    modifier: Modifier = Modifier,
    onRetry: (() -> Unit)? = null,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .border(1.dp, DangerRed.copy(alpha = 0.35f), RoundedCornerShape(16.dp))
            .padding(14.dp),
    ) {
        Text(
            text = "Something went wrong",
            style = MaterialTheme.typography.titleSmall,
            color = DangerRed,
            fontWeight = FontWeight.Bold,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = message,
            style = MaterialTheme.typography.bodySmall,
            color = TextSecondary,
        )
        if (onRetry != null) {
            Spacer(Modifier.height(8.dp))
            TextButton(onClick = onRetry) {
                Text("Try again", color = NeonRed, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}
