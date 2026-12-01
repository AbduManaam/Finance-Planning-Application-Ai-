package app.payplan.app.di

import android.content.Context
import app.payplan.app.locale.AppCompatLocaleController
import app.payplan.app.locale.LocaleController
import app.payplan.core.data.db.DatabaseHolder
import app.payplan.core.data.profile.LocalProfileRepository
import app.payplan.core.data.profile.ProfileRepository
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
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
}

@Module
@InstallIn(SingletonComponent::class)
interface LocaleModule {
    @Binds
    fun localeController(impl: AppCompatLocaleController): LocaleController
}
