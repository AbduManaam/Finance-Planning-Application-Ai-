package app.payplan.app

import app.payplan.app.locale.LocaleController
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.data.profile.Profile
import app.payplan.core.data.profile.ProfileRepository
import app.payplan.core.data.security.DatabaseKeyUnavailable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

private fun profile(language: AppLanguage) =
    Profile(
        language = language,
        persona = Profile.DEFAULT_PERSONA,
        dailyFloorPaise = Profile.DEFAULT_DAILY_FLOOR_PAISE,
        appLockEnabled = false,
    )

private class FakeProfiles(
    initial: Profile? = null,
) : ProfileRepository {
    val profile = MutableStateFlow(initial)
    var writes = 0

    override fun observe(): Flow<Profile?> = profile

    override suspend fun setLanguage(language: AppLanguage) {
        writes++
        profile.update { it?.copy(language = language) ?: profile(language) }
    }
}

private class FakeLocales(
    var shown: AppLanguage? = null,
) : LocaleController {
    override fun current() = shown

    override fun apply(language: AppLanguage) {
        shown = language
    }
}

class AppViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    /** Builds the view model and keeps its state collected, as the screen does. */
    private fun TestScope.start(
        profiles: ProfileRepository,
        locales: LocaleController,
    ): AppViewModel =
        AppViewModel(profiles, locales).also { vm ->
            backgroundScope.launch(main.dispatcher) { vm.state.collect {} }
        }

    @Test
    fun firstOpenAsksForTheLanguage() =
        runTest {
            val vm = start(FakeProfiles(), FakeLocales())
            assertEquals(AppState.ChooseLanguage, vm.state.value)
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
    fun lostDatabaseKeyShowsDataUnavailableNotAnEmptyApp() =
        runTest {
            val broken =
                object : ProfileRepository {
                    override fun observe(): Flow<Profile?> = flow { throw DatabaseKeyUnavailable("key file missing") }

                    override suspend fun setLanguage(language: AppLanguage) = error("not reachable")
                }
            val vm = start(broken, FakeLocales())
            assertEquals(AppState.DataUnavailable, vm.state.value)
        }
}
