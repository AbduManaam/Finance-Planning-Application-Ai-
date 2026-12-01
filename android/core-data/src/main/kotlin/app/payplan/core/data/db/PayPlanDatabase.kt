package app.payplan.core.data.db

import android.content.Context
import androidx.annotation.WorkerThread
import androidx.room.AutoMigration
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Upsert
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import kotlinx.coroutines.flow.Flow
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory
import java.io.File

/**
 * The single profile row: settings the app needs before any plan exists.
 * Money is integer paise (CLAUDE.md non-negotiables).
 */
@Entity(tableName = "profile")
data class ProfileEntity(
    @PrimaryKey val id: Int = SINGLE_ROW_ID,
    val language: String,
    val persona: String,
    val dailyFloorPaise: Long,
    val appLockEnabled: Boolean,
) {
    companion object {
        const val SINGLE_ROW_ID = 1
    }
}

@Dao
interface ProfileDao {
    @Query("SELECT * FROM profile WHERE id = ${ProfileEntity.SINGLE_ROW_ID}")
    fun observe(): Flow<ProfileEntity?>

    @Query("SELECT * FROM profile WHERE id = ${ProfileEntity.SINGLE_ROW_ID}")
    suspend fun get(): ProfileEntity?

    @Upsert
    suspend fun upsert(profile: ProfileEntity)
}

/**
 * PayPlan's on-phone database, encrypted with SQLCipher (NFR-8, ADR-0001).
 * Migrations are forward-only and each has a device test (CLAUDE.md).
 * v2: `session` and `login_attempts` (FR-1).
 */
@Database(
    entities = [ProfileEntity::class, SessionEntity::class, LoginAttemptsEntity::class],
    version = 2,
    exportSchema = true,
    autoMigrations = [AutoMigration(from = 1, to = 2)],
)
abstract class PayPlanDatabase : RoomDatabase() {
    abstract fun profileDao(): ProfileDao

    abstract fun sessionDao(): SessionDao

    abstract fun loginAttemptsDao(): LoginAttemptsDao

    companion object {
        const val FILE_NAME = "payplan.db"

        @Volatile private var instance: PayPlanDatabase? = null

        init {
            System.loadLibrary("sqlcipher")
        }

        /**
         * The process-wide database. One instance per process keeps Room's
         * invalidation tracking (Flow updates) consistent across screens,
         * receivers and workers. Call off the main thread: the first call
         * does Keystore work and file I/O.
         */
        @WorkerThread
        fun getInstance(context: Context): PayPlanDatabase =
            instance ?: synchronized(this) {
                instance ?: open(context.applicationContext).also { instance = it }
            }

        /** Opens a separate database; for tests, use [getInstance] in the app. */
        @WorkerThread
        internal fun open(
            context: Context,
            fileName: String = FILE_NAME,
            keyProvider: DatabaseKeyProvider = defaultKeyProvider(context, fileName),
        ): PayPlanDatabase =
            Room
                .databaseBuilder(context, PayPlanDatabase::class.java, fileName)
                .openHelperFactory(SupportOpenHelperFactory(keyProvider.getOrCreateKey()))
                .build()

        internal fun defaultKeyProvider(
            context: Context,
            fileName: String,
        ): DatabaseKeyProvider =
            DatabaseKeyProvider(
                keyFile = File(context.noBackupFilesDir, "$fileName.key"),
                wrapper = KeystoreKeyWrapper(),
                databaseFile = context.getDatabasePath(fileName),
            )
    }
}
