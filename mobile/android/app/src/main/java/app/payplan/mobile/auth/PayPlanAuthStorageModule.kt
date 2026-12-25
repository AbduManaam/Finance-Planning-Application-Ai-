package app.payplan.mobile.auth

import app.payplan.mobile.specs.NativePayPlanAuthStorageSpec
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * TurboModule exposing Keystore-backed auth session storage and the persistent
 * installation UUIDv4 to JavaScript. Never logs tokens or identifiers.
 */
class PayPlanAuthStorageModule(
    reactContext: ReactApplicationContext,
) : NativePayPlanAuthStorageSpec(reactContext) {
    private val store = AuthSessionStore(reactContext)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun getOrCreateInstallationId(promise: Promise) {
        scope.launch {
            try {
                promise.resolve(store.getOrCreateInstallationId())
            } catch (_: Exception) {
                promise.reject("auth_storage_error", "Could not access installation identifier")
            }
        }
    }

    override fun saveSession(
        session: ReadableMap,
        promise: Promise,
    ) {
        val access = session.getString("accessToken").orEmpty()
        val refresh = session.getString("refreshToken").orEmpty()
        val sessionId = session.getString("sessionId").orEmpty()
        val expiresAt = session.getString("expiresAt").orEmpty()
        val authMethod = session.getString("authMethod").orEmpty()
        if (access.isEmpty() || refresh.isEmpty() || sessionId.isEmpty()) {
            promise.reject("auth_storage_invalid", "Incomplete auth session")
            return
        }
        scope.launch {
            try {
                store.saveSession(
                    AuthSessionStore.StoredSession(
                        accessToken = access,
                        refreshToken = refresh,
                        sessionId = sessionId,
                        expiresAt = expiresAt,
                        authMethod = authMethod,
                    ),
                )
                promise.resolve(null)
            } catch (_: Exception) {
                promise.reject("auth_storage_error", "Could not save auth session")
            }
        }
    }

    override fun loadSession(promise: Promise) {
        scope.launch {
            try {
                val s = store.loadSession()
                if (s == null) {
                    promise.resolve(null)
                } else {
                    val map =
                        Arguments.createMap().apply {
                            putString("accessToken", s.accessToken)
                            putString("refreshToken", s.refreshToken)
                            putString("sessionId", s.sessionId)
                            putString("expiresAt", s.expiresAt)
                            putString("authMethod", s.authMethod)
                        }
                    promise.resolve(map)
                }
            } catch (_: Exception) {
                promise.reject("auth_storage_error", "Could not load auth session")
            }
        }
    }

    override fun clearSession(promise: Promise) {
        scope.launch {
            try {
                store.clearSession()
                promise.resolve(null)
            } catch (_: Exception) {
                promise.reject("auth_storage_error", "Could not clear auth session")
            }
        }
    }

    override fun invalidate() {
        scope.cancel()
        super.invalidate()
    }
}
