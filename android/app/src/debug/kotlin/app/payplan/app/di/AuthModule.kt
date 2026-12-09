package app.payplan.app.di

import app.payplan.core.data.auth.AuthApi
import app.payplan.core.data.auth.AuthRepository
import app.payplan.core.data.auth.RemoteAuthRepository
import app.payplan.core.data.auth.SecureSessionStore
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

/** All installed builds use real authentication; missing configuration fails closed. */
@Module
@InstallIn(SingletonComponent::class)
object AuthModule {
    @Provides
    @Singleton
    fun authRepository(
        api: AuthApi,
        sessions: SecureSessionStore,
    ): AuthRepository = RemoteAuthRepository(api, sessions)
}
