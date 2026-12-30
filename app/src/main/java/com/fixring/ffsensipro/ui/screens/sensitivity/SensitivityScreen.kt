package com.fixring.ffsensipro.ui.screens.sensitivity

import android.content.Intent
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.fixring.ffsensipro.data.db.SensitivityProfileEntity
import com.fixring.ffsensipro.data.repo.fieldValues
import com.fixring.ffsensipro.data.repo.toValues
import com.fixring.ffsensipro.domain.SENSITIVITY_MAX
import com.fixring.ffsensipro.domain.SENSITIVITY_MIN
import com.fixring.ffsensipro.domain.SensitivityField
import com.fixring.ffsensipro.domain.SensitivityText
import com.fixring.ffsensipro.domain.StarterPreset
import com.fixring.ffsensipro.domain.StarterPresets
import com.fixring.ffsensipro.ui.ScreenFrame
import com.fixring.ffsensipro.ui.components.ConfirmDialog
import com.fixring.ffsensipro.ui.components.EmptyState
import com.fixring.ffsensipro.ui.components.GhostButton
import com.fixring.ffsensipro.ui.components.GlassCard
import com.fixring.ffsensipro.ui.components.HintBanner
import com.fixring.ffsensipro.ui.components.MetaChip
import com.fixring.ffsensipro.ui.components.NeonButton
import com.fixring.ffsensipro.ui.components.SectionHeader
import com.fixring.ffsensipro.ui.components.ValueChip
import com.fixring.ffsensipro.ui.theme.Charcoal
import com.fixring.ffsensipro.ui.theme.InkBlack
import com.fixring.ffsensipro.ui.theme.NeonRed
import com.fixring.ffsensipro.ui.theme.SuccessGreen
import com.fixring.ffsensipro.ui.theme.TextMuted
import com.fixring.ffsensipro.ui.theme.TextPrimary
import com.fixring.ffsensipro.ui.theme.TextSecondary

