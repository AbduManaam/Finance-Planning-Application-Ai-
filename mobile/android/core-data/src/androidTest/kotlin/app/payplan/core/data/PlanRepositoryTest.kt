package app.payplan.core.data

import android.content.Context
import android.database.SQLException
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.db.IncomeSourceEntity
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.PlanEntity
import app.payplan.core.data.plan.LocalPlanRepository
import app.payplan.core.data.plan.PlanChangeReason
import app.payplan.core.data.plan.PlanChangeResult
import app.payplan.core.data.plan.PlanMode
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyStore
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** The chosen rule and its history on the encrypted database (FR-19–FR-24, FR-77). */
@RunWith(AndroidJUnit4::class)
class PlanRepositoryTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val dbName = "test-plan.db"
    private val alias = "payplan_test_plan_version_kek"
    private val keyFile get() = File(context.noBackupFilesDir, "$dbName.key")
    private val zone: ZoneId = ZoneId.of("Asia/Kolkata")
    private lateinit var db: PayPlanDatabase

    /** 10 December 2026, 18:30 IST. */
    private var now: Instant = atIst(2026, 12, 10, hour = 18)

    private val r75 = """{"id":"r75","buckets":[{"name":"Spend","kind":"spend","bp":7500}]}"""

    private fun repo() = LocalPlanRepository({ db }, Clock.fixed(now, zone), zone)

    private fun atIst(
        year: Int,
        month: Int,
        day: Int,
        hour: Int = 0,
        minute: Int = 0,
    ): Instant =
        LocalDate
            .of(year, month, day)
            .atStartOfDay(zone)
            .plusHours(hour.toLong())
            .plusMinutes(minute.toLong())
            .toInstant()

    @Before
    fun setUp() {
        context.deleteDatabase(dbName)
        keyFile.delete()
        db = PayPlanDatabase.open(context, dbName, DatabaseKeyProvider(keyFile, KeystoreKeyWrapper(alias)))
    }

    @After
    fun tearDown() {
        db.close()
        context.deleteDatabase(dbName)
        keyFile.delete()
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(alias)
    }

    @Test
    fun thePlanForAllIncomeIsCreatedOnceAndFoundAgain() =
        runBlocking {
            val first = repo().planId()
            assertEquals(first, repo().planId())
            assertNull("nothing is in force before the user chooses", repo().currentVersion(first).first())
        }

    @Test
    fun theChosenRuleIsKeptExactlyAsTheEngineGaveIt() =
        runBlocking {
            val plan = repo().planId()
            val saved =
                repo().choose(
                    planId = plan,
                    rule = "r75",
                    splitJson = r75,
                    reason = PlanChangeReason.Onboarding,
                    effectiveFrom = LocalDate.of(2026, 12, 1),
                ) as PlanChangeResult.Saved

            val current = repo().currentVersion(plan).first()!!
            assertEquals(saved.version, current)
            assertEquals("r75", current.rule)
            assertEquals("stored byte for byte, so the engine can be asked again", r75, current.splitJson)
            assertEquals(LocalDate.of(2026, 12, 1), current.effectiveFrom)
            assertEquals(PlanChangeReason.Onboarding, current.reason)
            assertEquals(now, current.createdAt)
        }

    @Test
    fun aSecondChangeOnTheSameDayIsBlocked() =
        runBlocking {
            // FR-77 acceptance: one rule change a day, with a message saying why.
            val plan = repo().planId()
            repo().choose(plan, "r75", r75, PlanChangeReason.Onboarding, LocalDate.of(2026, 12, 1))

            // Changing your mind on the day you first chose is still allowed:
            // onboarding is a choice, not a change.
            val change = repo().choose(plan, "r50", r75, PlanChangeReason.MidMonth, LocalDate.of(2026, 12, 10))
            assertEquals(PlanChangeResult.Saved::class.java, change.javaClass)

            val blocked = repo().choose(plan, "r80", r75, PlanChangeReason.MidMonth, LocalDate.of(2026, 12, 10))
            assertEquals(
                PlanChangeResult.AlreadyChangedToday(
                    lastChangedOn = LocalDate.of(2026, 12, 10),
                    nextAllowedOn = LocalDate.of(2026, 12, 11),
                ),
                blocked,
            )
            assertEquals("the refused rule was not stored", "r50", repo().currentVersion(plan).first()!!.rule)
            assertEquals(2, repo().history(plan).size)
        }

    @Test
    fun cancellingAScheduledChangeIsNotADayChange() =
        runBlocking {
            // FR-49: a change scheduled for 1 January is cancelled the same day.
            val plan = repo().planId()
            repo().choose(plan, "r75", r75, PlanChangeReason.Onboarding, LocalDate.of(2026, 12, 1))
            repo().choose(plan, "r50", r75, PlanChangeReason.NextMonth, LocalDate.of(2027, 1, 1))
            val cancel = repo().choose(plan, "r75", r75, PlanChangeReason.Cancel, LocalDate.of(2027, 1, 1))
            assertEquals(PlanChangeResult.Saved::class.java, cancel.javaClass)
            assertEquals(3, repo().history(plan).size)
        }

    @Test
    fun theNextDayTheRuleCanChangeAgain() =
        runBlocking {
            val plan = repo().planId()
            repo().choose(plan, "r75", r75, PlanChangeReason.MidMonth, LocalDate.of(2026, 12, 10))
            now = now.plusSeconds(60L * 60 * 24)
            val next = repo().choose(plan, "r50", r75, PlanChangeReason.MidMonth, LocalDate.of(2026, 12, 11))
            assertEquals(PlanChangeResult.Saved::class.java, next.javaClass)
            assertEquals("r50", repo().currentVersion(plan).first()!!.rule)
        }

    @Test
    fun aDayEndsAtMidnightWhereTheUserIsNotInUtc() =
        runBlocking {
            // 00:30 IST on 11 December is still 19:00 UTC on the 10th: a new
            // day for the user, so the change must be allowed.
            val plan = repo().planId()
            repo().choose(plan, "r75", r75, PlanChangeReason.MidMonth, LocalDate.of(2026, 12, 10))
            now = atIst(2026, 12, 11, minute = 30)
            val next = repo().choose(plan, "r50", r75, PlanChangeReason.MidMonth, LocalDate.of(2026, 12, 11))
            assertEquals(PlanChangeResult.Saved::class.java, next.javaClass)
        }

    @Test
    fun historyKeepsEveryVersionNewestFirst() =
        runBlocking {
            val plan = repo().planId()
            repo().choose(plan, "r75", r75, PlanChangeReason.Onboarding, LocalDate.of(2026, 12, 1))
            now = now.plusSeconds(60L * 60 * 24)
            repo().choose(plan, "r50", r75, PlanChangeReason.MidMonth, LocalDate.of(2026, 12, 11))
            now = now.plusSeconds(60L * 60 * 24)
            repo().choose(plan, "r80", r75, PlanChangeReason.NextMonth, LocalDate.of(2027, 1, 1))

            val history = repo().history(plan)
            assertEquals(listOf("r80", "r50", "r75"), history.map { it.rule })
            assertEquals("nothing was rewritten", 3, history.map { it.id }.distinct().size)
        }

    @Test
    fun eachIncomeCanHaveItsOwnPlan() =
        runBlocking {
            // FR-9: one plan per income source, with its own rule history.
            val all = repo().planId(null)
            val income = db.incomeSourceDao()
            val salaryId =
                income.upsert(
                    IncomeSourceEntity(
                        type = "salary",
                        name = "Salary",
                        amountPaise = 4_500_000,
                        frequency = "monthly",
                        payDay = 1,
                        minimumPaise = null,
                        paysFixedCosts = true,
                    ),
                )
            val own = repo().planId(salaryId)
            assertEquals("a per-income plan is its own plan", true, all != own)
            assertEquals(own, repo().planId(salaryId))
            // Q-O: a plan tied to one income is per_source, so the row can never
            // say "combined" while naming an income. v1 never takes this branch.
            assertEquals(PlanMode.PerSource.key, db.planDao().forIncome(salaryId)!!.mode)
        }

    @Test
    fun thePlanForAllIncomeIsCombined() =
        runBlocking {
            // Q-O: v1 plans all income together, and the row says so. The
            // repository is given a database and a clock only, so the user's
            // `profile.planPerSource` preference cannot reach this value.
            repo().planId()
            assertEquals(PlanMode.Combined.key, db.planDao().forIncome(null)!!.mode)
        }

    @Test
    fun aSecondCombinedPlanIsRefusedByTheDatabase() =
        runBlocking {
            // SQLite counts NULLs as distinct, so v4's unique index allowed two
            // plans with no income source. uniq_one_combined_plan (v5) does not.
            repo().planId()
            assertThrows(SQLException::class.java) {
                runBlocking { db.planDao().insert(PlanEntity(incomeSourceId = null)) }
            }
            Unit
        }

    @Test
    fun aVersionWithoutARuleOrASplitIsAProgrammingError() =
        runBlocking {
            val plan = repo().planId()
            assertThrows(IllegalArgumentException::class.java) {
                runBlocking { repo().choose(plan, "", r75, PlanChangeReason.MidMonth, LocalDate.of(2026, 12, 10)) }
            }
            assertThrows(IllegalArgumentException::class.java) {
                runBlocking { repo().choose(plan, "r75", " ", PlanChangeReason.MidMonth, LocalDate.of(2026, 12, 10)) }
            }
            Unit
        }
}
