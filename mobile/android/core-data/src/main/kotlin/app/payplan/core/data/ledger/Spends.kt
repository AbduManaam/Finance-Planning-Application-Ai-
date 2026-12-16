package app.payplan.core.data.ledger

import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.SpendEntity
import java.time.Clock
import java.time.LocalDate

/** The plan bucket kinds a spend can come from (docs/srs.md §4.5). */
enum class BucketKind(
    val key: String,
) {
    Spend("spend"),
    Invest("invest"),
    Save("save"),
    ;

    companion object {
        fun fromKey(key: String): BucketKind? = entries.firstOrNull { it.key == key }
    }
}

/** How a spend was captured: typed (FR-25), from a bank SMS (FR-27) or by Scan & Pay (FR-68). */
enum class SpendSource(
    val key: String,
) {
    Manual("manual"),
    Sms("sms"),
    Scan("scan"),
    ;

    companion object {
        fun fromKey(key: String): SpendSource? = entries.firstOrNull { it.key == key }
    }
}

/** How the spend was paid (FR-26): Cash, UPI, Credit Card, or null when unspecified. */
enum class PaymentMethod(
    val key: String,
) {
    Cash("cash"),
    Upi("upi"),
    CreditCard("credit_card"),
    ;

    companion object {
        fun fromKey(key: String): PaymentMethod? = entries.firstOrNull { it.key == key }
    }
}

enum class SpendProblem {
    AmountNotPositive,
    AmountTooLarge,
    BucketMissing,
    TextTooLong,
}

/** A spend the user added (FR-25). [amountPaise] is positive integer paise. */
data class Spend(
    val id: Long = 0,
    val amountPaise: Long,
    val bucketName: String,
    val bucketKind: BucketKind,
    val category: String? = null,
    val note: String? = null,
    val spentOn: LocalDate,
    val source: SpendSource = SpendSource.Manual,
    val paymentMethod: PaymentMethod? = null,
    val createdAtEpochMs: Long = 0L,
    val includedInSnapshotId: Long? = null,
) {
    fun validate(): List<SpendProblem> =
        buildList {
            if (amountPaise <= 0) add(SpendProblem.AmountNotPositive)
            if (amountPaise > MAX_AMOUNT_PAISE) add(SpendProblem.AmountTooLarge)
            if (bucketName.isBlank()) add(SpendProblem.BucketMissing)
            if (bucketName.length > MAX_NAME || (category?.length ?: 0) > MAX_NAME || (note?.length ?: 0) > MAX_NOTE) {
                add(SpendProblem.TextTooLong)
            }
        }

    companion object {
        /** The engine's limit (engine/money.go MaxAmount), ₹10 lakh crore. */
        const val MAX_AMOUNT_PAISE = 1_000_000_000_000_000L
        const val MAX_NAME = 40
        const val MAX_NOTE = 140
    }
}

/**
 * Spends on the encrypted database (FR-25). Amounts are stored as given;
 * the engine adds them up (spendStatus), never this class.
 */
interface SpendRepository {
    /** Saves a valid spend and returns its id. */
    suspend fun add(spend: Spend): Long

    /** Spends dated [from] to [to], both included, newest first. */
    suspend fun between(
        from: LocalDate,
        to: LocalDate,
    ): List<Spend>

    suspend fun delete(id: Long)

    suspend fun markIncludedInSnapshot(
        id: Long,
        snapshotId: Long?,
    )
}

class LocalSpendRepository(
    private val database: suspend () -> PayPlanDatabase,
    private val clock: Clock,
) : SpendRepository {
    override suspend fun add(spend: Spend): Long {
        require(spend.validate().isEmpty()) { "validate a spend before saving it" }
        return database().spendDao().insert(
            SpendEntity(
                amountPaise = spend.amountPaise,
                bucketName = spend.bucketName.trim(),
                bucketKind = spend.bucketKind.key,
                category = spend.category?.trim()?.ifEmpty { null },
                note = spend.note?.trim()?.ifEmpty { null },
                spentOnEpochDay = spend.spentOn.toEpochDay(),
                source = spend.source.key,
                createdAtEpochMs = clock.millis(),
                paymentMethod = spend.paymentMethod?.key,
                includedInSnapshotId = spend.includedInSnapshotId,
            ),
        )
    }

    override suspend fun between(
        from: LocalDate,
        to: LocalDate,
    ): List<Spend> = database().spendDao().between(from.toEpochDay(), to.toEpochDay()).map { it.toModel() }

    override suspend fun delete(id: Long) = database().spendDao().delete(id)

    override suspend fun markIncludedInSnapshot(
        id: Long,
        snapshotId: Long?,
    ) = database().spendDao().setIncludedInSnapshot(id, snapshotId)
}

/** Unknown keys from a newer app version read as the safest values. */
private fun SpendEntity.toModel() =
    Spend(
        id = id,
        amountPaise = amountPaise,
        bucketName = bucketName,
        bucketKind = BucketKind.fromKey(bucketKind) ?: BucketKind.Spend,
        category = category,
        note = note,
        spentOn = LocalDate.ofEpochDay(spentOnEpochDay),
        source = SpendSource.fromKey(source) ?: SpendSource.Manual,
        paymentMethod = paymentMethod?.let(PaymentMethod::fromKey),
        createdAtEpochMs = createdAtEpochMs,
        includedInSnapshotId = includedInSnapshotId,
    )
