package app.payplan.core.data.db

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

/** The signed-in user (single row). Added in schema v2. */
@Entity(tableName = "session")
data class SessionEntity(
    @PrimaryKey val id: Int = SINGLE_ROW_ID,
    val phoneE164: String,
    val startedAtEpochMs: Long,
) {
    // Never print the full number (CLAUDE.md: no PII in logs).
    override fun toString() = "SessionEntity(phone=${maskPhone(phoneE164)}, startedAtEpochMs=$startedAtEpochMs)"

    companion object {
        const val SINGLE_ROW_ID = 1
    }
}

/** Wrong-OTP count and lock per number (FR-1). Added in schema v2. */
@Entity(tableName = "login_attempts")
data class LoginAttemptsEntity(
    @PrimaryKey val phoneE164: String,
    val failures: Int,
    val lockedUntilEpochMs: Long?,
) {
    override fun toString() =
        "LoginAttemptsEntity(phone=${maskPhone(phoneE164)}, failures=$failures, lockedUntilEpochMs=$lockedUntilEpochMs)"
}

private const val VISIBLE_DIGITS = 4

private fun maskPhone(e164: String) = "••••" + e164.takeLast(VISIBLE_DIGITS)

@Dao
interface SessionDao {
    @Query("SELECT * FROM session WHERE id = ${SessionEntity.SINGLE_ROW_ID}")
    fun observe(): Flow<SessionEntity?>

    @Upsert
    suspend fun upsert(session: SessionEntity)

    @Query("DELETE FROM session")
    suspend fun delete()
}

@Dao
interface LoginAttemptsDao {
    @Query("SELECT * FROM login_attempts WHERE phoneE164 = :phoneE164")
    suspend fun get(phoneE164: String): LoginAttemptsEntity?

    @Upsert
    suspend fun upsert(attempts: LoginAttemptsEntity)
}
