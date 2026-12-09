package app.payplan.core.data.auth

import app.payplan.core.data.db.LoginAttemptsEntity
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.SessionEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import java.time.Instant

/** [LoginAttemptStore] on the encrypted database, so a restart does not reset the lock. */
class LocalLoginAttemptStore(
    private val database: suspend () -> PayPlanDatabase,
) : LoginAttemptStore {
    override suspend fun get(phone: PhoneNumber): LoginAttempts {
        val row = database().loginAttemptsDao().get(phone.e164) ?: return LoginAttempts.NONE
        return LoginAttempts(row.failures, row.lockedUntilEpochMs?.let(Instant::ofEpochMilli))
    }

    override suspend fun set(
        phone: PhoneNumber,
        attempts: LoginAttempts,
    ) {
        database().loginAttemptsDao().upsert(
            LoginAttemptsEntity(phone.e164, attempts.failures, attempts.lockedUntil?.toEpochMilli()),
        )
    }
}

/** [SessionStore] on the encrypted database. */
class LocalSessionStore(
    private val database: suspend () -> PayPlanDatabase,
) : SessionStore {
    override fun observe(): Flow<Session?> =
        flow {
            emitAll(database().sessionDao().observe().map { it?.toSession() })
        }

    override suspend fun start(session: Session) {
        database().sessionDao().upsert(
            SessionEntity(
                phoneE164 = requireNotNull(session.phone).e164,
                startedAtEpochMs = session.startedAt.toEpochMilli(),
            ),
        )
    }

    override suspend fun end() {
        database().sessionDao().delete()
    }
}

// A stored number that no longer parses ends the session rather than failing.
private fun SessionEntity.toSession(): Session? =
    PhoneNumber.fromE164(phoneE164)?.let { Session(it, Instant.ofEpochMilli(startedAtEpochMs)) }
