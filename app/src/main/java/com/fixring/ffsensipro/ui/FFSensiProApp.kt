package com.fixring.ffsensipro.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.fixring.ffsensipro.AppContainer
import com.fixring.ffsensipro.ui.components.AtmosphereBackground
import com.fixring.ffsensipro.ui.screens.home.HomeScreen
import com.fixring.ffsensipro.ui.screens.home.HomeViewModel
import com.fixring.ffsensipro.ui.screens.logs.LogsScreen
import com.fixring.ffsensipro.ui.screens.logs.LogsViewModel
import com.fixring.ffsensipro.ui.screens.optimizer.OptimizerScreen
import com.fixring.ffsensipro.ui.screens.optimizer.OptimizerViewModel
import com.fixring.ffsensipro.ui.screens.sensitivity.SensitivityScreen
import com.fixring.ffsensipro.ui.screens.sensitivity.SensitivityViewModel
import com.fixring.ffsensipro.ui.screens.settings.SettingsScreen
import com.fixring.ffsensipro.ui.screens.settings.SettingsViewModel
import com.fixring.ffsensipro.ui.screens.shizuku.ShizukuScreen
import com.fixring.ffsensipro.ui.screens.shizuku.ShizukuViewModel
import com.fixring.ffsensipro.ui.theme.NeonRed
import com.fixring.ffsensipro.ui.theme.TextMuted

enum class Destination(
    val route: String,
    val label: String,
    val icon: ImageVector,
) {
    HOME("home", "Home", Icons.Rounded.Home),
    SENSITIVITY("sensitivity", "Sensi", Icons.Rounded.Tune),
    OPTIMIZER("optimizer", "Optimizer", Icons.Rounded.Speed),
    SHIZUKU("shizuku", "Shizuku", Icons.Rounded.Shield),
    SETTINGS("settings", "Settings", Icons.Rounded.Settings),
    ;

    companion object {
        val bottomBar: List<Destination> = listOf(HOME, SENSITIVITY, OPTIMIZER, SHIZUKU, SETTINGS)
        const val LOGS: String = "logs"
        const val TRAINER: String = "trainer"
    }
}

@Composable
fun FFSensiProApp(container: AppContainer) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route

    AtmosphereBackground {
        Column(Modifier.fillMaxSize()) {
            NavHost(
                navController = navController,
                startDestination = Destination.HOME.route,
                modifier = Modifier.weight(1f),
            ) {
                composable(Destination.HOME.route) {
                    val viewModel: HomeViewModel = viewModel(
                        factory = HomeViewModel.factory(container),
                    )
                    HomeScreen(
                        viewModel = viewModel,
                        onNavigate = navController::navigateToTab,
                        onOpenTrainer = { navController.navigate(Destination.TRAINER) },
                    )
                }
                composable(Destination.SENSITIVITY.route) {
                    val viewModel: SensitivityViewModel = viewModel(
                        factory = SensitivityViewModel.factory(container),
                    )
                    SensitivityScreen(viewModel = viewModel)
                }
                composable(Destination.OPTIMIZER.route) {
                    val viewModel: OptimizerViewModel = viewModel(
                        factory = OptimizerViewModel.factory(container),
                    )
                    OptimizerScreen(
                        viewModel = viewModel,
                        onOpenShizuku = { navController.navigateToTab(Destination.SHIZUKU.route) },
                        onOpenLogs = { navController.navigate(Destination.LOGS) },
                    )
                }
                composable(Destination.SHIZUKU.route) {
                    val viewModel: ShizukuViewModel = viewModel(
                        factory = ShizukuViewModel.factory(container),
                    )
                    ShizukuScreen(
                        viewModel = viewModel,
                        onOpenOptimizer = { navController.navigateToTab(Destination.OPTIMIZER.route) },
                    )
                }
                composable(Destination.SETTINGS.route) {
                    val viewModel: SettingsViewModel = viewModel(
                        factory = SettingsViewModel.factory(container),
                    )
                    SettingsScreen(
                        viewModel = viewModel,
                        onOpenLogs = { navController.navigate(Destination.LOGS) },
                    )
                }
                composable(Destination.TRAINER) {
                    val viewModel: com.fixring.ffsensipro.ui.screens.trainer.AimTrainerViewModel =
                        viewModel(
                            factory = com.fixring.ffsensipro.ui.screens.trainer.AimTrainerViewModel
                                .factory(container),
                        )
                    com.fixring.ffsensipro.ui.screens.trainer.AimTrainerScreen(
                        viewModel = viewModel,
                        onBack = { navController.popBackStack() },
                    )
                }
                composable(Destination.LOGS) {
                    val viewModel: LogsViewModel = viewModel(
                        factory = LogsViewModel.factory(container),
                    )
                    LogsScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                }
            }

            FFBottomBar(
                currentRoute = currentRoute,
                onSelect = navController::navigateToTab,
            )
        }
    }
}

private fun NavHostController.navigateToTab(route: String) {
    navigate(route) {
        popUpTo(graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}

/**
 * Sub-screens belong to a tab: the trainer is opened from Home and the log from the Optimizer,
 * so the bar keeps that tab highlighted instead of showing nothing selected.
 */
private fun tabRouteFor(currentRoute: String?): String? = when (currentRoute) {
    Destination.TRAINER -> Destination.HOME.route
    Destination.LOGS -> Destination.OPTIMIZER.route
    else -> currentRoute
}

@Composable
private fun FFBottomBar(currentRoute: String?, onSelect: (String) -> Unit) {
    val haptics = LocalHapticFeedback.current
    val activeTabRoute = tabRouteFor(currentRoute)
    Column {
        Box(
            Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(
                    Brush.horizontalGradient(
                        listOf(Color.Transparent, NeonRed.copy(alpha = 0.45f), Color.Transparent),
                    ),
                ),
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Color(0xF20A0A0D))
                .navigationBarsPadding()
                .padding(horizontal = 6.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Destination.bottomBar.forEach { destination ->
                val selected = activeTabRoute == destination.route
                val iconTint by animateColorAsState(
                    targetValue = if (selected) NeonRed else TextMuted,
                    label = "nav-tint",
                )
                val scale by animateFloatAsState(
                    targetValue = if (selected) 1.08f else 1f,
                    label = "nav-scale",
                )
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(14.dp))
                        .clickable {
                            if (!selected) {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                onSelect(destination.route)
                            }
                        }
                        .padding(vertical = 6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        if (selected) {
                            Box(
                                Modifier
                                    .size(width = 44.dp, height = 30.dp)
                                    .clip(RoundedCornerShape(50))
                                    .background(NeonRed.copy(alpha = 0.14f)),
                            )
                        }
                        Icon(
                            imageVector = destination.icon,
                            contentDescription = destination.label,
                            tint = iconTint,
                            modifier = Modifier
                                .size(21.dp)
                                .scale(scale),
                        )
                    }
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = destination.label,
                        style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.3.sp),
                        color = iconTint,
                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                        maxLines = 1,
                    )
                }
            }
        }
    }
}
