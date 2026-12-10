package app.payplan.core.data.db

import android.content.Context
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Hands out the process-wide [PayPlanDatabase] without blocking the caller:
 * the first open does Keystore work and file I/O, so it runs on [io].
 * Throws [app.payplan.core.data.security.DatabaseKeyUnavailable] if the key is lost.
 */
class DatabaseHolder(
    context: Context,
    private val io: CoroutineDispatcher = Dispatchers.IO,
) {
    private val appContext = context.applicationContext

    suspend fun get(): PayPlanDatabase = withContext(io) { PayPlanDatabase.getInstance(appContext) }
}