@Composable
fun SensitivityScreen(viewModel: SensitivityViewModel) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current

    fun copyProfileText(entity: SensitivityProfileEntity) {
        val text = SensitivityText.exportText(entity.name, entity.toValues())
        clipboard.setText(androidx.compose.ui.text.AnnotatedString(text))
        viewModel.notify("Copied ${entity.name} — type the six values in Free Fire.")
    }

    fun shareProfileText(entity: SensitivityProfileEntity) {
        val body = SensitivityText.shareText(entity.name, entity.toValues())
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, "FF SENSI PRO · ${entity.name}")
            putExtra(Intent.EXTRA_TEXT, body)
        }
        runCatching {
            context.startActivity(Intent.createChooser(intent, "Share sensitivity profile"))
        }
    }

    LaunchedEffect(state.message) {
        val message = state.message
        if (message != null) {
            snackbarHostState.showSnackbar(message)
            viewModel.consumeMessage()
        }
    }

    Box(Modifier.fillMaxSize()) {
        ScreenFrame(
            title = "Sensitivity",
            subtitle = "Profiles you control · recommendations, not guarantees",
            trailing = {
                GhostButton(
                    text = "New",
                    icon = Icons.Rounded.Add,
                    onClick = viewModel::createNew,
                )
            },
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item {
                    HintBanner(
                        text = "These are user-configurable starting points. Every slider is yours to " +
                            "tune; nothing here is measured against the game and no accuracy outcome is promised.",
                        color = NeonRed,
                        icon = Icons.Rounded.Info,
                    )
                }

                item {
                    GlassCard(contentPadding = PaddingValues(16.dp)) {
                        Column {
                            SectionHeader(
                                title = "How these reach the game",
                                subtitle = "Free Fire has no API for this app — you type them once",
                            )
                            Spacer(Modifier.height(10.dp))
                            SensitivityText.inGameSteps.forEachIndexed { index, step ->
                                Row(
                                    modifier = Modifier.padding(vertical = 3.dp),
                                    verticalAlignment = Alignment.Top,
                                ) {
                                    Text(
                                        text = "${index + 1}.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = NeonRed,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.width(18.dp),
                                    )
                                    Text(
                                        text = step,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = TextSecondary,
                                        lineHeight = 16.sp,
                                    )
                                }
                            }
                            Spacer(Modifier.height(10.dp))
                            Text(
                                text = "Tap \"Settings text\" on any profile to copy its six numbers.",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextMuted,
                            )
                        }
                    }
                }

                item {
                    SectionHeader(
                        title = "Recommended starting points",
                        subtitle = "Tap to open a prefilled draft you can adjust",
                    )
                }
                item {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        StarterPresets.all.forEach { preset ->
                            PresetChip(preset = preset, onClick = { viewModel.createFromPreset(preset) })
                        }
                    }
                }

                item {
                    SectionHeader(
                        title = "Your profiles",
                        subtitle = "${state.profiles.size} saved on this device",
                    )
                }

                if (state.profiles.isEmpty()) {
                    item {
                        EmptyState(
                            title = "No profiles yet",
                            message = "Create a profile or start from one of the presets above.",
                            icon = Icons.Rounded.Add,
                            action = {
                                NeonButton(
                                    text = "Create profile",
                                    icon = Icons.Rounded.Add,
                                    onClick = viewModel::createNew,
                                )
                            },
                        )
                    }
                } else {
                    items(state.profiles, key = { it.id }) { profile ->
                        ProfileCard(
                            profile = profile,
                            onActivate = { viewModel.activate(profile) },
                            onEdit = { viewModel.editProfile(profile) },
                            onDuplicate = { viewModel.duplicate(profile) },
                            onCopyText = { copyProfileText(profile) },
                            onShare = { shareProfileText(profile) },
                            onDelete = { viewModel.requestDelete(profile) },
                        )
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

    val draft = state.draft
    if (draft != null) {
        ProfileEditorSheet(
            draft = draft,
            busy = state.busy,
            nameError = state.nameError,
            onNameChange = viewModel::updateDraftName,
            onNotesChange = viewModel::updateDraftNotes,
            onValueChange = viewModel::updateDraftValue,
            onPreset = viewModel::applyPresetToDraft,
            onSave = viewModel::saveDraft,
            onDismiss = viewModel::dismissDraft,
        )
    }

    state.pendingDelete?.let { profile ->
        ConfirmDialog(
            title = "Delete profile?",
            message = "\"${profile.name}\" will be removed from this device. This cannot be undone.",
            confirmLabel = "Delete",
            destructive = true,
            onConfirm = viewModel::confirmDelete,
            onDismiss = viewModel::cancelDelete,
        )
    }
}

@Composable
private fun PresetChip(preset: StarterPreset, onClick: () -> Unit) {
    Column(
        modifier = Modifier
            .width(168.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(Color.White.copy(alpha = 0.04f))
            .border(1.dp, NeonRed.copy(alpha = 0.25f), RoundedCornerShape(18.dp))
            .clickable(onClick = onClick)
            .padding(14.dp),
    ) {
        Text(
            text = preset.name,
            style = MaterialTheme.typography.titleSmall,
            color = TextPrimary,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = preset.description,
            style = MaterialTheme.typography.bodySmall,
            color = TextMuted,
            maxLines = 3,
            lineHeight = 15.sp,
        )
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            preset.values.let { values ->
                listOf(
                    values.general,
                    values.redDot,
                    values.scope2x,
                    values.scope4x,
                    values.sniper,
                    values.freeLook,
                ).forEach { value ->
                    Text(
                        text = value.toString(),
                        style = MaterialTheme.typography.labelSmall,
                        color = NeonRed,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

@Composable
private fun ProfileCard(
    profile: SensitivityProfileEntity,
    onActivate: () -> Unit,
    onEdit: () -> Unit,
    onDuplicate: () -> Unit,
    onCopyText: () -> Unit,
    onShare: () -> Unit,
    onDelete: () -> Unit,
) {
    GlassCard(glow = profile.isActive) {
        Column {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = profile.name,
                        style = MaterialTheme.typography.titleLarge,
                        color = TextPrimary,
                        fontWeight = FontWeight.Bold,
                    )
                    if (profile.notes.isNotBlank()) {
                        Text(
                            text = profile.notes,
                            style = MaterialTheme.typography.bodySmall,
                            color = TextMuted,
                            maxLines = 2,
                        )
                    }
                }
                if (profile.isActive) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(SuccessGreen.copy(alpha = 0.12f))
                            .border(1.dp, SuccessGreen.copy(alpha = 0.4f), RoundedCornerShape(50))
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            Icons.Rounded.CheckCircle,
                            contentDescription = null,
                            tint = SuccessGreen,
                            modifier = Modifier.size(12.dp),
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = "ACTIVE",
                            style = MaterialTheme.typography.labelSmall,
                            color = SuccessGreen,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }

            Spacer(Modifier.height(12.dp))
            val values = profile.fieldValues()
            listOf(
                SensitivityField.GENERAL,
                SensitivityField.RED_DOT,
                SensitivityField.SCOPE_2X,
                SensitivityField.SCOPE_4X,
                SensitivityField.SNIPER,
                SensitivityField.FREE_LOOK,
            ).chunked(3).forEach { rowFields ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 3.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    rowFields.forEach { field ->
                        ValueTile(
                            label = field.shortLabel,
                            value = values[field] ?: 0,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            Spacer(Modifier.height(14.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (!profile.isActive) {
                    GhostButton(text = "Set active", onClick = onActivate, tint = SuccessGreen)
                }
                GhostButton(text = "Edit", icon = Icons.Rounded.Edit, onClick = onEdit)
                GhostButton(text = "Settings text", icon = Icons.Rounded.ContentCopy, onClick = onCopyText)
                GhostButton(text = "Share", icon = Icons.Rounded.Share, onClick = onShare)
                GhostButton(text = "Duplicate", onClick = onDuplicate)
                GhostButton(
                    text = "Delete",
                    icon = Icons.Rounded.Delete,
                    onClick = onDelete,
                    tint = NeonRed,
                )
            }
        }
    }
}

@Composable
private fun ValueTile(label: String, value: Int, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(Color.White.copy(alpha = 0.05f))
            .padding(horizontal = 10.dp, vertical = 8.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = TextMuted,
        )
        Text(
            text = value.toString(),
            style = MaterialTheme.typography.titleMedium,
            color = TextPrimary,
            fontWeight = FontWeight.Bold,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ProfileEditorSheet(
    draft: ProfileDraft,
    busy: Boolean,
    nameError: String?,
    onNameChange: (String) -> Unit,
    onNotesChange: (String) -> Unit,
    onValueChange: (SensitivityField, Int) -> Unit,
    onPreset: (StarterPreset) -> Unit,
    onSave: () -> Unit,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = InkBlack,
        scrimColor = Color.Black.copy(alpha = 0.7f),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
        ) {
            Text(
                text = if (draft.id == null) "NEW PROFILE" else "EDIT PROFILE",
                style = MaterialTheme.typography.labelMedium,
                color = NeonRed,
                letterSpacing = 1.4.sp,
            )
            Spacer(Modifier.height(8.dp))

            OutlinedTextField(
                value = draft.name,
                onValueChange = onNameChange,
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Profile name") },
                singleLine = true,
                isError = nameError != null,
                supportingText = nameError?.let { { Text(it, color = NeonRed) } },
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = NeonRed,
                    unfocusedBorderColor = Color.White.copy(alpha = 0.15f),
                    focusedLabelColor = NeonRed,
                    cursorColor = NeonRed,
                    focusedTextColor = TextPrimary,
                    unfocusedTextColor = TextPrimary,
                ),
            )

            Spacer(Modifier.height(14.dp))
            Text(
                text = "Recommended starting point",
                style = MaterialTheme.typography.labelMedium,
                color = TextMuted,
            )
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                StarterPresets.all.forEach { preset ->
                    ValueChip(
                        text = preset.name,
                        selected = draft.presetId == preset.id,
                        onClick = { onPreset(preset) },
                    )
                }
            }

            Spacer(Modifier.height(16.dp))
            SensitivityField.entries.forEach { field ->
                SliderRow(
                    field = field,
                    value = draft.values[field],
                    onValueChange = { onValueChange(field, it) },
                )
            }

            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = draft.notes,
                onValueChange = onNotesChange,
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Notes (optional)") },
                minLines = 2,
                maxLines = 3,
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = NeonRed,
                    unfocusedBorderColor = Color.White.copy(alpha = 0.15f),
                    focusedLabelColor = NeonRed,
                    cursorColor = NeonRed,
                    focusedTextColor = TextPrimary,
                    unfocusedTextColor = TextPrimary,
                ),
            )

            Spacer(Modifier.height(18.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                GhostButton(
                    text = "Cancel",
                    onClick = onDismiss,
                    modifier = Modifier.weight(1f),
                    tint = TextSecondary,
                )
                NeonButton(
                    text = if (draft.id == null) "Save profile" else "Update profile",
                    onClick = onSave,
                    modifier = Modifier.weight(1.4f),
                    loading = busy,
                    icon = Icons.Rounded.Save,
                )
            }
        }
    }
}

@Composable
private fun SliderRow(
    field: SensitivityField,
    value: Int,
    onValueChange: (Int) -> Unit,
) {
    Column(Modifier.padding(vertical = 2.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    text = field.label,
                    style = MaterialTheme.typography.titleSmall,
                    color = TextPrimary,
                )
                Text(
                    text = field.description,
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
            }
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(NeonRed.copy(alpha = 0.16f))
                    .padding(horizontal = 12.dp, vertical = 5.dp),
            ) {
                Text(
                    text = value.toString(),
                    style = MaterialTheme.typography.titleMedium,
                    color = NeonRed,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
        Text(
            text = field.tuningHint,
            style = MaterialTheme.typography.bodySmall,
            color = TextSecondary,
            fontSize = 11.sp,
            lineHeight = 15.sp,
            modifier = Modifier.padding(bottom = 2.dp),
        )
        Slider(
            value = value.toFloat(),
            onValueChange = { onValueChange(it.toInt()) },
            valueRange = SENSITIVITY_MIN.toFloat()..SENSITIVITY_MAX.toFloat(),
            steps = SENSITIVITY_MAX - SENSITIVITY_MIN - 1,
            colors = SliderDefaults.colors(
                thumbColor = NeonRed,
                activeTrackColor = NeonRed,
                inactiveTrackColor = Charcoal,
                activeTickColor = Color.Transparent,
                inactiveTickColor = Color.Transparent,
            ),
        )
    }
}
