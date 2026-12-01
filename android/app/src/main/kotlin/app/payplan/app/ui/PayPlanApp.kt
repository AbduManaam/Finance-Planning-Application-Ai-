package app.payplan.app.ui

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import app.payplan.app.AppState
import app.payplan.app.AppViewModel
import app.payplan.app.ui.common.DataUnavailableScreen
import app.payplan.app.ui.home.HomeScreen
import app.payplan.app.ui.language.LanguageScreen
import app.payplan.app.ui.login.LoginRoute
import app.payplan.app.ui.settings.SettingsScreen
import app.payplan.core.data.profile.AppLanguage
import kotlinx.serialization.Serializable

@Serializable
private data object HomeRoute

@Serializable
private data object SettingsRoute

/** Top level: first-open language choice, then the main screens. */
@Composable
fun PayPlanApp(viewModel: AppViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    // Runs on every (re)creation of the screen, e.g. after a language change in the phone's settings.
    LaunchedEffect(Unit) { viewModel.onScreenShown() }
    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        when (val current = state) {
            AppState.Loading -> Unit
            AppState.DataUnavailable -> DataUnavailableScreen(onRetry = viewModel::retry)
            is AppState.ChooseLanguage -> LanguageScreen(selected = current.shown, onChoose = viewModel::chooseLanguage)
            AppState.SignIn -> LoginRoute()
            is AppState.Ready ->
                MainScreens(
                    language = current.language,
                    onChooseLanguage = viewModel::chooseLanguage,
                    onSignOut = viewModel::signOut,
                )
        }
    }
}

@Composable
private fun MainScreens(
    language: AppLanguage,
    onChooseLanguage: (AppLanguage) -> Unit,
    onSignOut: () -> Unit,
) {
    val navController = rememberNavController()
    NavHost(navController = navController, startDestination = HomeRoute) {
        composable<HomeRoute> {
            HomeScreen(onOpenSettings = { navController.navigate(SettingsRoute) })
        }
        composable<SettingsRoute> {
            SettingsScreen(
                language = language,
                onChooseLanguage = onChooseLanguage,
                onSignOut = onSignOut,
                onBack = { navController.popBackStack() },
            )
        }
    }
}
