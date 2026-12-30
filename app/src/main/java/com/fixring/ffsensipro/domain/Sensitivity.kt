package com.fixring.ffsensipro.domain

/**
 * The six Free Fire sensitivity sliders this app organises.
 *
 * IMPORTANT: these are *user configurable recommendations*. The app never writes into the
 * game, never touches game memory and makes no claim about aim accuracy or headshots.
 * The tool's job is to help a player keep consistent, well documented profiles.
 */
enum class SensitivityField(
    val label: String,
    val shortLabel: String,
    val description: String,
) {
    GENERAL(
        label = "General",
        shortLabel = "GEN",
        description = "Camera movement while running, looting and hip-firing.",
    ),
    RED_DOT(
        label = "Red Dot",
        shortLabel = "RD",
        description = "Hip-fire camera speed with the red dot sight attached.",
    ),
    SCOPE_2X(
        label = "2X Scope",
        shortLabel = "2X",
        description = "Camera speed while aiming through the 2× scope.",
    ),
    SCOPE_4X(
        label = "4X Scope",
        shortLabel = "4X",
        description = "Camera speed while aiming through the 4× scope.",
    ),
    SNIPER(
        label = "Sniper Scope",
        shortLabel = "SR",
        description = "Camera speed inside the sniper scope for long-range flicks.",
    ),
    FREE_LOOK(
        label = "Free Look",
        shortLabel = "FL",
        description = "How fast the free-look button pans the camera around you.",
    ),
}

const val SENSITIVITY_MIN = 0
const val SENSITIVITY_MAX = 100

/** Immutable value holder for a full six-slider set. */
data class SensitivityValues(
    val general: Int = 60,
    val redDot: Int = 55,
    val scope2x: Int = 50,
    val scope4x: Int = 45,
    val sniper: Int = 35,
    val freeLook: Int = 65,
) {
    operator fun get(field: SensitivityField): Int = when (field) {
        SensitivityField.GENERAL -> general
        SensitivityField.RED_DOT -> redDot
        SensitivityField.SCOPE_2X -> scope2x
        SensitivityField.SCOPE_4X -> scope4x
        SensitivityField.SNIPER -> sniper
        SensitivityField.FREE_LOOK -> freeLook
    }

    fun with(field: SensitivityField, value: Int): SensitivityValues {
        val clamped = value.coerceIn(SENSITIVITY_MIN, SENSITIVITY_MAX)
        return when (field) {
            SensitivityField.GENERAL -> copy(general = clamped)
            SensitivityField.RED_DOT -> copy(redDot = clamped)
            SensitivityField.SCOPE_2X -> copy(scope2x = clamped)
            SensitivityField.SCOPE_4X -> copy(scope4x = clamped)
            SensitivityField.SNIPER -> copy(sniper = clamped)
            SensitivityField.FREE_LOOK -> copy(freeLook = clamped)
        }
    }

    val average: Int
        get() = (general + redDot + scope2x + scope4x + sniper + freeLook) / 6

    /** True when every slider sits inside the documented 0…100 range. */
    fun isValid(): Boolean = listOf(general, redDot, scope2x, scope4x, sniper, freeLook)
        .all { it in SENSITIVITY_MIN..SENSITIVITY_MAX }
}

/**
 * Starting points, not promises. Each preset is a documented recommendation the player can
 * load and then tune; nothing here is measured against the game.
 */
data class StarterPreset(
    val id: String,
    val name: String,
    val description: String,
    val values: SensitivityValues,
) {
    fun toEntity(profileName: String, notes: String = "", active: Boolean = false) =
        com.fixring.ffsensipro.data.db.SensitivityProfileEntity(
            name = profileName,
            general = values.general,
            redDot = values.redDot,
            scope2x = values.scope2x,
            scope4x = values.scope4x,
            sniper = values.sniper,
            freeLook = values.freeLook,
            notes = notes.ifBlank { description },
            isActive = active,
        )
}

object StarterPresets {
    val all: List<StarterPreset> = listOf(
        StarterPreset(
            id = "balanced",
            name = "Balanced",
            description = "Even values across the board. A neutral starting point for most screen sizes.",
            values = SensitivityValues(60, 55, 50, 45, 35, 65),
        ),
        StarterPreset(
            id = "duelist",
            name = "Close range duelist",
            description = "Higher general and red-dot values for fast close-quarter tracking.",
            values = SensitivityValues(78, 72, 58, 48, 30, 72),
        ),
        StarterPreset(
            id = "marksman",
            name = "Long range marksman",
            description = "Lower scope values for finer long-range control, snappier general movement.",
            values = SensitivityValues(68, 60, 44, 36, 22, 58),
        ),
        StarterPreset(
            id = "precision",
            name = "Low DPI precision",
            description = "For players on low density / small screens who want stable, predictable pans.",
            values = SensitivityValues(45, 42, 38, 34, 28, 50),
        ),
    )

    val balanced: StarterPreset get() = all[0]
}
