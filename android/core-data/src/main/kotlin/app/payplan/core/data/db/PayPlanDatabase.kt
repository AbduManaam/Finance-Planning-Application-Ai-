package app.payplan.core.data.db

import android.content.Context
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

/** PayPlan's on-phone database, encrypted with SQLCipher (NFR-8, ADR-0001). */
@Database(entities = [ProfileEntity::class], version = 1, exportSchema = true)
abstract class PayPlanDatabase : RoomDatabase() {
    abstract fun profileDao(): ProfileDao

    companion object {
        const val FILE_NAME = "payplan.db"
        private const val KEY_FILE_NAME = "payplan.db.key"

        init {
            System.loadLibrary("sqlcipher")
        }

        /**
         * Opens the encrypted database. The key comes from [keyProvider]; by
         * default a Keystore-wrapped key stored in no-backup storage.
         */
        fun open(
            context: Context,
            keyProvider: DatabaseKeyProvider = defaultKeyProvider(context),
            fileName: String = FILE_NAME,
        ): PayPlanDatabase =
            Room
                .databaseBuilder(context, PayPlanDatabase::class.java, fileName)
                .openHelperFactory(SupportOpenHelperFactory(keyProvider.getOrCreateKey()))
                .build()

        fun defaultKeyProvider(context: Context): DatabaseKeyProvider =
            DatabaseKeyProvider(File(context.noBackupFilesDir, KEY_FILE_NAME), KeystoreKeyWrapper())
    }
}
