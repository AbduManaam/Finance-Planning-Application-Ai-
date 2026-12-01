package app.payplan.app.di

import app.payplan.core.data.auth.AuthRepository
import app.payplan.core.data.auth.FakeAuthRepository
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

/** Debug builds: the fake login (code 123456) until the server login exists (M10). */
@Module
@InstallIn(SingletonComponent::class)
object AuthModule {
    @Provides
    @Singleton
    fun authRepository(): AuthRepository = FakeAuthRepository()
}
