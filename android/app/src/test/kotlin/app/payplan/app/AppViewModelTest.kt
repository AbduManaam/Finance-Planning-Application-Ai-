package app.payplan.app

import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import app.payplan.app.locale.LocaleController
import app.payplan.app.lock.AppLock
import app.payplan.app.lock.AppLockPolicy
import app.payplan.app.lock.Authenticator
import app.payplan.core.data.auth.PhoneNumber
import app.payplan.core.data.auth.Session
import app.payplan.core.data.auth.SessionStore
import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.Occupation
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.Profile
import app.payplan.core.data.profile.ProfileRepository
import app.payplan.core.data.security.DatabaseKeyUnavailable
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.io.IOException
import java.time.Instant

/** A user who finished onboarding, unless [step] says otherwise. */
private fun profile(
    language: AppLanguage,
    step: OnboardingStep = OnboardingStep.Done,
) = Profile(
    language = language,
    persona = Profile.DEFAULT_PERSONA,
    dailyFloorPaise = Profile.DEFAULT_DAILY_FLOOR_PAISE,
    appLockEnabled = false,
    onboardingStep = step,
)

private class FakeProfiles(
    initial: Profile? = null,
) : ProfileRepository {
    val profile = MutableStateFlow(initial)
    var writes = 0

    /** Every language written, in the order the writes landed. */
    val written = mutableListOf<AppLanguage>()

    /** Failures for the next opens, then normal reads. */
    val openFailures = ArrayDeque<Throwable>()
    var writeFailure: Throwable? = null

    /** Simulated time per write, to make writes overlap. */
    var writeDelayMs: (AppLanguage) -> Long = { 0L }

    override fun observe(): Flow<Profile?> =
        flow {
            openFailures.removeFirstOrNull()?.let { throw it }
            emitAll(profile)
        }

    override suspend fun setAboutYou(
        ageBand: AgeBand?,
        occupation: Occupation?,
    ) = Unit

    override suspend fun setOnboardingStep(step: OnboardingStep) = Unit

    override suspend fun setNoFixedCosts(none: Boolean) = Unit

    override suspend fun setPlanPerSource(perSource: Boolean) = Unit

    override suspend fun setAppLock(enabled: Boolean) {
        writeFailure?.let { throw it }
        profile.update { checkNotNull(it).copy(appLockEnabled = enabled) }
    }

    override suspend fun setLanguage(language: AppLanguage) {
        delay(writeDelayMs(language))
        writeFailure?.let { throw it }
        writes++
        written += language
        profile.update { it?.copy(language = language) ?: profile(language) }
    }
}

/** Nobody is signed in by default: FR-1, the app is used without an account. */
private class FakeSessions(
    signedIn: Boolean = false,
) : SessionStore {
    val session =
        MutableStateFlow(
            if (signedIn) {
                Session(
                    PhoneNumber.parseIndian("9876543210")!!,
                    Instant.parse("2026-12-01T10:00:00Z"),
                )
            } else {
                null
            },
        )

    override fun observe(): Flow<Session?> = session

    override suspend fun start(session: Session) {
        this.session.value = session
    }

    override suspend fun end() {
        session.value = null
    }
}

private class FakeAuthenticator : Authenticator {
    override fun isAvailable() = true

    override suspend fun authenticate(
        activity: FragmentActivity,
        title: String,
    ) = true
}

/** Stands in for the app process in lifecycle callbacks; its lifecycle is never read. */
private object TestLifecycleOwner : LifecycleOwner {
    override val lifecycle: Lifecycle get() = error("not used")
}

/** A clock the test moves by hand, for the lock's grace period. */
private class ManualElapsed {
    var ms = 0L
}

