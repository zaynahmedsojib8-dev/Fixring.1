package com.fixring.ffsensipro.core.settings

/**
 * The complete, closed list of system knobs FF SENSI PRO is allowed to touch.
 *
 * Nothing else can be written from the app: the UI only renders controls from this list,
 * and [SystemSettingsController] refuses unknown control ids. That is what keeps the ADB
 * command manager safe — there is no free-text shell entry anywhere in the product.
 */
object SettingRegistry {

    // ---------------------------------------------------------------- Touch

    private val windowAnimation = SystemSettingControl(
        id = "touch.window_animation_scale",
        category = OptimizationCategory.TOUCH,
        title = "Window animation scale",
        description = "Duration of window open/close animations. Lower values make the UI commit " +
            "touches sooner because the system has less animation work in flight.",
        namespace = "global",
        key = "window_animation_scale",
        proposedValue = "0.5",
        valueType = ValueType.DECIMAL,
        numericRange = 0f..2f,
        unitSuffix = "×",
        suggestedValues = listOf("0", "0.5", "1.0"),
    )

    private val transitionAnimation = SystemSettingControl(
        id = "touch.transition_animation_scale",
        category = OptimizationCategory.TOUCH,
        title = "Transition animation scale",
        description = "Duration of activity transition animations. Reducing it trims perceived " +
            "input latency when switching between apps and back to the game.",
        namespace = "global",
        key = "transition_animation_scale",
        proposedValue = "0.5",
        valueType = ValueType.DECIMAL,
        numericRange = 0f..2f,
        unitSuffix = "×",
        suggestedValues = listOf("0", "0.5", "1.0"),
    )

    private val animatorDuration = SystemSettingControl(
        id = "touch.animator_duration_scale",
        category = OptimizationCategory.TOUCH,
        title = "Animator duration scale",
        description = "Duration of property animator runs. Lower values reduce frame work during " +
            "in-game overlays and notification shades.",
        namespace = "global",
        key = "animator_duration_scale",
        proposedValue = "0.5",
        valueType = ValueType.DECIMAL,
        numericRange = 0f..2f,
        unitSuffix = "×",
        suggestedValues = listOf("0", "0.5", "1.0"),
    )

    private val longPressTimeout = SystemSettingControl(
        id = "touch.long_press_timeout",
        category = OptimizationCategory.TOUCH,
        title = "Long-press timeout",
        description = "How long the system waits before turning a press into a long press. " +
            "A shorter timeout makes hold-to-aim and hold-to-fire gestures register faster.",
        namespace = "secure",
        key = "long_press_timeout",
        proposedValue = "300",
        valueType = ValueType.INTEGER,
        numericRange = 100f..1500f,
        unitSuffix = " ms",
        suggestedValues = listOf("250", "300", "400"),
    )

    private val pointerSpeed = SystemSettingControl(
        id = "touch.pointer_speed",
        category = OptimizationCategory.TOUCH,
        title = "Pointer speed",
        description = "System level pointer/mouse speed multiplier (-7 … 7). Some devices feed " +
            "this value into their touch sampling path, others ignore it completely.",
        namespace = "system",
        key = "pointer_speed",
        proposedValue = "1",
        valueType = ValueType.INTEGER,
        numericRange = -7f..7f,
        supportedWhenUnset = false,
        caution = "Only offered when your firmware actually defines this key. A value of 0 is " +
            "the stock default.",
        suggestedValues = listOf("-1", "0", "1", "2"),
    )

    private val touchExploration = SystemSettingControl(
        id = "touch.touch_exploration",
        category = OptimizationCategory.TOUCH,
        title = "Touch exploration service",
        description = "Accessibility explore-by-touch interception. Ensuring it stays off removes " +
            "an extra input filter from the gesture pipeline.",
        namespace = "secure",
        key = "touch_exploration_enabled",
        proposedValue = "0",
        valueType = ValueType.TOGGLE,
        suggestedValues = listOf("0", "1"),
        risk = RiskLevel.LOW,
        caution = "Leave this On if you rely on TalkBack or another screen reader.",
    )

    // -------------------------------------------------------------- Display

    val density = DensityControl()
    val resolution = ResolutionControl()

    private val peakRefreshRate = SystemSettingControl(
        id = "display.peak_refresh_rate",
        category = OptimizationCategory.DISPLAY,
        title = "Peak refresh rate",
        description = "Requests the highest refresh rate the panel can run at. Some games read " +
            "this hint when choosing their frame cap.",
        namespace = "system",
        key = "peak_refresh_rate",
        proposedValue = "120",
        valueType = ValueType.DECIMAL,
        numericRange = 30f..240f,
        unitSuffix = " Hz",
        caution = "Many OEM skins keep their own refresh-rate governor and will ignore this key. " +
            "The value is written and read back, but real panel behaviour stays under the vendor's control.",
        suggestedValues = listOf("60", "90", "120", "144"),
    )

    val touchControls: List<SettingControl> = listOf(
        windowAnimation,
        transitionAnimation,
        animatorDuration,
        longPressTimeout,
        pointerSpeed,
        touchExploration,
    )

    val displayControls: List<SettingControl> = listOf(
        density,
        resolution,
        peakRefreshRate,
    )

    val all: List<SettingControl> = touchControls + displayControls

    fun byId(id: String): SettingControl? = all.firstOrNull { it.id == id }

    fun byCategory(category: OptimizationCategory): List<SettingControl> =
        all.filter { it.category == category }
}
