package app.payplan.core.data.plan

// What the user tells the app in onboarding (M3): incomes, fixed costs and
// goals. Money is integer paise (CLAUDE.md). Each `validate()` returns the
// problems a screen shows; an empty list means the value can be saved.

/** Q-K: used only to suggest a rule (FR-6). There is no under-18 band (Q-I). */
enum class AgeBand(
    val key: String,
) {
    From18To24("18_24"),
    From25To34("25_34"),
    From35To44("35_44"),
    From45To59("45_59"),
    From60("60_plus"),
    ;

    companion object {
        fun fromKey(key: String?): AgeBand? = entries.firstOrNull { it.key == key }
    }
}

/** FR-6. The keys match the engine's `Occupation` (engine/recommend.go). */
enum class Occupation(
    val key: String,
) {
    Student("student"),
    FirstJob("first_job"),
    Salaried("salaried"),
    Freelancer("freelancer"),
    Family("family"),
    Retired("retired"),
    Other("other"),
    ;

    companion object {
        fun fromKey(key: String?): Occupation? = entries.firstOrNull { it.key == key }
    }
}

enum class IncomeType(
    val key: String,
) {
    Salary("salary"),
    Freelance("freelance"),
    Business("business"),
    Pension("pension"),
    Rent("rent"),
    Allowance("allowance"),
    Other("other"),
    ;

    companion object {
        fun fromKey(key: String): IncomeType = entries.firstOrNull { it.key == key } ?: Other
    }
}

/** Q-J: monthly on a pay day, or irregular with an estimate and a minimum. */
enum class IncomeFrequency(
    val key: String,
) {
    Monthly("monthly"),
    Irregular("irregular"),
    ;

    companion object {
        /**
         * An unknown key (e.g. from a newer version's backup) reads as Irregular:
         * then only the minimum is planned, never money that may not come.
         */
        fun fromKey(key: String): IncomeFrequency = entries.firstOrNull { it.key == key } ?: Irregular
    }
}

enum class InputProblem {
    NameMissing,
    AmountNotPositive,
    AmountTooLarge,
    PayDayOutOfRange,
    PayDayMissing,
    MinimumNegative,
    MinimumAboveEstimate,
    MinimumOnMonthlyIncome,
    DueDayOutOfRange,
    RepeatNotSupported,
    SavedNegative,
    SavedAboveTarget,
    TargetMonthInvalid,
    GoalArchived,
}

/** Active goals appear in plans/projections; archived goals keep ledger history read-only. */
enum class GoalStatus(
    val key: String,
) {
    Active("active"),
    Archived("archived"),
    ;

    companion object {
        fun fromKey(key: String?): GoalStatus = entries.firstOrNull { it.key == key } ?: Active
    }
}

/** Type of entry in the authoritative goal savings ledger (`goal_contributions`). */
enum class GoalContributionType(
    val key: String,
) {
    Opening("opening"),
    Contribution("contribution"),
    Withdrawal("withdrawal"),
    Correction("correction"),
    Rollover("rollover"),
    ;

    companion object {
        fun fromKey(key: String): GoalContributionType? = entries.firstOrNull { it.key == key }
    }
}

/** Origin of a goal savings ledger entry. */
enum class GoalContributionSource(
    val key: String,
) {
    Onboarding("onboarding"),
    Manual("manual"),
    MonthEnd("month_end"),
    Migration("migration"),
    Reversal("reversal"),
    ;

    companion object {
        fun fromKey(key: String): GoalContributionSource? = entries.firstOrNull { it.key == key }
    }
}

/** Deterministic rejection codes for goal ledger writes. */
enum class GoalLedgerProblem {
    AmountNotPositive,
    AmountTooLarge,
    NoteTooLong,
    GoalNotFound,
    GoalArchived,
    SavedAboveTarget,
    InsufficientSaved,
    EntryNotFound,
    AlreadyReversed,
    IdempotencyConflict,
}

