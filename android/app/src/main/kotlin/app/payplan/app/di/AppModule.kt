package app.payplan.app.di

import android.content.Context
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.exceptions.ClearCredentialException
import app.payplan.app.BuildConfig
import app.payplan.app.locale.AppCompatLocaleController
import app.payplan.app.locale.LocaleController
import app.payplan.app.lock.Authenticator
import app.payplan.app.lock.BiometricAuthenticator
import app.payplan.app.plan.EngineFixedCostMath
import app.payplan.app.plan.EnginePlanMath
import app.payplan.app.plan.FixedCostMath
import app.payplan.app.plan.PlanMath
import app.payplan.core.data.auth.AuthApi
import app.payplan.core.data.auth.AuthRepository
import app.payplan.core.data.auth.LocalLoginAttemptStore
import app.payplan.core.data.auth.Login
import app.payplan.core.data.auth.SecureSessionStore
import app.payplan.core.data.auth.SessionStore
import app.payplan.core.data.db.DatabaseHolder
import app.payplan.core.data.plan.LocalPlanInputsRepository
import app.payplan.core.data.plan.LocalPlanRepository
import app.payplan.core.data.plan.PlanInputsRepository
import app.payplan.core.data.plan.PlanRepository
import app.payplan.core.data.profile.LocalProfileRepository
import app.payplan.core.data.profile.ProfileRepository
import app.payplan.core.data.security.KeystoreKeyWrapper
import app.payplan.engine.bridge.PayPlanEngine
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import java.time.Clock
import javax.inject.Singleton

/** core-data has no DI framework; it is wired here so the library stays plain Kotlin. */
@Module
@InstallIn(SingletonComponent::class)
object DataModule {
    @Provides
    @Singleton
    fun databaseHolder(
        @ApplicationContext context: Context,
    ): DatabaseHolder = DatabaseHolder(context)

    @Provides
    @Singleton
    fun profileRepository(holder: DatabaseHolder): ProfileRepository = LocalProfileRepository(holder::get)

    @Provides
    @Singleton
    fun planInputs(holder: DatabaseHolder): PlanInputsRepository = LocalPlanInputsRepository(holder::get)

    @Provides
    @Singleton
    fun authApi(): AuthApi = AuthApi(BuildConfig.PAYPLAN_API_URL)

    @Provides
    @Singleton
    fun secureSessions(
        @ApplicationContext context: Context,
        api: AuthApi,
    ): SecureSessionStore = SecureSessionStore(context.noBackupFilesDir, KeystoreKeyWrapper("payplan_auth_kek"), api)

    @Provides
    @Singleton
    fun sessionStore(
        store: SecureSessionStore,
        @ApplicationContext context: Context,
    ): SessionStore =
        object : SessionStore by store {
            override suspend fun end() {
                store.end()
                try {
                    CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest())
                } catch (_: ClearCredentialException) {
                    // PayPlan session is revoked. The explicit account picker remains available.
                }
            }
        }

    @Provides
    @Singleton
    fun clock(): Clock = Clock.systemUTC()

    /** The chosen rule and its history (FR-19–FR-24, FR-77). */
    @Provides
    @Singleton
    fun plans(
        holder: DatabaseHolder,
        clock: Clock,
    ): PlanRepository = LocalPlanRepository(holder::get, clock)

    /** The Go money engine (ADR-0004): every money number comes from it. */
    @Provides
    @Singleton
    fun engine(): PayPlanEngine = PayPlanEngine()

    /** [AuthRepository] comes from the debug or release `AuthModule`. */
    @Provides
    fun login(
        auth: AuthRepository,
        holder: DatabaseHolder,
        sessions: SessionStore,
        clock: Clock,
    ): Login = Login(auth, LocalLoginAttemptStore(holder::get), sessions, clock)
}

/** Android services behind interfaces, so view models are tested with fakes. */
@Module
@InstallIn(SingletonComponent::class)
interface PlatformModule {
    @Binds
    fun localeController(impl: AppCompatLocaleController): LocaleController

    @Binds
    fun authenticator(impl: BiometricAuthenticator): Authenticator

    @Binds
    fun fixedCostMath(impl: EngineFixedCostMath): FixedCostMath

    /** The plan's numbers (FR-19–FR-24). */
    @Binds
    fun planMath(impl: EnginePlanMath): PlanMath
}
