package app.payplan.core.data.db

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Update
import androidx.room.Upsert

/**
 * One money movement read from a bank SMS (FR-27 to FR-31). Holds only what
 * FR-29 allows: amount, counterparty, account last 4 digits, time and the
 * SMS hash. Never the SMS text. `smsHash` is unique, so the live receiver and
 * the inbox catch-up (FR-78) can never record the same SMS twice.
 *
 * `status`: pending (waiting for the user), tracked (a spend was added),
 * ignored ("Don't track", a rule or an untracked account), income /
 * not_in_plan / later (the user's answer for a credit, FR-30), cancelled
 * (failed or reversed payment, FR-31), done (a refund or reversal the user
 * applied), unsorted (a bank SMS the rules could not read, NFR-6).
 */
@Entity(
    tableName = "sms_transactions",
    indices = [Index(value = ["smsHash"], unique = true), Index("status"), Index("sentAtEpochMs")],
)
data class SmsTransactionEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val smsHash: String,
    /** debit or credit; null when unsorted. */
    val direction: String?,
    /** normal, refund, reversal or failed; null when unsorted. */
    val kind: String?,
    /** Null when unsorted. */
    val amountPaise: Long?,
    val counterparty: String?,
    val accountLast4: String?,
    val sentAtEpochMs: Long,
    val status: String,
    /** The spend this SMS added (tracked) or would undo (refund, reversal). */
    val spendId: Long? = null,
    /** The SMS a refund or reversal points back to. */
    val matchedId: Long? = null,
    val incomeSourceId: Long? = null,
    val createdAtEpochMs: Long,
    val decidedAtEpochMs: Long? = null,
    /** v13: bank, atm or credit_card (FR-35). */
    @ColumnInfo(defaultValue = "bank") val instrument: String = "bank",
)

@Dao
interface SmsTransactionDao {
    @Query("SELECT smsHash FROM sms_transactions WHERE smsHash IN (:hashes)")
    suspend fun existingHashes(hashes: List<String>): List<String>

    /** -1 when the hash is already there (a duplicate). */
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(row: SmsTransactionEntity): Long

    @Update
    suspend fun update(row: SmsTransactionEntity)

    @Query("SELECT * FROM sms_transactions WHERE id = :id")
    suspend fun get(id: Long): SmsTransactionEntity?

    @Query("SELECT * FROM sms_transactions WHERE status IN (:statuses) ORDER BY sentAtEpochMs DESC, id DESC LIMIT :limit")
    suspend fun withStatus(
        statuses: List<String>,
        limit: Int,
    ): List<SmsTransactionEntity>

    @Query("SELECT COUNT(*) FROM sms_transactions WHERE status IN (:statuses)")
    suspend fun count(statuses: List<String>): Int

    /** The most recent debit a refund or reversal may belong to. */
    @Query(
        "SELECT * FROM sms_transactions WHERE direction = 'debit' AND kind = 'normal' " +
            "AND amountPaise = :amountPaise AND status IN (:statuses) " +
            "AND sentAtEpochMs BETWEEN :fromEpochMs AND :toEpochMs " +
            "AND (:accountLast4 IS NULL OR accountLast4 IS NULL OR accountLast4 = :accountLast4) " +
            "AND (:counterparty IS NULL OR counterparty IS NULL OR counterparty = :counterparty COLLATE NOCASE) " +
            "ORDER BY sentAtEpochMs DESC LIMIT 1",
    )
    suspend fun findDebit(
        amountPaise: Long,
        accountLast4: String?,
        counterparty: String?,
        statuses: List<String>,
        fromEpochMs: Long,
        toEpochMs: Long,
    ): SmsTransactionEntity?

    @Query("SELECT * FROM sms_transactions WHERE spendId = :spendId AND status = 'tracked' LIMIT 1")
    suspend fun trackedBySpend(spendId: Long): SmsTransactionEntity?