/** Cash boundary effect of a goal contribution/withdrawal against a balance snapshot (ADR-0011). */
enum class GoalCashImpact(
    val key: String,
) {
    OutsideScope("outside_scope"),
    InScopeEarmark("in_scope_earmark"),
    ReturnedToScope("returned_to_scope"),
    None("none"),
    ;

    companion object {
        fun fromKey(key: String): GoalCashImpact? = entries.firstOrNull { it.key == key }
    }
}

data class GoalContribution(
    val id: Long = 0,
    val goalId: Long,
    val goalName: String = "",
    val cycleId: Long? = null,
    val type: GoalContributionType,
    val source: GoalContributionSource,
    val deltaPaise: Long,
    val balanceAfterPaise: Long,
    val occurredAtEpochMs: Long? = null,
    val recordedAtEpochMs: Long = 0,
    val note: String? = null,
    val idempotencyKey: String? = null,
    val sourceRef: String? = null,
    val reversedEntryId: Long? = null,
    val cashImpact: GoalCashImpact = GoalCashImpact.OutsideScope,
)

data class GoalCycleSummary(
    val cycleId: Long,
    val goalId: Long?,
    val netPaise: Long,
    val contributedPaise: Long,
    val withdrawnPaise: Long,
)

sealed interface GoalLedgerResult {
    data class Recorded(
        val entry: GoalContribution,
        val goal: Goal,
    ) : GoalLedgerResult

    data class Duplicate(
        val entry: GoalContribution,
        val goal: Goal,
    ) : GoalLedgerResult

    data class Rejected(
        val problem: GoalLedgerProblem,
    ) : GoalLedgerResult
}

sealed interface GoalDeleteOutcome {
    data object Deleted : GoalDeleteOutcome

    data object Archived : GoalDeleteOutcome

    data object NotFound : GoalDeleteOutcome
}

sealed interface GoalSaveOutcome {
    data class Saved(
        val id: Long,
    ) : GoalSaveOutcome

    data class Rejected(
        val problems: List<InputProblem>,
    ) : GoalSaveOutcome
}

/**
 * FR-7, FR-8. [amountPaise] is the monthly amount, or the estimate for
 * irregular income. [minimumPaise] is only for irregular income (default
 * ₹500, may be ₹0: then nothing is planned from it until money arrives).
 */
data class IncomeSource(
    val id: Long = 0,
    val type: IncomeType,
    val name: String,
    val amountPaise: Long,
    val frequency: IncomeFrequency,
    val payDay: Int? = null,
    val minimumPaise: Long? = null,
    /** FR-9: the income that pays the fixed costs (salary suggested). */
    val paysFixedCosts: Boolean = false,
) {
    fun validate(): List<InputProblem> =
        buildList {
            if (name.isBlank()) add(InputProblem.NameMissing)
            addAll(amountProblems(amountPaise))
            when (frequency) {
                IncomeFrequency.Monthly -> {
                    if (payDay == null) add(InputProblem.PayDayMissing)
                    if (payDay != null && payDay !in DAYS) add(InputProblem.PayDayOutOfRange)
                    if (minimumPaise != null) add(InputProblem.MinimumOnMonthlyIncome)
                }
                IncomeFrequency.Irregular -> {
                    val minimum = minimumPaise ?: DEFAULT_MINIMUM_PAISE
                    if (minimum < 0) add(InputProblem.MinimumNegative)
                    if (minimum > amountPaise) add(InputProblem.MinimumAboveEstimate)
                    if (payDay != null && payDay !in DAYS) add(InputProblem.PayDayOutOfRange)
                }
            }
        }

    companion object {
        /** FR-8: ₹500. */
        const val DEFAULT_MINIMUM_PAISE = 50_000L
    }
}

/** FR-10 presets. */
enum class FixedCostPreset(
    val key: String,
) {
    Rent("rent"),
    Emi("emi"),
    Bills("bills"),
    Insurance("insurance"),
    PhoneInternet("phone_internet"),
    SchoolFees("school_fees"),
    FamilySupport("family_support"),
    ;

    companion object {
        fun fromKey(key: String?): FixedCostPreset? = entries.firstOrNull { it.key == key }
    }
}

