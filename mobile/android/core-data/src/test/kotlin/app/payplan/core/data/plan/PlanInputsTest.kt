package app.payplan.core.data.plan

import app.payplan.core.data.plan.InputProblem.AmountNotPositive
import app.payplan.core.data.plan.InputProblem.AmountTooLarge
import app.payplan.core.data.plan.InputProblem.DueDayOutOfRange
import app.payplan.core.data.plan.InputProblem.MinimumAboveEstimate
import app.payplan.core.data.plan.InputProblem.MinimumNegative
import app.payplan.core.data.plan.InputProblem.MinimumOnMonthlyIncome
import app.payplan.core.data.plan.InputProblem.NameMissing
import app.payplan.core.data.plan.InputProblem.PayDayMissing
import app.payplan.core.data.plan.InputProblem.PayDayOutOfRange
import app.payplan.core.data.plan.InputProblem.RepeatNotSupported
import app.payplan.core.data.plan.InputProblem.SavedAboveTarget
import app.payplan.core.data.plan.InputProblem.SavedNegative
import app.payplan.core.data.plan.InputProblem.TargetMonthInvalid
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

private fun rupees(r: Long) = r * 100

/** The Arjun fixture (CLAUDE.md) must be enterable as-is; edge values must be caught. */
class PlanInputsTest {
    private val salary =
        IncomeSource(
            type = IncomeType.Salary,
            name = "Salary",
            amountPaise = rupees(45_000),
            frequency = IncomeFrequency.Monthly,
            payDay = 7,
            paysFixedCosts = true,
        )
    private val freelance =
        IncomeSource(
            type = IncomeType.Freelance,
            name = "Freelance",
            amountPaise = rupees(8_000),
            frequency = IncomeFrequency.Irregular,
            minimumPaise = rupees(5_000),
        )

    @Test
    fun arjunsInputsAreValid() {
        assertEquals(emptyList<InputProblem>(), salary.validate())
        assertEquals(emptyList<InputProblem>(), freelance.validate())
        for ((preset, amount) in listOf(
            FixedCostPreset.Rent to 12_000L,
            FixedCostPreset.Emi to 4_000L,
            FixedCostPreset.Bills to 2_000L,
        )) {
            val cost = FixedCost(preset = preset, name = preset.key, amountPaise = rupees(amount), dueDay = 5)
            assertEquals(preset.key, emptyList<InputProblem>(), cost.validate())
        }
        val manali =
            Goal(preset = GoalPreset.Trip, name = "Manali", targetPaise = rupees(40_000), targetYearMonth = 202706)
        assertEquals(emptyList<InputProblem>(), manali.validate())
    }

    @Test
    fun aMonthlyIncomeNeedsAPayDayFrom1To31() {
        assertEquals(listOf(PayDayMissing), salary.copy(payDay = null).validate())
        assertEquals(listOf(PayDayOutOfRange), salary.copy(payDay = 0).validate())
        assertEquals(listOf(PayDayOutOfRange), salary.copy(payDay = 32).validate())
        // 31 is allowed: it means the last day in short months (app spec §3).
        assertEquals(emptyList<InputProblem>(), salary.copy(payDay = 31).validate())
    }

    @Test
    fun theMinimumBelongsToIrregularIncomeOnly() {
        assertEquals(listOf(MinimumOnMonthlyIncome), salary.copy(minimumPaise = rupees(500)).validate())
    }

    @Test
    fun anIrregularMinimumMayBeZeroButNotNegativeOrAboveTheEstimate() {
        // FR-8: with minimum ₹0 nothing is planned from it until money arrives.
        assertEquals(emptyList<InputProblem>(), freelance.copy(minimumPaise = 0).validate())
        assertEquals(listOf(MinimumNegative), freelance.copy(minimumPaise = -1).validate())
        assertEquals(listOf(MinimumAboveEstimate), freelance.copy(minimumPaise = rupees(8_001)).validate())
        // No minimum given: the ₹500 default applies, which a ₹400 estimate cannot cover.
        assertEquals(
            listOf(MinimumAboveEstimate),
            freelance.copy(amountPaise = rupees(400), minimumPaise = null).validate(),
        )
    }

