package app.payplan.core.data.receipts

import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.ReceiptEntity
import app.payplan.core.data.ledger.Spend
import java.time.Clock
import java.time.LocalDate

enum class ReceiptProblem {
    TitleMissing,
    TextTooLong,
    AmountNotPositive,
    AmountTooLarge,
    FileMissing,
}

/** Input to save a new bill or receipt photo (FR-106, M13). Money is integer paise. */
data class NewReceipt(
    val spendId: Long? = null,
    val title: String,
    val merchant: String? = null,
    val amountPaise: Long? = null,
    val category: String? = null,
    val warrantyUntil: LocalDate? = null,
    val note: String? = null,
    val filePath: String,
    val fileSizeBytes: Long,
    val capturedOn: LocalDate? = null,
    val detailsJson: String? = null,
) {
    fun validate(): List<ReceiptProblem> =
        buildList {
            if (title.isBlank()) add(ReceiptProblem.TitleMissing)
            if (
                (detailsJson?.length ?: 0) > 32_768 ||
                title.length > MAX_TITLE ||
                (merchant?.length ?: 0) > Spend.MAX_NAME ||
                (category?.length ?: 0) > Spend.MAX_NAME ||
                (note?.length ?: 0) > Spend.MAX_NOTE
            ) {
                add(ReceiptProblem.TextTooLong)
            }
            if (amountPaise != null) {
                if (amountPaise <= 0) add(ReceiptProblem.AmountNotPositive)
                if (amountPaise > Spend.MAX_AMOUNT_PAISE) add(ReceiptProblem.AmountTooLarge)
            }
            if (filePath.isBlank() || fileSizeBytes !in 1L..MAX_BYTES) {
                add(ReceiptProblem.FileMissing)
            }
        }

    companion object {
        const val MAX_TITLE = 80
        const val MAX_BYTES = 199_999L
    }
}

/** A stored bill or receipt photo record. Money is integer paise. */
data class Receipt(
    val id: Long,
    val spendId: Long?,
    val title: String,
    val merchant: String?,
    val amountPaise: Long?,
    val category: String?,
    val warrantyUntil: LocalDate?,
    val note: String?,
    val filePath: String,
    val fileSizeBytes: Long,
    val capturedOn: LocalDate,
    val createdAtEpochMs: Long,
    val detailsJson: String? = null,
)

/**
 * Bill and receipt photo storage in the encrypted database (FR-106, FR-110, M13).
 * Images stay compressed inside app-private storage; nothing is ever uploaded
 * without explicit encrypted backup/sync.
 */
interface ReceiptRepository {
    suspend fun list(limit: Int = DEFAULT_LIMIT): List<Receipt>

    suspend fun search(
        query: String,
        limit: Int = DEFAULT_LIMIT,
    ): List<Receipt>

    suspend fun forSpend(spendId: Long): List<Receipt>

    suspend fun save(item: NewReceipt): Long

    /** Deletes the database row and returns what was removed so the caller can remove the file. */
    suspend fun delete(id: Long): Receipt?

    companion object {
        const val DEFAULT_LIMIT = 100
    }
}

class LocalReceiptRepository(
    private val database: suspend () -> PayPlanDatabase,
    private val clock: Clock,
) : ReceiptRepository {
    override suspend fun list(limit: Int): List<Receipt> =
        database().receiptDao().list(limit).map { it.toDomain() }

    override suspend fun search(
        query: String,
        limit: Int,
    ): List<Receipt> {
        val trimmed = query.trim()
        if (trimmed.isEmpty()) return list(limit)
        val escaped = trimmed.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        return database().receiptDao().search("%$escaped%", limit).map { it.toDomain() }
    }

    override suspend fun forSpend(spendId: Long): List<Receipt> =
        database().receiptDao().forSpend(spendId).map { it.toDomain() }

    override suspend fun save(item: NewReceipt): Long {
        require(item.validate().isEmpty()) { "invalid receipt: ${item.validate()}" }
        val day = item.capturedOn ?: LocalDate.now(clock)
        return database().receiptDao().insert(
            ReceiptEntity(
                spendId = item.spendId,
                title = item.title.trim(),
                merchant = item.merchant?.trim()?.takeIf { it.isNotEmpty() },
                amountPaise = item.amountPaise,
                category = item.category?.trim()?.takeIf { it.isNotEmpty() },
                warrantyUntilEpochDay = item.warrantyUntil?.toEpochDay(),
                note = item.note?.trim()?.takeIf { it.isNotEmpty() },
                filePath = item.filePath,
                fileSizeBytes = item.fileSizeBytes,
                capturedOnEpochDay = day.toEpochDay(),
                createdAtEpochMs = clock.millis(),
                detailsJson = item.detailsJson,
            ),
        )
    }

    override suspend fun delete(id: Long): Receipt? {
        val dao = database().receiptDao()
        val existing = dao.get(id) ?: return null
        dao.delete(id)
        return existing.toDomain()
    }
}

private fun ReceiptEntity.toDomain(): Receipt =
    Receipt(
        id = id,
        spendId = spendId,
        title = title,
        merchant = merchant,
        amountPaise = amountPaise,
        category = category,
        warrantyUntil = warrantyUntilEpochDay?.let(LocalDate::ofEpochDay),
        note = note,
        filePath = filePath,
        fileSizeBytes = fileSizeBytes,
        capturedOn = LocalDate.ofEpochDay(capturedOnEpochDay),
        createdAtEpochMs = createdAtEpochMs,
        detailsJson = detailsJson,
    )
