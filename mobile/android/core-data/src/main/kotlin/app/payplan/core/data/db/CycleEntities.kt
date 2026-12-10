package app.payplan.core.data.db

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query

/**
 * One plan month (FR-36): from the day the salary was seen or confirmed to
 * the day before the next pay day. The engine builds it (`cycle`); this row
 * only keeps it. One row per scheduled pay date.
 */
@Entity(tableName = "cycles", indices = [Index(value = ["scheduledEpochDay"], unique = true)])
data class CycleEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val scheduledEpochDay: Long,
    val startEpochDay: Long,
    val endEpochDay: Long,
    /** The first month, joined part-way: its amounts are shared by the days left. */
    val partial: Boolean,
    val createdAtEpochMs: Long,
)

@Dao
interface CycleDao {
    @Query("SELECT * FROM cycles ORDER BY scheduledEpochDay DESC LIMIT 1")
    suspend fun latest(): CycleEntity?

    @Insert
    suspend fun insert(cycle: CycleEntity): Long

    /** FR-38: an early salary closes the previous cycle the day before. */
    @Query("UPDATE cycles SET endEpochDay = :endEpochDay WHERE id = :id")
    suspend fun setEnd(
        id: Long,
        endEpochDay: Long,
    )
}
