package app.payplan.core.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.ProfileEntity
import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.Occupation
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.data.profile.LocalProfileRepository
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.Profile
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyStore

/** FR-4: the chosen language is stored in the encrypted profile. */
@RunWith(AndroidJUnit4::class)
class ProfileRepositoryTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val dbName = "test-profile.db"
    private val alias = "payplan_test_profile_kek"
    private lateinit var db: PayPlanDatabase
    private lateinit var repository: LocalProfileRepository

    @Before
    fun open() {
        context.deleteDatabase(dbName)
        val keyFile = File(context.noBackupFilesDir, "$dbName.key").apply { delete() }
        db = PayPlanDatabase.open(context, dbName, DatabaseKeyProvider(keyFile, KeystoreKeyWrapper(alias)))
        repository = LocalProfileRepository { db }
    }

    @After
    fun tearDown() {
        db.close()
        context.deleteDatabase(dbName)
        File(context.noBackupFilesDir, "$dbName.key").delete()
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(alias)
    }

    @Test
    fun noProfileBeforeTheLanguageIsChosen() =
        runBlocking {
            assertNull(repository.observe().first())
        }

    @Test
    fun firstChoiceCreatesTheProfileWithDefaults() =
        runBlocking {
            repository.setLanguage(AppLanguage.Malayalam)
            assertEquals(
                Profile(
                    language = AppLanguage.Malayalam,
                    persona = Profile.DEFAULT_PERSONA,
                    dailyFloorPaise = 20_000L,
                    appLockEnabled = false,
                ),
                repository.observe().first(),
            )
        }

    @Test
    fun changingTheLanguageKeepsEveryOtherSetting() =
        runBlocking {
            db.profileDao().upsert(
                ProfileEntity(language = "en", persona = "buddy", dailyFloorPaise = 30_000L, appLockEnabled = true),
            )
            repository.setLanguage(AppLanguage.Malayalam)
            assertEquals(
                ProfileEntity(language = "ml", persona = "buddy", dailyFloorPaise = 30_000L, appLockEnabled = true),
                db.profileDao().get(),
            )
        }

    @Test
    fun personaIsSavedAndOnlyKnownStylesAreAccepted() =
        runBlocking {
            repository.setLanguage(AppLanguage.English)
            repository.setPersona("buddy")
            assertEquals("buddy", repository.observe().first()?.persona)
            assertEquals(
                IllegalArgumentException::class,
                runCatching { repository.setPersona("pirate") }.exceptionOrNull()?.let { it::class },
            )
            assertEquals("buddy", repository.observe().first()?.persona)
        }

    @Test
    fun fontIsSavedAndAnUnshippedStoredFontFallsBackToThePhones() =
        runBlocking {
            repository.setLanguage(AppLanguage.English)
            assertEquals("system", repository.observe().first()?.font)
            repository.setFont("serif")
            assertEquals("serif", repository.observe().first()?.font)
            assertEquals(
                IllegalArgumentException::class,
                runCatching { repository.setFont("comic") }.exceptionOrNull()?.let { it::class },
            )
            db.profileDao().upsert(checkNotNull(db.profileDao().get()).copy(font = "gone"))
            assertEquals("system", repository.observe().first()?.font)
        }

    @Test
    fun anUnshippedStoredLanguageFallsBackToEnglish() =
        runBlocking {
            db.profileDao().upsert(
                ProfileEntity(language = "xx", persona = "pro", dailyFloorPaise = 20_000L, appLockEnabled = false),
            )
            assertEquals(AppLanguage.English, repository.observe().first()?.language)
        }

    @Test
    fun appLockChangesOnlyTheLockSetting() =
        runBlocking {
            repository.setLanguage(AppLanguage.Malayalam)
            repository.setAppLock(true)
            assertEquals(
                Profile(
                    language = AppLanguage.Malayalam,
                    persona = Profile.DEFAULT_PERSONA,
                    dailyFloorPaise = 20_000L,
                    appLockEnabled = true,
                ),
                repository.observe().first(),
            )
        }

    @Test
    fun onboardingAnswersAreStoredAndSkipsStayNull() =
        runBlocking {
            repository.setLanguage(AppLanguage.English)
            repository.setAboutYou(AgeBand.From25To34, Occupation.Salaried)
            repository.setOnboardingStep(OnboardingStep.FixedCosts)
            repository.setNoFixedCosts(true)
            repository.setPlanPerSource(true)
            val profile = repository.observe().first()!!
            assertEquals(AgeBand.From25To34, profile.ageBand)
            assertEquals(Occupation.Salaried, profile.occupation)
            assertEquals(OnboardingStep.FixedCosts, profile.onboardingStep)
            assertEquals(true, profile.noFixedCosts)
            assertEquals(true, profile.planPerSource)

            repository.setAboutYou(null, null) // skipped (FR-79)
            assertNull(repository.observe().first()!!.ageBand)
            assertEquals("other settings untouched", AppLanguage.English, repository.observe().first()!!.language)
        }

    @Test
    fun dailyFloorIsSavedAndNegativeFloorIsRefused() =
        runBlocking {
            repository.setLanguage(AppLanguage.English)
            repository.setDailyFloor(35_000L)
            assertEquals(35_000L, repository.observe().first()?.dailyFloorPaise)
            assertEquals(
                IllegalArgumentException::class,
                runCatching { repository.setDailyFloor(-100L) }.exceptionOrNull()?.let { it::class },
            )
            assertEquals(35_000L, repository.observe().first()?.dailyFloorPaise)
        }
}
