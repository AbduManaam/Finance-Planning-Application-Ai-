package app.payplan.core.data.profile

import androidx.room.withTransaction
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.ProfileEntity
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

    override suspend fun setAppLock(enabled: Boolean) {
        val db = database()
        db.withTransaction {
            val dao = db.profileDao()
            val current = checkNotNull(dao.get()) { "app lock set before the profile exists" }
            dao.upsert(current.copy(appLockEnabled = enabled))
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
    )
