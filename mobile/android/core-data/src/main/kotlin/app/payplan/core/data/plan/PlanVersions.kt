package app.payplan.core.data.plan

import java.time.Instant
import java.time.LocalDate

/**
 * The plan the user chose: which rule, and the split exactly as the engine
 * described it. [splitJson] is never read here — core-data stores the
 * engine's own bytes and hands them back unchanged, so a saved plan can be
 * replayed without any second place working out what a rule means
 * (CLAUDE.md: every money number comes from the engine).
 */
data class PlanVersion(
    val id: Long = 0,
    val planId: Long,
    val rule: String,
    val splitJson: String,
    val effectiveFrom: LocalDate,
    val reason: PlanChangeReason,
    val createdAt: Instant,
)

/**
 * How a plan covers the user's income (Q-O, SRS §8).
 *
 * v1 has one mode: all income is planned together and the app shows one daily
 * safe-to-spend number. [PerSource] is reserved for the Plus feature that
 * plans each income separately; nothing in v1 writes it.
 *
 * This, on the plan row, is the only thing that says how a plan was built.
 * `profile.planPerSource` is the user's preference, recorded in onboarding and
 * read by nothing that plans — see [PlanRepository].
 */
enum class PlanMode(
    val key: String,
) {
    Combined("combined"),
    PerSource("per_source"),
    ;

    companion object {
        fun fromKey(key: String): PlanMode = entries.firstOrNull { it.key == key } ?: Combined
    }
}

/** Why a version was written (app-spec §6B `plan_versions.created_reason`). */
enum class PlanChangeReason(
    val key: String,
) {
    /** The first choice, made during onboarding. Not a change (FR-77). */
    Onboarding("onboarding"),
    NextMonth("next_month"),
    FutureMonth("future_month"),
    MidMonth("mid_month"),
    GoalFix("goal_fix"),

    /**
     * FR-49: a scheduled change was cancelled. The version restates the plan
     * in force from the same date (versions are append-only, FR-50). Not a
     * change, so it never uses up the day's one change (FR-77).
     */
    Cancel("cancel"),
    ;

    /** FR-77: only real changes count toward the one change a day. */
    val countsAsChange: Boolean get() = this != Onboarding && this != Cancel

    companion object {
        fun fromKey(key: String): PlanChangeReason = entries.firstOrNull { it.key == key } ?: MidMonth
    }
}

/** What happened when a rule was saved. */
sealed interface PlanChangeResult {
    data class Saved(
        val version: PlanVersion,
    ) : PlanChangeResult

    /**
     * FR-77: a rule change was already saved today, so this one is refused and
     * the screen says when the last one was. [nextAllowedOn] is the first day
     * another change can be saved.
     */
    data class AlreadyChangedToday(
        val lastChangedOn: LocalDate,
        val nextAllowedOn: LocalDate,
    ) : PlanChangeResult
}
