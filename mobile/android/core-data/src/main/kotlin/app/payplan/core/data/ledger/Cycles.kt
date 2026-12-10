package app.payplan.core.data.ledger

import androidx.room.withTransaction
import app.payplan.core.data.db.CycleEntity
import app.payplan.core.data.db.PayPlanDatabase
import java.time.Clock
import java.time.LocalDate

/** A plan month as the engine built it (FR-36): [start] to [end], both included. */
data class Cycle(
    val id: Long = 0,
    val scheduled: LocalDate,
    val start: LocalDate,
    val end: LocalDate,
    /** The first month, joined part-way through (amounts shared by days left). */
    val partial: Boolean = false,
)

/** What happened when a new month was started. */
sealed interface CycleStart {
    data class Started(
        val cycle: Cycle,
    ) : CycleStart

    /** A month for this pay date or a later one is already running: nothing changed. */
    data class AlreadyStarted(
        val cycle: Cycle,
    ) : CycleStart
}

/**
 * Plan months on the encrypted database (FR-36–FR-38). A month starts only
 * when the user confirms the salary (FR-37); the dates come from the engine.
 */
interface CycleRepository {
    /** The month running now, or null before the first one. */
    suspend fun current(): Cycle?

    /**
     * Starts the month for [cycle]'s pay date. When it starts before the
     * running month's last day (early salary, FR-38), the running month is
     * closed the day before, so no day is in two months.
     */
    suspend fun start(cycle: Cycle): CycleStart
}

class LocalCycleRepository(
    private val database: suspend () -> PayPlanDatabase,
    private val clock: Clock,
) : CycleRepository {
    override suspend fun current(): Cycle? = database().cycleDao().latest()?.toModel()

    override suspend fun start(cycle: Cycle): CycleStart {
        require(!cycle.end.isBefore(cycle.start)) { "a cycle ends on or after its start" }
        val db = database()
        return db.withTransaction {
            val dao = db.cycleDao()
            val running = dao.latest()
            if (running != null && running.scheduledEpochDay >= cycle.scheduled.toEpochDay()) {
                CycleStart.AlreadyStarted(running.toModel())
            } else {
                val previousEnd = cycle.start.minusDays(1).toEpochDay()
                if (running != null && running.endEpochDay > previousEnd) {
                    dao.setEnd(running.id, maxOf(previousEnd, running.startEpochDay))
                }
                val row =
                    CycleEntity(
                        scheduledEpochDay = cycle.scheduled.toEpochDay(),
                        startEpochDay = cycle.start.toEpochDay(),
                        endEpochDay = cycle.end.toEpochDay(),
                        partial = cycle.partial,
                        createdAtEpochMs = clock.millis(),
                    )
                CycleStart.Started(row.copy(id = dao.insert(row)).toModel())
            }
        }
    }
}

private fun CycleEntity.toModel() =
    Cycle(
        id = id,
        scheduled = LocalDate.ofEpochDay(scheduledEpochDay),
        start = LocalDate.ofEpochDay(startEpochDay),
        end = LocalDate.ofEpochDay(endEpochDay),
        partial = partial,
    )
