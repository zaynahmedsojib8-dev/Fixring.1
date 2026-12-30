package com.fixring.ffsensipro.ui

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

fun formatBytes(bytes: Long): String {
    if (bytes <= 0L) return "—"
    val gb = bytes / 1024.0 / 1024.0 / 1024.0
    return if (gb >= 1.0) {
        String.format(Locale.US, "%.1f GB", gb)
    } else {
        val mb = bytes / 1024.0 / 1024.0
        String.format(Locale.US, "%.0f MB", mb)
    }
}

fun formatTime(timestamp: Long): String {
    if (timestamp <= 0L) return "never"
    val formatter = SimpleDateFormat("dd MMM · HH:mm", Locale.getDefault())
    return formatter.format(Date(timestamp))
}

fun formatRelative(timestamp: Long): String {
    if (timestamp <= 0L) return "never"
    val diff = System.currentTimeMillis() - timestamp
    val minutes = diff / 60_000L
    return when {
        minutes < 1 -> "just now"
        minutes < 60 -> "$minutes min ago"
        minutes < 1440 -> "${minutes / 60} h ago"
        else -> "${minutes / 1440} d ago"
    }
}

fun percentageLabel(value: Int): String = "$value%"

fun fractionLabel(value: Int): String =
    "${(value.coerceIn(0, 100) / 100.0 * 100).roundToInt()}%"