    /** Waiting normal non-ATM debit SMS within ±2 hours for Duplicate Merge (FR-34). */
    @Query(
        "SELECT * FROM sms_transactions WHERE direction = 'debit' AND kind = 'normal' " +
            "AND instrument != 'atm' AND amountPaise = :amountPaise " +
            "AND status IN ('pending', 'later') " +
            "AND sentAtEpochMs BETWEEN :fromEpochMs AND :toEpochMs " +
            "ORDER BY ABS(sentAtEpochMs - :targetEpochMs) ASC, id ASC LIMIT 1",
    )
    suspend fun findManualMergeCandidate(
        amountPaise: Long,
        fromEpochMs: Long,
        toEpochMs: Long,
        targetEpochMs: Long,
    ): SmsTransactionEntity?

    @Query("SELECT * FROM sms_transactions WHERE status = 'wallet' ORDER BY sentAtEpochMs DESC, id DESC LIMIT 200")
    suspend fun walletEntries(): List<SmsTransactionEntity>

    @Query("SELECT MIN(sentAtEpochMs) FROM sms_transactions WHERE status = 'wallet'")
    suspend fun earliestWalletEpochMs(): Long?
}

/** "Always ignore from this person or merchant" (app-spec §5A). */
@Entity(tableName = "sms_rules", indices = [Index(value = ["counterparty"], unique = true)])
data class SmsRuleEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    /** The counterparty, lower case. (Not named `match`: an SQLite keyword.) */
    val counterparty: String,
    /** Only "ignore" in v1. */
    val action: String,
    val createdAtEpochMs: Long,
)

@Dao
interface SmsRuleDao {
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(rule: SmsRuleEntity): Long

    @Query("SELECT * FROM sms_rules ORDER BY counterparty")
    suspend fun all(): List<SmsRuleEntity>

    @Query("SELECT * FROM sms_rules WHERE counterparty = :counterparty LIMIT 1")
    suspend fun find(counterparty: String): SmsRuleEntity?

    @Query("DELETE FROM sms_rules WHERE id = :id")
    suspend fun delete(id: Long)
}

/**
 * The user's bank accounts, by last 4 digits, as seen in their SMS (app-spec
 * §5A "Choose accounts"). Money between two of them is an own transfer (FR-31).
 */
@Entity(tableName = "sms_accounts")
data class SmsAccountEntity(
    @PrimaryKey val last4: String,
    val tracked: Boolean,
    val firstSeenEpochMs: Long,
)

@Dao
interface SmsAccountDao {
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(account: SmsAccountEntity): Long

    @Query("SELECT * FROM sms_accounts ORDER BY firstSeenEpochMs")
    suspend fun all(): List<SmsAccountEntity>

    @Query("UPDATE sms_accounts SET tracked = :tracked WHERE last4 = :last4")
    suspend fun setTracked(
        last4: String,
        tracked: Boolean,
    )
}

/** The single SMS settings row: the user's consent and the catch-up mark. */
@Entity(tableName = "sms_settings")
data class SmsSettingsEntity(
    @PrimaryKey val id: Int = SINGLE_ROW_ID,
    /** The user allowed SMS tracking on the disclosure screen (Play policy). */
    val enabled: Boolean,
    /** "Not now": don't ask again before this day (app-spec §5). */
    val askAfterEpochDay: Long?,
    /** The newest SMS time the inbox catch-up has read (FR-78). */
    @ColumnInfo(defaultValue = "0") val readUpToEpochMs: Long = 0,
) {
    companion object {
        const val SINGLE_ROW_ID = 1
    }
}

@Dao
interface SmsSettingsDao {
    @Query("SELECT * FROM sms_settings WHERE id = ${SmsSettingsEntity.SINGLE_ROW_ID}")
    suspend fun get(): SmsSettingsEntity?

    @Upsert
    suspend fun upsert(settings: SmsSettingsEntity)
}
