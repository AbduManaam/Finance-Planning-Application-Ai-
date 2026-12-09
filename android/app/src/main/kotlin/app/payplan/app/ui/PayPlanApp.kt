package app.payplan.app.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.view.WindowManager
import androidx.activity.compose.LocalActivity
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.fragment.app.FragmentActivity
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import app.payplan.app.AppState
import app.payplan.app.AppViewModel
import app.payplan.app.R
import app.payplan.app.lockEnabled
import app.payplan.app.ui.common.DataUnavailableScreen
import app.payplan.app.ui.home.HomeRoute
import app.payplan.app.ui.language.LanguageScreen
import app.payplan.app.ui.lock.LockScreen
import app.payplan.app.ui.login.LoginRoute
import app.payplan.app.ui.onboarding.AboutYouRoute
import app.payplan.app.ui.onboarding.FixedCostsRoute
import app.payplan.app.ui.onboarding.GoalsRoute
import app.payplan.app.ui.onboarding.IncomeRoute
import app.payplan.app.ui.plan.RulesRoute
import app.payplan.app.ui.settings.AppLockSetting
import app.payplan.app.ui.settings.SettingsActions
import app.payplan.app.ui.settings.SettingsScreen
import app.payplan.app.ui.settings.SettingsState
import app.payplan.app.withLock
import app.payplan.core.data.profile.OnboardingStep
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

@Serializable
private data object HomeRoute

@Serializable
private data object SettingsRoute

/** FR-1: reached from Settings only, for backup, restore and paid features. */
@Serializable
private data object LoginDestination

/** FR-19–FR-21: the rules, reached from Home. */
@Serializable
private data object RulesDestination

/** Top level: language, app lock, then the main screens. Login is in Settings (FR-1). */
@Composable
fun PayPlanApp(viewModel: AppViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val locked by viewModel.locked.collectAsStateWithLifecycle()
    // Runs on every (re)creation of the screen, e.g. after a language change in the phone's settings.
    LaunchedEffect(Unit) { viewModel.onScreenShown() }

    // Checked again on every resume: the user may have just set (or removed) a screen lock.
    var lockAvailable by remember { mutableStateOf(viewModel.authenticator.isAvailable()) }
    LifecycleResumeEffect(Unit) {
        lockAvailable = viewModel.authenticator.isAvailable()
        onPauseOrDispose { }
    }

    val activity = LocalActivity.current as FragmentActivity
    val scope = rememberCoroutineScope()
    val unlockTitle = stringResource(R.string.lock_prompt_title)
    val confirmTitle = stringResource(R.string.lock_prompt_confirm_title)
    // One prompt at a time; a tap on Unlock replaces a prompt that may have been dismissed.
    var prompt by remember { mutableStateOf<Job?>(null) }

    fun ask(
        title: String,
        replace: Boolean,
        onPassed: () -> Unit,
    ) {
        if (prompt?.isActive == true && !replace) return
        prompt?.cancel()
        prompt = scope.launch { if (viewModel.authenticator.authenticate(activity, title)) onPassed() }
    }

    // Above the lock screen, so unlocking returns to the screen the user left.
    val navController = rememberNavController()
    val screen = state.withLock(locked, lockAvailable)
    // With the lock on, hide the app in the recent-apps screen and block screenshots (ADR-0002 T-3).
    SecureWindow(secure = screen is AppState.Locked || screen.lockEnabled)
    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        TopScreen(
            screen = screen,
            viewModel = viewModel,
            navController = navController,
            lockAvailable = lockAvailable,
            onUnlock = { replace -> ask(unlockTitle, replace, onPassed = viewModel::unlock) },
            onConfirmLock = { enabled -> ask(confirmTitle, replace = true) { viewModel.setAppLock(enabled) } },
            onOpenSecuritySettings = { openSecuritySettings(activity) },
        )
    }
}

/** One screen for the top-level [screen]; the lock prompt and settings intents come from the caller. */
@Composable
@Suppress("LongParameterList") // the top level wires every app-wide action once
private fun TopScreen(
    screen: AppState,
    viewModel: AppViewModel,
    navController: NavHostController,
    lockAvailable: Boolean,
    onUnlock: (replace: Boolean) -> Unit,
    onConfirmLock: (enabled: Boolean) -> Unit,
    onOpenSecuritySettings: () -> Unit,
) {
    AnimatedContent(
        targetState = screen,
        // One key per screen: a change inside a screen (typing, a new language) never re-animates it.
        contentKey = { it.screenKey() },
        transitionSpec = {
            if (initialState is AppState.Locked || targetState is AppState.Locked) {
                // No fade around the lock: a fading Home would show money for a few frames.
                EnterTransition.None togetherWith ExitTransition.None
            } else {
                fadeIn(tween(FADE_IN_MS)) togetherWith fadeOut(tween(FADE_OUT_MS))
            }
        },
        label = "top screen",
    ) { target ->
        TopScreenContent(
            target,
            viewModel,
            navController,
            lockAvailable,
            onUnlock,
            onConfirmLock,
            onOpenSecuritySettings,
        )
    }
}

