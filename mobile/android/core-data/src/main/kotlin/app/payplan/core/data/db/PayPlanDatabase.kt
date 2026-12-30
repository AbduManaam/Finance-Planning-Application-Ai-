package app.payplan.core.data.db

import android.content.Context
import androidx.annotation.WorkerThread
import androidx.room.AutoMigration
import androidx.room.ColumnInfo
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
    // v3 (onboarding, M3). Null age band or occupation: not answered or skipped (FR-79).
    val ageBand: String? = null,
    val occupation: String? = null,
    /** Where onboarding resumes; [ONBOARDING_DONE] once finished. */
    @ColumnInfo(defaultValue = ONBOARDING_START) val onboardingStep: String = ONBOARDING_START,
    /** Q-L option B: the user said there are none, which differs from "not answered". */
    @ColumnInfo(defaultValue = "0") val noFixedCosts: Boolean = false,
    /**
     * FR-9: the user's preference for one plan per income source. A
     * preference only — `plans.mode` says how a plan was actually built, and
     * nothing that plans money reads this. The onboarding question is hidden
     * in v1 (Q-O) and returns at M12 with Plus; the column stays so the
     * answer is not lost.
     */
    @ColumnInfo(defaultValue = "0") val planPerSource: Boolean = false,
    /** v10: the app's text font, one of `Profile.FONTS`; "system" is the phone's own font. */
    @ColumnInfo(defaultValue = "system") val font: String = "system",
    /** v19: optional display name for Home greeting & Profile sheet. */
    @ColumnInfo(defaultValue = "NULL") val displayName: String? = null,
) {
    companion object {
        const val SINGLE_ROW_ID = 1
        const val ONBOARDING_START = "about_you"
        const val ONBOARDING_DONE = "done"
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
 * v3: onboarding (M3): `income_sources`, `fixed_costs`, `goals`, and profile columns.
 * v4: the plan (M4): `plans` and the append-only `plan_versions`.
 * v5: `plans.mode` and the index that keeps the combined plan single (Q-O).
 * v6: `spends` (FR-25, M5).
 * v7: `cycles` (FR-36–FR-38, M5).
 * v8: `month_reviews` (FR-51, FR-52, M8).
 * v9: `sms_transactions`, `sms_rules`, `sms_accounts`, `sms_settings` (FR-27–FR-31, M6).
 * v10: `profile.font`, the app's text font.
 * v11: `scan_payments` (FR-68–FR-70, M14).
 * v12: `spends.paymentMethod` (FR-26, Cash / UPI).
 * v13: `sms_transactions.instrument` (`bank` / `atm` / `credit_card`, FR-35).
 * v14: `fixed_costs.nextDueYearMonth` (anchor `YYYYMM` for non-monthly bill reminders, FR-43).
 * v15: `cycles.actualIncomePaise`, `cycles.bonusChoice`, `cycles.coverShortfallFromSavings` (FR-39, FR-40).
 * v16: `receipts` (bill & receipt photo metadata, FR-106, M13).
 * v17: `goal_contributions` ledger and `month_reviews.rolloverConfirmed` (authoritative goal savings ledger).
 * v18: `balance_snapshots`, `snapshot_bill_items`, cycle state & spend/ledger snapshot reconciliation (ADR-0011).
 * v19: `profile.displayName`, optional user-facing name shown on Home & Profile sheet.
 * v20: nullable reviewed receipt details. No raw recognition text.
 */
@Database(
    entities = [
        ProfileEntity::class,
        SessionEntity::class,
        LoginAttemptsEntity::class,
        IncomeSourceEntity::class,
        FixedCostEntity::class,
        GoalEntity::class,
        GoalContributionEntity::class,
        PlanEntity::class,
        PlanVersionEntity::class,
        SpendEntity::class,
        CycleEntity::class,
        BalanceSnapshotEntity::class,
        SnapshotBillItemEntity::class,
        MonthReviewEntity::class,
        SmsTransactionEntity::class,
        SmsRuleEntity::class,
        SmsAccountEntity::class,
        SmsSettingsEntity::class,
        ScanPaymentEntity::class,
        ReceiptEntity::class,
    ],
    version = 20,
    exportSchema = true,
    autoMigrations = [
        AutoMigration(from = 1, to = 2),
        AutoMigration(from = 2, to = 3),
        AutoMigration(from = 3, to = 4),
        AutoMigration(from = 5, to = 6),
        AutoMigration(from = 6, to = 7),
        AutoMigration(from = 7, to = 8),
        AutoMigration(from = 8, to = 9),
        AutoMigration(from = 9, to = 10),
        AutoMigration(from = 10, to = 11),
        AutoMigration(from = 11, to = 12),
        AutoMigration(from = 12, to = 13),
        AutoMigration(from = 13, to = 14),
        AutoMigration(from = 14, to = 15),
        AutoMigration(from = 15, to = 16),
        AutoMigration(from = 18, to = 19),
        AutoMigration(from = 19, to = 20),
    ],
)
abstract class PayPlanDatabase : RoomDatabase() {
    abstract fun profileDao(): ProfileDao

    abstract fun sessionDao(): SessionDao

    abstract fun loginAttemptsDao(): LoginAttemptsDao

    abstract fun incomeSourceDao(): IncomeSourceDao

    abstract fun fixedCostDao(): FixedCostDao

    abstract fun goalDao(): GoalDao

    abstract fun goalContributionDao(): GoalContributionDao

    abstract fun planDao(): PlanDao

    abstract fun planVersionDao(): PlanVersionDao

    abstract fun spendDao(): SpendDao

    abstract fun cycleDao(): CycleDao

    abstract fun balanceSnapshotDao(): BalanceSnapshotDao

    abstract fun monthReviewDao(): MonthReviewDao

    abstract fun smsTransactionDao(): SmsTransactionDao

    abstract fun smsRuleDao(): SmsRuleDao

    abstract fun smsAccountDao(): SmsAccountDao

    abstract fun smsSettingsDao(): SmsSettingsDao

    abstract fun scanPaymentDao(): ScanPaymentDao

    abstract fun receiptDao(): ReceiptDao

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
                .addMigrations(MIGRATION_4_5, MIGRATION_16_17, MIGRATION_17_18)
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

        /** Closes the DB, deletes SQLCipher files and removes the Keystore KEK (FR-5, DPDP Act). */
        @WorkerThread
        fun wipeAll(context: Context) {
            val appContext = context.applicationContext
            synchronized(this) {
                val previous = instance
                instance = null
                previous?.close()
                val database = appContext.getDatabasePath(FILE_NAME)
                if (database.exists()) check(appContext.deleteDatabase(FILE_NAME))
                check(!database.exists())
                for (suffix in listOf("-wal", "-shm", "-journal")) {
                    val sidecar = File(database.path + suffix)
                    check(!sidecar.exists() || sidecar.delete())
                }
                for (suffix in listOf(".key.tmp", ".key")) {
                    val key = File(appContext.noBackupFilesDir, FILE_NAME + suffix)
                    check(!key.exists() || key.delete())
                }
                KeystoreKeyWrapper.deleteAlias()
            }
        }
    }
}
