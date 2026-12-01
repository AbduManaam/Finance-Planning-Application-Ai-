package app.payplan.app.ui

import android.view.WindowManager
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.fragment.app.FragmentActivity
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import app.payplan.app.AppState
import app.payplan.app.AppViewModel
import app.payplan.app.R
import app.payplan.app.ui.common.DataUnavailableScreen
import app.payplan.app.ui.home.HomeScreen
import app.payplan.app.ui.language.LanguageScreen
import app.payplan.app.ui.lock.LockScreen
import app.payplan.app.ui.login.LoginRoute
import app.payplan.app.ui.settings.AppLockSetting
import app.payplan.app.ui.settings.SettingsActions
import app.payplan.app.ui.settings.SettingsScreen
import app.payplan.app.ui.settings.SettingsState
import app.payplan.core.data.profile.AppLanguage
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

@Serializable
private data object HomeRoute

@Serializable
private data object SettingsRoute

/** Top level: language, login, app lock, then the main screens. */
@Composable
fun PayPlanApp(viewModel: AppViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    // Runs on every (re)creation of the screen, e.g. after a language change in the phone's settings.
    LaunchedEffect(Unit) { viewModel.onScreenShown() }
    val activity = LocalActivity.current as FragmentActivity
    val scope = rememberCoroutineScope()
    val unlockTitle = stringResource(R.string.lock_prompt_title)
    val confirmTitle = stringResource(R.string.lock_prompt_confirm_title)
    val current = state
    // With the lock on, hide the app in the recent-apps screen and block screenshots (ADR-0002 T-3).
    SecureWindow(secure = current is AppState.Locked || (current as? AppState.Ready)?.appLockEnabled == true)
    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        when (current) {
            AppState.Loading -> Unit
            AppState.DataUnavailable -> DataUnavailableScreen(onRetry = viewModel::retry)
            is AppState.ChooseLanguage -> LanguageScreen(selected = current.shown, onChoose = viewModel::chooseLanguage)
            AppState.SignIn -> LoginRoute()
            AppState.Locked ->
                LockScreen(
                    onUnlock = {
                        scope.launch {
                            if (viewModel.authenticator.authenticate(activity, unlockTitle)) viewModel.unlock()
                        }
                    },
                )
            is AppState.Ready ->
                MainScreens(
                    language = current.language,
                    onChooseLanguage = viewModel::chooseLanguage,
                    appLock = AppLockSetting(current.appLockEnabled, viewModel.authenticator.isAvailable()),
                    // FR-3: both turning it on and off ask for unlock first.
                    onAppLockChange = { enabled ->
                        scope.launch {
                            if (viewModel.authenticator.authenticate(
                                    activity,
                                    confirmTitle,
                                )
                            ) {
                                viewModel.setAppLock(enabled)
                            }
                        }
                    },
                    onSignOut = viewModel::signOut,
                )
        }
    }
}

@Composable
private fun MainScreens(
    language: AppLanguage,
    onChooseLanguage: (AppLanguage) -> Unit,
    appLock: AppLockSetting,
    onAppLockChange: (Boolean) -> Unit,
    onSignOut: () -> Unit,
) {
    val navController = rememberNavController()
    NavHost(navController = navController, startDestination = HomeRoute) {
        composable<HomeRoute> {
            HomeScreen(onOpenSettings = { navController.navigate(SettingsRoute) })
        }
        composable<SettingsRoute> {
            SettingsScreen(
                state = SettingsState(language, appLock),
                actions =
                    SettingsActions(
                        onChooseLanguage = onChooseLanguage,
                        onAppLockChange = onAppLockChange,
                        onSignOut = onSignOut,
                        onBack = { navController.popBackStack() },
                    ),
            )
        }
    }
}

@Composable
private fun SecureWindow(secure: Boolean) {
    val window = (LocalActivity.current ?: return).window
    DisposableEffect(secure) {
        if (secure) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose { window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
    }
}