private class FakeLocales(
    var shown: AppLanguage? = null,
) : LocaleController {
    override fun current() = shown

    override fun apply(language: AppLanguage) {
        shown = language
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class AppViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    /** Builds the view model and keeps its state collected, as the screen does. */
    private val elapsed = ManualElapsed()
    private val appLock = AppLock(AppLockPolicy(elapsedMs = { elapsed.ms }))

    private fun TestScope.start(
        profiles: ProfileRepository,
        locales: LocaleController,
        sessions: SessionStore = FakeSessions(),
    ): AppViewModel =
        AppViewModel(profiles, sessions, locales, appLock, FakeAuthenticator()).also { vm ->
            backgroundScope.launch(main.dispatcher) { vm.state.collect {} }
        }

    @Test
    fun firstOpenAsksForTheLanguage() =
        runTest {
            val vm = start(FakeProfiles(), FakeLocales())
            assertEquals(AppState.ChooseLanguage(shown = null), vm.state.value)
        }

    @Test
    fun withNoAccountTheAppIsStillUsed() =
        runTest {
            // FR-1: no login stands between the language choice and the app.
            val vm =
                start(FakeProfiles(profile(AppLanguage.English)), FakeLocales(AppLanguage.English), FakeSessions(false))
            assertEquals(AppState.Ready(AppLanguage.English, signedIn = false), vm.state.value)
        }

    @Test
    fun onboardingStartsWithoutAnAccount() =
        runTest {
            val profiles = FakeProfiles(profile(AppLanguage.English, OnboardingStep.AboutYou))
            val vm = start(profiles, FakeLocales(AppLanguage.English), FakeSessions(false))
            assertEquals(AppState.Onboarding(OnboardingStep.AboutYou), vm.state.value)
        }

    @Test
    fun afterLoginOnboardingResumesAtTheStoredStep() =
        runTest {
            val profiles = FakeProfiles(profile(AppLanguage.English, OnboardingStep.Income))
            val vm = start(profiles, FakeLocales(AppLanguage.English))
            assertEquals(AppState.Onboarding(OnboardingStep.Income), vm.state.value)

            profiles.profile.update { it?.copy(onboardingStep = OnboardingStep.AboutYou) }
            assertEquals(AppState.Onboarding(OnboardingStep.AboutYou), vm.state.value)
        }

    @Test
    fun theAppLockAlsoCoversOnboarding() =
        runTest {
            // Incomes are on screen during onboarding: they must not show without unlocking (FR-3).
            val locked = profile(AppLanguage.English, OnboardingStep.Income).copy(appLockEnabled = true)
            val vm = start(FakeProfiles(locked), FakeLocales(AppLanguage.English))
            assertEquals(AppState.Locked, vm.screen())
            vm.unlock()
            assertEquals(AppState.Onboarding(OnboardingStep.Income, appLockEnabled = true), vm.screen())
        }

    @Test
    fun theFixedCostsStepHasItsScreen() =
        runTest {
            val vm =
                start(
                    FakeProfiles(profile(AppLanguage.English, OnboardingStep.FixedCosts)),
                    FakeLocales(AppLanguage.English),
                )
            assertEquals(AppState.Onboarding(OnboardingStep.FixedCosts), vm.state.value)
        }

    @Test
    fun theGoalsStepHasItsScreen() =
        runTest {
            val vm =
                start(
                    FakeProfiles(profile(AppLanguage.English, OnboardingStep.Goals)),
                    FakeLocales(AppLanguage.English),
                )
            assertEquals(AppState.Onboarding(OnboardingStep.Goals), vm.state.value)
        }

    @Test
    fun signingInAndOutOnlyChangesWhatSettingsOffers() =
        runTest {
            // FR-1: an account buys backup and the paid features; it never takes the app away.
            val sessions = FakeSessions(signedIn = false)
            val vm = start(FakeProfiles(profile(AppLanguage.English)), FakeLocales(AppLanguage.English), sessions)

            sessions.start(Session(PhoneNumber.parseIndian("9876543210")!!, Instant.parse("2026-12-01T10:00:00Z")))
            assertEquals(
                AppState.Ready(
                    AppLanguage.English,
                    signedIn = true,
                    accountProvider = "phone",
                    maskedPhone = PhoneNumber.parseIndian("9876543210")!!.masked(),
                ),
                vm.state.value,
            )

            vm.signOut()
            assertEquals(AppState.Ready(AppLanguage.English, signedIn = false), vm.state.value)
        }

    /** What the screen shows, with a screen lock set on the phone unless said otherwise. */
    private fun AppViewModel.screen(lockAvailable: Boolean = true) = state.value.withLock(locked.value, lockAvailable)

    private val englishLocked = profile(AppLanguage.English).copy(appLockEnabled = true)

    @Test
    fun withTheAppLockOnNothingIsShownUntilUnlocked() =
        runTest {
            val vm = start(FakeProfiles(englishLocked), FakeLocales(AppLanguage.English))
            assertEquals(AppState.Locked, vm.screen())

            vm.unlock()
            assertEquals(AppState.Ready(AppLanguage.English, appLockEnabled = true), vm.screen())
        }

    @Test
    fun theLockReturnsAfterAMinuteInTheBackgroundNotBefore() =
        runTest {
            val vm = start(FakeProfiles(englishLocked), FakeLocales(AppLanguage.English))
            vm.unlock()

            appLock.onStop(TestLifecycleOwner)
            elapsed.ms += 59_999 // e.g. paying in a UPI app
            appLock.onStart(TestLifecycleOwner)
            assertEquals(AppState.Ready(AppLanguage.English, appLockEnabled = true), vm.screen())

            appLock.onStop(TestLifecycleOwner)
            elapsed.ms += 60_000
            appLock.onStart(TestLifecycleOwner)
            // Read straight from the lock: no database emission is needed to hide the money.
            assertEquals(AppState.Locked, vm.screen())
        }

    @Test
    fun withoutAScreenLockOnThePhoneTheUserIsNotShutOut() =
        runTest {
            // The user turned the lock on, then removed the phone's screen lock: the prompt can never pass.
            val vm = start(FakeProfiles(englishLocked), FakeLocales(AppLanguage.English))
            assertEquals(AppState.Ready(AppLanguage.English, appLockEnabled = true), vm.screen(lockAvailable = false))
        }

    @Test
    fun turningTheLockOnDoesNotLockTheUserOutRightAway() =
        runTest {
            val profiles = FakeProfiles(profile(AppLanguage.English))
            val vm = start(profiles, FakeLocales(AppLanguage.English))

            vm.setAppLock(true) // the screen asked for unlock first

            assertEquals(true, profiles.profile.value?.appLockEnabled)
            assertEquals(AppState.Ready(AppLanguage.English, appLockEnabled = true), vm.screen())
        }

    @Test
    fun withTheLockOffTheAppIsNeverLocked() =
        runTest {
            val vm = start(FakeProfiles(profile(AppLanguage.English)), FakeLocales(AppLanguage.English))
            assertEquals(AppState.Ready(AppLanguage.English), vm.screen())
        }

    @Test
    fun firstOpenMarksALanguageAlreadySetInPhoneSettings() =
        runTest {
            val vm = start(FakeProfiles(), FakeLocales(shown = AppLanguage.Malayalam))
            assertEquals(AppState.ChooseLanguage(shown = AppLanguage.Malayalam), vm.state.value)
        }

    @Test
    fun choosingALanguageShowsItAndStoresIt() =
        runTest {
            val profiles = FakeProfiles()
            val locales = FakeLocales()
            val vm = start(profiles, locales)

            vm.chooseLanguage(AppLanguage.Malayalam)

            assertEquals(AppLanguage.Malayalam, locales.shown)
            assertEquals(AppLanguage.Malayalam, profiles.profile.value?.language)
            assertEquals(AppState.Ready(AppLanguage.Malayalam), vm.state.value)
        }

    @Test
    fun changingTheLanguageInSettingsDoesNotBounceBack() =
        runTest {
            val profiles = FakeProfiles(profile(AppLanguage.English))
            val locales = FakeLocales(shown = AppLanguage.English)
            val vm = start(profiles, locales)

            vm.chooseLanguage(AppLanguage.Malayalam)

            assertEquals(AppLanguage.Malayalam, locales.shown)
            assertEquals(AppState.Ready(AppLanguage.Malayalam), vm.state.value)
            assertEquals("one write: the user's choice", 1, profiles.writes)
        }

    @Test
    fun storedLanguageIsShownWhenTheAppHasNone() =
        runTest {
            val locales = FakeLocales(shown = null)
            val vm = start(FakeProfiles(profile(AppLanguage.Malayalam)), locales)

            assertEquals(AppLanguage.Malayalam, locales.shown)
            assertEquals(AppState.Ready(AppLanguage.Malayalam), vm.state.value)
        }

    @Test
    fun languageChangedInPhoneSettingsUpdatesTheProfile() =
        runTest {
            val profiles = FakeProfiles(profile(AppLanguage.English))
            val vm = start(profiles, FakeLocales(shown = AppLanguage.Malayalam))

            assertEquals(AppLanguage.Malayalam, profiles.profile.value?.language)
            assertEquals(AppState.Ready(AppLanguage.Malayalam), vm.state.value)
        }

    @Test
    fun languageChangedInPhoneSettingsWhileTheAppRunsUpdatesTheProfile() =
        runTest {
            val profiles = FakeProfiles(profile(AppLanguage.English))
            val locales = FakeLocales(shown = AppLanguage.English)
            val vm = start(profiles, locales)

            // Android recreates the screen; the profile itself does not change, so it does not emit.
            locales.shown = AppLanguage.Malayalam
            vm.onScreenShown()

            assertEquals(AppState.Ready(AppLanguage.Malayalam), vm.state.value)
        }

    @Test
    fun quickTapsStoreTheLastChoice() =
        runTest {
            val profiles = FakeProfiles(profile(AppLanguage.English))
            // The first write is slower: without ordering it would land last.
            profiles.writeDelayMs = { if (it == AppLanguage.Malayalam) 100L else 1L }
            val locales = FakeLocales(shown = AppLanguage.English)
            val vm = start(profiles, locales)

            vm.chooseLanguage(AppLanguage.Malayalam)
            vm.chooseLanguage(AppLanguage.English)
            advanceUntilIdle()

            assertEquals(AppLanguage.English, locales.shown)
            assertEquals(AppLanguage.English, profiles.profile.value?.language)
            // The older tap must never land after the newer one. (The sync may
            // add a harmless extra English write; the count is not the point.)
            val newest = profiles.written.indexOf(AppLanguage.English)
            assertTrue("writes landed as ${profiles.written}", AppLanguage.Malayalam !in profiles.written.drop(newest))
        }

    @Test
    fun lostDatabaseKeyShowsDataUnavailableNotAnEmptyApp() =
        runTest {
            val profiles = FakeProfiles().apply { openFailures += DatabaseKeyUnavailable("key file missing") }
            val vm = start(profiles, FakeLocales())
            assertEquals(AppState.DataUnavailable, vm.state.value)
        }

    @Test
    fun aPassingStorageFailureCanBeRetried() =
        runTest {
            val profiles = FakeProfiles(profile(AppLanguage.English)).apply { openFailures += IOException("busy") }
            val vm = start(profiles, FakeLocales(shown = AppLanguage.English))
            assertEquals(AppState.DataUnavailable, vm.state.value)

            vm.retry()

            assertEquals(AppState.Ready(AppLanguage.English), vm.state.value)
        }

    @Test
    fun aFailedLanguageWriteIsShownNotACrash() =
        runTest {
            val profiles = FakeProfiles().apply { writeFailure = IOException("disk full") }
            val vm = start(profiles, FakeLocales())

            vm.chooseLanguage(AppLanguage.Malayalam)
            assertEquals(AppState.DataUnavailable, vm.state.value)

            profiles.writeFailure = null
            vm.retry()
            assertEquals(AppState.ChooseLanguage(shown = AppLanguage.Malayalam), vm.state.value)
        }
}