/**
 * FR-10, FR-11. [preset] is null for a custom cost. [endsOnEpochDay] is the
 * optional end date (FR-13). Whether it is already past needs today's date,
 * so it is checked where cycles exist (M7), with the "where does the freed
 * money go" prompt.
 */
data class FixedCost(
    val id: Long = 0,
    val preset: FixedCostPreset?,
    val name: String,
    val amountPaise: Long,
    val dueDay: Int,
    val repeatMonths: Int = 1,
    val paidFromIncomeId: Long? = null,
    val endsOnEpochDay: Long? = null,
    val nextDueYearMonth: Int? = null,
) {
    fun validate(): List<InputProblem> =
        buildList {
            if (name.isBlank()) add(InputProblem.NameMissing)
            addAll(amountProblems(amountPaise))
            if (dueDay !in DAYS) add(InputProblem.DueDayOutOfRange)
            if (repeatMonths !in REPEAT_MONTHS) add(InputProblem.RepeatNotSupported)
            if (nextDueYearMonth != null && !isValidYearMonth(nextDueYearMonth)) {
                add(InputProblem.TargetMonthInvalid)
            }
        }

    companion object {
        /** The engine's set (engine/fixed.go): monthly, every 2, 3 or 6 months, yearly. */
        val REPEAT_MONTHS = setOf(1, 2, 3, 6, 12)
    }
}

/** FR-14 presets; the emergency fund is suggested first (FR-15, M3.4). */
enum class GoalPreset(
    val key: String,
) {
    EmergencyFund("emergency_fund"),
    Trip("trip"),
    Bike("bike"),
    Phone("phone"),
    Wedding("wedding"),
    Course("course"),
    ;

    companion object {
        fun fromKey(key: String?): GoalPreset? = entries.firstOrNull { it.key == key }
    }
}

/**
 * FR-14. [targetYearMonth] is optional, e.g. 202706 for Jun 2027 (ADR-0003 §6:
 * the money must be ready before that month starts). [priority] orders goals;
 * 1 is filled first.
 */
data class Goal(
    val id: Long = 0,
    val preset: GoalPreset?,
    val name: String,
    val targetPaise: Long,
    val savedPaise: Long = 0,
    val targetYearMonth: Int? = null,
    val priority: Int = 0,
    val status: GoalStatus = GoalStatus.Active,
) {
    fun validate(): List<InputProblem> =
        buildList {
            if (name.isBlank()) add(InputProblem.NameMissing)
            addAll(amountProblems(targetPaise))
            if (id == 0L && savedPaise < 0) add(InputProblem.SavedNegative)
            if (id == 0L && savedPaise > targetPaise) add(InputProblem.SavedAboveTarget)
            if (targetYearMonth != null && !isValidYearMonth(targetYearMonth)) add(InputProblem.TargetMonthInvalid)
        }
}

private val YEAR_RANGE = 2000..2100
private val MONTH_RANGE = 1..12
private const val MONTH_DIGITS = 100 // YYYYMM: the month is the last two digits

/** YYYYMM with a real month. */
private fun isValidYearMonth(value: Int) = value / MONTH_DIGITS in YEAR_RANGE && value % MONTH_DIGITS in MONTH_RANGE

private val DAYS = 1..31

/**
 * ₹1,000 crore (10^10 rupees × 100 paise): far above any personal plan and
 * well inside the engine's limit of 10^15 paise (engine/money.go).
 */
const val MAX_AMOUNT_PAISE = 1_000_000_000_000L

private fun amountProblems(paise: Long): List<InputProblem> =
    when {
        paise <= 0 -> listOf(InputProblem.AmountNotPositive)
        paise > MAX_AMOUNT_PAISE -> listOf(InputProblem.AmountTooLarge)
        else -> emptyList()
    }
