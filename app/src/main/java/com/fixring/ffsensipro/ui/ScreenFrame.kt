package com.fixring.ffsensipro.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fixring.ffsensipro.ui.theme.TextMuted
import com.fixring.ffsensipro.ui.theme.TextPrimary

/** Widest the app content is allowed to become; extra width becomes side padding. */
private val MAX_CONTENT_WIDTH = 560.dp

/**
 * Shared screen chrome: status bar spacer, oversized screen title, optional subtitle and
 * a trailing slot. Keeps every tab visually aligned.
 *
 * The column is capped at [MAX_CONTENT_WIDTH] and centred, so the same layout looks right on a
 * small phone, a tall 20:9 phone, a foldable and a tablet instead of stretching one-handed
 * cards across a wide screen.
 */
@Composable
fun ScreenFrame(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    trailing: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        val sideInset = if (maxWidth > MAX_CONTENT_WIDTH) {
            (maxWidth - MAX_CONTENT_WIDTH) / 2
        } else {
            0.dp
        }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = sideInset),
        ) {
            Spacer(Modifier.windowInsetsTopHeight(WindowInsets.statusBars))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 20.dp, end = 20.dp, top = 10.dp, bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = title.uppercase(),
                        style = MaterialTheme.typography.headlineLarge.copy(letterSpacing = 1.5.sp),
                        color = TextPrimary,
                        fontWeight = FontWeight.Black,
                    )
                    if (subtitle != null) {
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = subtitle,
                            style = MaterialTheme.typography.bodySmall,
                            color = TextMuted,
                        )
                    }
                }
                if (trailing != null) trailing()
            }
            content()
        }
    }
}
