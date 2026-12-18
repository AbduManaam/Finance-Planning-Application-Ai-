package app.payplan.core.data.profile

import androidx.room.withTransaction
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.ProfileEntity
import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.Occupation
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map

/** Reads and changes the single [Profile]. */
interface ProfileRepository {
    /** The profile, or null before the language is chosen at first open. */
    fun observe(): Flow<Profile?>

    /** Sets the language, creating the profile with defaults on first open. */
    suspend fun setLanguage(language: AppLanguage)

    /** Turns the app lock (FR-3) on or off. Needs a profile: the language comes first. */
    suspend fun setAppLock(enabled: Boolean)

    /** The assistant's reply style (FR-56): one of [Profile.PERSONAS]. */
    suspend fun setPersona(persona: String)

    /** The text font: one of [Profile.FONTS]. */
    suspend fun setFont(font: String)

    /** FR-6; nulls when the user skips (FR-79). */
    suspend fun setAboutYou(
        ageBand: AgeBand?,
        occupation: Occupation?,
    )

    suspend fun setOnboardingStep(step: OnboardingStep)

    /** Q-L option B: "I have no fixed costs". */
    suspend fun setNoFixedCosts(none: Boolean)

    /** FR-9. */
    suspend fun setPlanPerSource(perSource: Boolean)

    /** FR-18, D-5: comfortable minimum daily spend in paise. */
    suspend fun setDailyFloor(paise: Long)

    /** Sets the optional user display name shown on Home & Profile sheet. */
    suspend fun setDisplayName(name: String?)
}

/** [ProfileRepository] on the encrypted on-phone database. */
class LocalProfileRepository(
    private val database: suspend () -> PayPlanDatabase,
) : ProfileRepository {
    override fun observe(): Flow<Profile?> =
        flow {
            emitAll(database().profileDao().observe().map { it?.toProfile() })
        }

    override suspend fun setLanguage(language: AppLanguage) {
        val db = database()
        db.withTransaction {
            val dao = db.profileDao()
            val current = dao.get()
            val updated =
                current?.copy(language = language.tag) ?: ProfileEntity(
                    language = language.tag,
                    persona = Profile.DEFAULT_PERSONA,
                    dailyFloorPaise = Profile.DEFAULT_DAILY_FLOOR_PAISE,
                    appLockEnabled = false,
                )
            dao.upsert(updated)
        }
    }

    override suspend fun setAppLock(enabled: Boolean) = update { it.copy(appLockEnabled = enabled) }

    override suspend fun setPersona(persona: String) {
        require(persona in Profile.PERSONAS) { "unknown persona" }
        update { it.copy(persona = persona) }
    }

    override suspend fun setFont(font: String) {
        require(font in Profile.FONTS) { "unknown font" }
        update { it.copy(font = font) }
    }

    override suspend fun setAboutYou(
        ageBand: AgeBand?,
        occupation: Occupation?,
    ) = update { it.copy(ageBand = ageBand?.key, occupation = occupation?.key) }

    override suspend fun setOnboardingStep(step: OnboardingStep) = update { it.copy(onboardingStep = step.key) }

    override suspend fun setNoFixedCosts(none: Boolean) = update { it.copy(noFixedCosts = none) }

    override suspend fun setPlanPerSource(perSource: Boolean) = update { it.copy(planPerSource = perSource) }

    override suspend fun setDailyFloor(paise: Long) {
        require(paise in 0L..Profile.MAX_DAILY_FLOOR_PAISE) { "invalid daily floor" }
        update { it.copy(dailyFloorPaise = paise) }
    }

    override suspend fun setDisplayName(name: String?) {
        val cleaned = name?.trim()?.takeIf { it.isNotEmpty() }?.take(60)
        update { it.copy(displayName = cleaned) }
    }

    /** Changes the existing profile; every setting after the language needs one. */
    private suspend fun update(change: (ProfileEntity) -> ProfileEntity) {
        val db = database()
        db.withTransaction {
            val dao = db.profileDao()
            val current = checkNotNull(dao.get()) { "profile changed before the language was chosen" }
            dao.upsert(change(current))
        }
    }
}

private fun ProfileEntity.toProfile() =
    Profile(
        // A tag the app no longer ships falls back to English rather than failing.
        language = AppLanguage.fromTag(language) ?: AppLanguage.English,
        persona = persona,
        dailyFloorPaise = dailyFloorPaise,
        appLockEnabled = appLockEnabled,
        ageBand = AgeBand.fromKey(ageBand),
        occupation = Occupation.fromKey(occupation),
        onboardingStep = OnboardingStep.fromKey(onboardingStep),
        noFixedCosts = noFixedCosts,
        planPerSource = planPerSource,
        // A font the app no longer ships falls back to the phone's own.
        font = font.takeIf { it in Profile.FONTS } ?: Profile.DEFAULT_FONT,
        displayName = displayName,
    )
