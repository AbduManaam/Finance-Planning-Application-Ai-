package app.payplan.app.di

import app.payplan.core.data.auth.AuthRepository
import app.payplan.core.data.auth.FakeAuthRepository
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

/**
 * Preview builds (release speed, debug signing, for phone checks): the fake
 * login (code 123456), as in debug. Release builds keep refusing every login.
 */
@Module
@InstallIn(SingletonComponent::class)
object AuthModule {
    @Provides
    @Singleton
    fun authRepository(): AuthRepository = FakeAuthRepository()
}
