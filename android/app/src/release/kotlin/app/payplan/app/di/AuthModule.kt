package app.payplan.app.di

import app.payplan.core.data.auth.AuthRepository
import app.payplan.core.data.auth.NoAuthService
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

/**
 * Release builds: no login service until M10, so every login is refused.
 * The fake lives only in the debug source set and cannot reach a release.
 */
@Module
@InstallIn(SingletonComponent::class)
object AuthModule {
    @Provides
    @Singleton
    fun authRepository(): AuthRepository = NoAuthService()
}
