package com.fixring.ffsensipro.domain

/**
 * Turns a profile into plain text the player can retype in the game, copy to another phone or
 * share with a friend.
 *
 * Deliberately plain text with no shell tricks: Free Fire offers no API for this app to write
 * sensitivity values, so the honest workflow is "read here, type there".
 */
object SensitivityText {

    /** Where each value goes inside the game's own settings screen. */
    val inGameSteps: List<String> = listOf(
        "Open Free Fire → tap the gear icon (Settings).",
        "Go to the Sensitivity tab.",
        "Set General, Red Dot, 2X, 4X and Sniper to the numbers below.",
        "Open Advanced / Free Look and set it too.",
        "Play one Training match, then come back and adjust in steps of 5.",
    )

    fun exportText(profileName: String, values: SensitivityValues): String {
        val name = profileName.trim().ifEmpty { "Profile" }
        val lines = listOf(
            "FF SENSI PRO · $name",
            "General: ${values.general}",
            "Red Dot: ${values.redDot}",
            "2X: ${values.scope2x}",
            "4X: ${values.scope4x}",
            "Sniper: ${values.sniper}",
            "Free Look: ${values.freeLook}",
        )
        return lines.joinToString("\n")
    }

    fun shareText(profileName: String, values: SensitivityValues): String =
        exportText(profileName, values) +
            "\n\nType these values in Free Fire → Settings → Sensitivity. " +
            "Recommendations only: no app can apply them for you and no accuracy is promised."
}