/** What identifies a screen for transitions: its kind and, in onboarding, the step. */
private fun AppState.screenKey(): Any = if (this is AppState.Onboarding) step else this::class

private const val FADE_IN_MS = 220
private const val FADE_OUT_MS = 120

@Composable
@Suppress("LongParameterList") // same wiring as TopScreen, one level down
private fun TopScreenContent(
    screen: AppState,
    viewModel: AppViewModel,
    navController: NavHostController,
    lockAvailable: Boolean,
    onUnlock: (replace: Boolean) -> Unit,
    onConfirmLock: (enabled: Boolean) -> Unit,
    onOpenSecuritySettings: () -> Unit,
) {
    when (screen) {
        AppState.Loading -> Unit
        AppState.DataUnavailable -> DataUnavailableScreen(onRetry = viewModel::retry)
        is AppState.ChooseLanguage -> LanguageScreen(selected = screen.shown, onChoose = viewModel::chooseLanguage)
        is AppState.Onboarding -> OnboardingStepScreen(screen.step)
        AppState.Locked -> LockScreen(onAsk = { onUnlock(false) }, onUnlockTap = { onUnlock(true) })
        is AppState.Ready ->
            MainScreens(
                navController = navController,
                state =
                    SettingsState(
                        language = screen.language,
                        appLock = AppLockSetting(screen.appLockEnabled, lockAvailable),
                        signedIn = screen.signedIn,
                        accountProvider = screen.accountProvider,
                        maskedPhone = screen.maskedPhone,
                        logoutFailed = screen.logoutFailed,
                    ),
                actions =
                    SettingsActions(
                        onChooseLanguage = viewModel::chooseLanguage,
                        onAppLockChange = { enabled ->
                            when {
                                // FR-3: both turning it on and off ask for unlock first.
                                lockAvailable -> onConfirmLock(enabled)
                                // No screen lock to ask for: it was removed with the phone's own PIN.
                                !enabled -> viewModel.setAppLock(false)
                            }
                        },
                        onSignOut = viewModel::signOut,
                        onSignIn = { navController.navigate(LoginDestination) },
                        onOpenSecuritySettings = onOpenSecuritySettings,
                    ),
            )
    }
}

/** The stored onboarding step decides the screen; a restart resumes there (M3). */
@Composable
private fun OnboardingStepScreen(step: OnboardingStep) {
    when (step) {
        OnboardingStep.AboutYou -> AboutYouRoute()
        OnboardingStep.Income -> IncomeRoute()
        OnboardingStep.FixedCosts -> FixedCostsRoute()
        OnboardingStep.Goals -> GoalsRoute()
        // Not shown: a finished onboarding is AppState.Ready.
        OnboardingStep.Done -> Unit
    }
}

@Composable
private fun MainScreens(
    navController: NavHostController,
    state: SettingsState,
    actions: SettingsActions,
) {
    NavHost(navController = navController, startDestination = HomeRoute) {
        composable<HomeRoute> {
            HomeRoute(
                onOpenSettings = { navController.navigate(SettingsRoute) },
                onOpenRules = { navController.navigate(RulesDestination) },
            )
        }
        composable<RulesDestination> {
            RulesRoute(onBack = { navController.popBackStack() })
        }
        composable<SettingsRoute> {
            SettingsScreen(state = state, actions = actions.copy(onBack = { navController.popBackStack() }))
        }
        composable<LoginDestination> {
            // Signing in changes nothing else on screen (FR-1), so this screen closes itself.
            LoginRoute(onDone = { navController.popBackStack() })
        }
    }
}

/**
 * Opens the phone's security settings (screen lock). Some phones' settings
 * apps lack that screen; then the main settings open instead.
 */
private fun openSecuritySettings(context: Context) {
    when (
        val error =
            runCatching {
                context.startActivity(
                    Intent(Settings.ACTION_SECURITY_SETTINGS),
                )
            }.exceptionOrNull()
    ) {
        null -> Unit
        is ActivityNotFoundException -> context.startActivity(Intent(Settings.ACTION_SETTINGS))
        else -> throw error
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