    @Test
    fun amountsArePositiveAndBounded() {
        assertEquals(listOf(AmountNotPositive), salary.copy(amountPaise = 0).validate())
        assertEquals(listOf(AmountNotPositive), salary.copy(amountPaise = -100).validate())
        assertEquals(listOf(AmountTooLarge), salary.copy(amountPaise = MAX_AMOUNT_PAISE + 1).validate())
        assertEquals(emptyList<InputProblem>(), salary.copy(amountPaise = MAX_AMOUNT_PAISE).validate())
    }

    @Test
    fun namesCannotBeBlank() {
        assertEquals(listOf(NameMissing), salary.copy(name = "  ").validate())
    }

    @Test
    fun fixedCostsRepeatOnlyAsTheEngineAllows() {
        val gym = FixedCost(preset = null, name = "Gym", amountPaise = rupees(1_500), dueDay = 20)
        assertEquals(emptyList<InputProblem>(), gym.validate())
        for (months in FixedCost.REPEAT_MONTHS) {
            assertEquals(
                emptyList<InputProblem>(),
                gym.copy(repeatMonths = months).validate(),
            )
        }
        for (months in listOf(
            0,
            4,
            5,
            7,
            24,
        )) {
            assertEquals("$months", listOf(RepeatNotSupported), gym.copy(repeatMonths = months).validate())
        }
        assertEquals(listOf(DueDayOutOfRange), gym.copy(dueDay = 0).validate())
        assertEquals(emptyList<InputProblem>(), gym.copy(repeatMonths = 12, nextDueYearMonth = 202703).validate())
        assertEquals(listOf(TargetMonthInvalid), gym.copy(repeatMonths = 12, nextDueYearMonth = 202713).validate())
    }

    @Test
    fun savedMoneyIsBetweenZeroAndTheTarget() {
        val trip = Goal(preset = GoalPreset.Trip, name = "Trip", targetPaise = rupees(40_000))
        assertEquals(emptyList<InputProblem>(), trip.copy(savedPaise = rupees(40_000)).validate())
        assertEquals(listOf(SavedNegative), trip.copy(savedPaise = -1).validate())
        assertEquals(listOf(SavedAboveTarget), trip.copy(savedPaise = rupees(40_001)).validate())
    }

    @Test
    fun aTargetMonthMustBeARealMonth() {
        val trip = Goal(preset = GoalPreset.Trip, name = "Trip", targetPaise = rupees(40_000))
        for (ok in listOf(
            202706,
            202701,
            202712,
        )) {
            assertEquals("$ok", emptyList<InputProblem>(), trip.copy(targetYearMonth = ok).validate())
        }
        for (bad in listOf(202713, 202700, 7, 999912, 1_202_706)) {
            assertEquals("$bad", listOf(TargetMonthInvalid), trip.copy(targetYearMonth = bad).validate())
        }
    }

    @Test
    fun anUnknownFrequencyReadsAsIrregularSoNothingUncertainIsPlanned() {
        assertEquals(IncomeFrequency.Irregular, IncomeFrequency.fromKey("weekly"))
    }

    @Test
    fun keysRoundTripAndUnknownKeysAreSafe() {
        for (band in AgeBand.entries) assertEquals(band, AgeBand.fromKey(band.key))
        for (occupation in Occupation.entries) assertEquals(occupation, Occupation.fromKey(occupation.key))
        assertNull("there is no under-18 band (Q-I)", AgeBand.fromKey("under_18"))
        assertEquals(IncomeType.Other, IncomeType.fromKey("lottery"))
    }

    @Test
    fun occupationKeysMatchTheEngine() {
        // engine/recommend.go: the rule suggestion reads these keys.
        assertEquals(
            listOf("student", "first_job", "salaried", "freelancer", "family", "retired", "other"),
            Occupation.entries.map { it.key },
        )
    }
}
