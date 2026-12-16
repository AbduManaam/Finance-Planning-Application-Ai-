package app.payplan.mobile.store

import app.payplan.core.data.ledger.BonusChoice
import app.payplan.core.data.ledger.BucketKind
import app.payplan.core.data.ledger.Cycle
import app.payplan.core.data.ledger.CycleRepository
import app.payplan.core.data.ledger.CycleStart
import app.payplan.core.data.ledger.MonthClose
import app.payplan.core.data.ledger.MonthReview
import app.payplan.core.data.ledger.PaymentMethod
import app.payplan.core.data.ledger.Spend
import app.payplan.core.data.ledger.SpendRepository
import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.Goal
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.Occupation
import app.payplan.core.data.plan.PlanChangeReason
import app.payplan.core.data.plan.PlanChangeResult
import app.payplan.core.data.plan.PlanInputsRepository
import app.payplan.core.data.plan.PlanRepository
import app.payplan.core.data.plan.PlanVersion
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.Profile
import app.payplan.core.data.profile.ProfileRepository
import app.payplan.core.data.receipts.NewReceipt
import app.payplan.core.data.receipts.Receipt
import app.payplan.core.data.receipts.ReceiptRepository
import app.payplan.core.data.scanpay.ScanAnswerRejected
import app.payplan.core.data.scanpay.ScanPayment
import app.payplan.core.data.scanpay.ScanPayments
import app.payplan.core.data.scanpay.ScanStart
import app.payplan.core.data.scanpay.ScanStatus
import app.payplan.core.data.security.DatabaseKeyUnavailable
import app.payplan.core.data.sms.CaptureOutcome
import app.payplan.core.data.sms.CapturedSms
import app.payplan.core.data.sms.CashWalletData
import app.payplan.core.data.sms.SmsAccount
import app.payplan.core.data.sms.SmsAnswerRejected
import app.payplan.core.data.sms.SmsDirection
import app.payplan.core.data.sms.SmsInbox
import app.payplan.core.data.sms.SmsKind
import app.payplan.core.data.sms.SmsRule
import app.payplan.core.data.sms.SmsSettings
import app.payplan.core.data.sms.SmsStatus
import app.payplan.core.data.sms.SmsTxn
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class PayPlanStoreTest {
    private val profiles = FakeProfiles()
    private val inputs = FakeInputs()
    private val plans = FakePlans()
    private val spends = FakeSpends()
    private val cycles = FakeCycles()
    private val sms = FakeSms()
    private val scans = FakeScans()
    private val receipts = FakeReceipts()
    private var wiped = false
    private val store =
        PayPlanStore(
            profiles,
            inputs,
            plans,
            spends,
            cycles,
            sms,
            scans,
            receipts,
            ZoneId.of("Asia/Kolkata"),
            wipeAccount = { wiped = true },
        )

    private suspend fun call(
        method: String,
        request: String = "{}",
    ) = JSONObject(store.call(method, request))

    @Test
    fun `profile is null before the language is chosen, then has defaults`() =
        runTest {
            assertTrue(call("profile.get").isNull("result"))
            call("profile.setLanguage", """{"language":"ml"}""")
            val p = call("profile.get").getJSONObject("result")
            assertEquals("ml", p.getString("language"))
            assertEquals(20_000L, p.getLong("dailyFloorPaise"))
            assertEquals("about_you", p.getString("onboardingStep"))
            assertTrue(p.isNull("ageBand"))
        }

    @Test
    fun `persona is pro until buddy is picked, unknown styles are refused`() =
        runTest {
            call("profile.setLanguage", """{"language":"en"}""")
            assertEquals("pro", call("profile.get").getJSONObject("result").getString("persona"))
            call("profile.setPersona", """{"persona":"buddy"}""")
            assertEquals("buddy", call("profile.get").getJSONObject("result").getString("persona"))
            assertEquals("bad_request", errorCode(call("profile.setPersona", """{"persona":"pirate"}""")))
        }

    @Test
    fun `font is the phone's own until another is picked, unknown fonts are refused`() =
        runTest {
            call("profile.setLanguage", """{"language":"en"}""")
            assertEquals("system", call("profile.get").getJSONObject("result").getString("font"))
            call("profile.setFont", """{"font":"inter"}""")
            assertEquals("inter", call("profile.get").getJSONObject("result").getString("font"))
            assertEquals("bad_request", errorCode(call("profile.setFont", """{"font":"comic"}""")))
        }

    @Test
    fun `daily floor defaults to 200 rupees and rejects negative values`() =
        runTest {
            call("profile.setLanguage", """{"language":"en"}""")
            assertEquals(20_000L, call("profile.get").getJSONObject("result").getLong("dailyFloorPaise"))
            call("profile.setDailyFloor", """{"paise":35000}""")
            assertEquals(35_000L, call("profile.get").getJSONObject("result").getLong("dailyFloorPaise"))
            assertEquals("bad_request", errorCode(call("profile.setDailyFloor", """{"paise":-1}""")))
        }

    @Test
    fun `about you accepts skipped answers and rejects unknown keys`() =
        runTest {
            call("profile.setLanguage", """{"language":"en"}""")
            call("profile.setAboutYou", """{"ageBand":"25_34","occupation":null}""")
            assertEquals(AgeBand.From25To34, profiles.value!!.ageBand)
            assertEquals(null, profiles.value!!.occupation)
            assertEquals("bad_request", errorCode(call("profile.setAboutYou", """{"ageBand":"17","occupation":"student"}""")))
        }

    @Test
    fun `a valid income is saved with exact paise`() =
        runTest {
            val r =
                call(
                    "inputs.saveIncome",
                    """{"income":{"type":"salary","name":"Salary","amountPaise":4500000,"frequency":"monthly","payDay":1,"paysFixedCosts":true}}""",
                )
            assertEquals(1L, r.getJSONObject("result").getLong("id"))
            assertEquals(4_500_000L, inputs.incomes.value.single().amountPaise)
            val listed = call("inputs.incomes").getJSONArray("result").getJSONObject(0)
            assertEquals(4_500_000L, listed.getLong("amountPaise"))
            assertTrue(listed.isNull("minimumPaise"))
        }

    @Test
    fun `an invalid income returns its problems and is not saved`() =
        runTest {
            val r =
                call(
                    "inputs.saveIncome",
                    """{"income":{"type":"salary","name":" ","amountPaise":0,"frequency":"monthly"}}""",
                )
            val problems = r.getJSONObject("result").getJSONArray("problems").let { a -> (0 until a.length()).map(a::getString) }
            assertEquals(listOf("NameMissing", "AmountNotPositive", "PayDayMissing"), problems)
            assertTrue(inputs.incomes.value.isEmpty())
        }

    @Test
    fun `fractional paise are a bad request, never rounded`() =
        runTest {
            val r =
                call(
                    "inputs.saveFixedCost",
                    """{"cost":{"preset":"rent","name":"Rent","amountPaise":1200000.5,"dueDay":5}}""",
                )
            assertEquals("bad_request", errorCode(r))
            assertTrue(inputs.costs.value.isEmpty())
        }

    @Test
    fun `fixed costs round-trip nextDueYearMonth for non-monthly reminders`() =
        runTest {
            val saved =
                call(
                    "inputs.saveFixedCost",
                    """{"cost":{"preset":"insurance","name":"Insurance","amountPaise":1200000,"dueDay":15,"repeatMonths":12,"nextDueYearMonth":202706}}""",
                )
            assertTrue(saved.getJSONObject("result").has("id"))
            val costs = call("inputs.fixedCosts").getJSONArray("result")
            assertEquals(202706, costs.getJSONObject(0).getInt("nextDueYearMonth"))
        }

    @Test
    fun `goals keep their order`() =
        runTest {
            call("inputs.saveGoal", """{"goal":{"preset":"trip","name":"Manali","targetPaise":4000000,"targetYearMonth":202706}}""")
            call("inputs.saveGoalFirst", """{"goal":{"preset":"emergency_fund","name":"Emergency","targetPaise":5400000}}""")
            val names = call("inputs.goals").getJSONArray("result").let { a -> (0 until a.length()).map { a.getJSONObject(it).getString("name") } }
            assertEquals(listOf("Emergency", "Manali"), names)
        }

    @Test
    fun `choosing a rule returns the saved version, then refuses a second change today`() =
        runTest {
            val planId = call("plan.id").getJSONObject("result").getLong("planId")
            val split = """{"buckets":[]}"""
            val first =
                call(
                    "plan.choose",
                    JSONObject()
                        .put("planId", planId)
                        .put("rule", "r75")
                        .put("splitJson", split)
                        .put("reason", "next_month")
                        .put("effectiveFrom", "2027-01-01")
                        .toString(),
                ).getJSONObject("result")
            val saved = first.getJSONObject("saved")
            assertEquals(split, saved.getString("splitJson"))
            assertEquals("2027-01-01", saved.getString("effectiveFrom"))
            val second =
                call(
                    "plan.choose",
                    """{"planId":$planId,"rule":"r50","splitJson":"{}","reason":"mid_month","effectiveFrom":"2027-01-01"}""",
                ).getJSONObject("result")
            assertEquals("2026-12-10", second.getJSONObject("alreadyChangedToday").getString("nextAllowedOn"))
        }

    @Test
    fun `a bad date is a bad request`() =
        runTest {
            val r = call("plan.choose", """{"planId":1,"rule":"r75","splitJson":"{}","reason":"next_month","effectiveFrom":"Jan"}""")
            assertEquals("bad_request", errorCode(r))
        }

    @Test
    fun `unknown method and malformed request are reported`() =
        runTest {
            assertEquals("unknown_method", errorCode(call("nope")))
            assertEquals("bad_request", errorCode(call("profile.get", "[1]")))
        }

    @Test
    fun `a lost key is reported as key_unavailable, never as an empty profile`() =
        runTest {
            profiles.failWith = DatabaseKeyUnavailable("gone")
            assertEquals("key_unavailable", errorCode(call("profile.get")))
        }

    @Test
    fun `storage failures hide their message`() =
        runTest {
            profiles.failWith = IOException("/data/user/0/in.payplan.app/databases/payplan.db: disk full")
            val e = call("profile.get").getJSONObject("error")
            assertEquals("storage", e.getString("code"))
            assertEquals("storage failure", e.getString("message"))
        }

    @Test
    fun `programming errors are not swallowed`() {
        profiles.failWith = IllegalStateException("bug")
        assertThrows(IllegalStateException::class.java) { kotlinx.coroutines.runBlocking { store.call("profile.get", "{}") } }
    }

    @Test
    fun `a spend is saved exactly and listed by date`() =
        runTest {
            val spend =
                """{"spend":{"amountPaise":20050,"bucketName":"Spend","bucketKind":"spend",""" +
                    """"category":"Food","note":null,"spentOn":"2026-12-10","source":"manual","paymentMethod":"cash"}}"""
            assertEquals(1L, call("ledger.addSpend", spend).getJSONObject("result").getLong("id"))
            val list = call("ledger.spends", """{"from":"2026-12-01","to":"2026-12-31"}""").getJSONArray("result")
            assertEquals(1, list.length())
            assertEquals(20050L, list.getJSONObject(0).getLong("amountPaise"))
            assertTrue(list.getJSONObject(0).isNull("note"))
            assertEquals("cash", list.getJSONObject(0).getString("paymentMethod"))
            assertEquals(PaymentMethod.Cash, spends.rows[0].paymentMethod)
            assertEquals(0, call("ledger.spends", """{"from":"2027-01-01","to":"2027-01-31"}""").getJSONArray("result").length())
            call("ledger.deleteSpend", """{"id":1}""")
            assertTrue(spends.rows.isEmpty())
        }

    @Test
    fun `a scan payment is recorded exactly, answered once, and listed`() =
        runTest {
            val start =
                """{"payeeName":"Fresh Mart","amountPaise":54000,"bucketName":"Spend","bucketKind":"spend","category":null}"""
            assertEquals(1L, call("scan.start", start).getJSONObject("result").getLong("id"))
            assertEquals(54_000L, scans.started.single().amountPaise)

            val paid = call("scan.confirm", """{"id":1,"paid":true}""").getJSONObject("result")
            assertEquals("pending", paid.getString("status"))
            // 13:00 UTC is 18:30 in India: the local day.
            assertEquals("2026-12-10", paid.getString("handedOffOn"))
            assertEquals("rejected", call("scan.confirm", """{"id":1,"paid":false}""").getJSONObject("error").getString("code"))

            val list = call("scan.recent").getJSONArray("result")
            assertEquals("Fresh Mart", list.getJSONObject(0).getString("payeeName"))
        }

    @Test
    fun `a bad scan payment returns problems and records nothing`() =
        runTest {
            val zero = """{"payeeName":null,"amountPaise":0,"bucketName":"","bucketKind":"spend"}"""
            val problems = call("scan.start", zero).getJSONObject("result").getJSONArray("problems")
            assertEquals(listOf("AmountNotPositive", "BucketMissing"), (0 until problems.length()).map { problems.getString(it) })
            val fraction = """{"amountPaise":540.5,"bucketName":"Spend","bucketKind":"spend"}"""
            assertEquals("bad_request", call("scan.start", fraction).getJSONObject("error").getString("code"))
            assertTrue(scans.started.isEmpty())
        }

    @Test
    fun `a bad spend returns problems or bad_request and saves nothing`() =
        runTest {
            val zero =
                """{"spend":{"amountPaise":0,"bucketName":" ","bucketKind":"spend",""" +
                    """"category":null,"note":null,"spentOn":"2026-12-10","source":"manual"}}"""
            val problems = call("ledger.addSpend", zero).getJSONObject("result").getJSONArray("problems")
            assertEquals(listOf("AmountNotPositive", "BucketMissing"), (0 until problems.length()).map(problems::getString))
            val fraction = zero.replace("\"amountPaise\":0", "\"amountPaise\":1.5")
            assertEquals("bad_request", errorCode(call("ledger.addSpend", fraction)))
            val kind = zero.replace("\"spend\",\"category", "\"fun\",\"category")
            assertEquals("bad_request", errorCode(call("ledger.addSpend", kind)))
            val day = zero.replace("2026-12-10", "10/12/2026")
            assertEquals("bad_request", errorCode(call("ledger.addSpend", day)))
            val method = zero.replace(""""source":"manual"}""", """"source":"manual","paymentMethod":"card"}""")
            assertEquals("bad_request", errorCode(call("ledger.addSpend", method)))
            assertTrue(spends.rows.isEmpty())
        }

    @Test
    fun `a month is started once per pay date and read back`() =
        runTest {
            assertTrue(call("cycle.current").isNull("result"))
            val dec = """{"scheduled":"2026-12-01","start":"2026-12-01","end":"2026-12-31","partial":false}"""
            val started = call("cycle.start", dec).getJSONObject("result").getJSONObject("started")
            assertEquals("2026-12-31", started.getString("end"))
            assertTrue(call("cycle.start", dec).getJSONObject("result").has("alreadyStarted"))
            assertEquals("2026-12-01", call("cycle.current").getJSONObject("result").getString("start"))
            assertEquals("bad_request", errorCode(call("cycle.start", dec.replace("2026-12-31", "2026-11-30"))))
            assertEquals("bad_request", errorCode(call("cycle.start", """{"scheduled":"1 Dec","start":"2026-12-01","end":"2026-12-31","partial":false}""")))
        }

    @Test
    fun `a month records actual salary, bonus choice and shortfall cover without touching income sources`() =
        runTest {
            val dec =
                """{"scheduled":"2026-12-01","start":"2026-12-01","end":"2026-12-31","partial":false,""" +
                    """"actualIncomePaise":3800000,"coverShortfallFromSavings":false}"""
            val started = call("cycle.start", dec).getJSONObject("result").getJSONObject("started")
            assertEquals(3_800_000L, started.getLong("actualIncomePaise"))
            assertTrue(started.isNull("bonusChoice"))

            val updated =
                call(
                    "cycle.updateIncome",
                    """{"id":1,"actualIncomePaise":5000000,"bonusChoice":"goals","coverShortfallFromSavings":false}""",
                ).getJSONObject("result")
            assertEquals(5_000_000L, updated.getLong("actualIncomePaise"))
            assertEquals("goals", updated.getString("bonusChoice"))
            assertEquals("bad_request", errorCode(call("cycle.updateIncome", """{"id":1,"actualIncomePaise":5000000,"bonusChoice":"other"}""")))
            assertEquals("bad_request", errorCode(call("cycle.updateIncome", """{"id":1,"actualIncomePaise":-1}""")))
        }

    @Test
    fun `a month is closed once, and a goal rollover needs its new saved amount`() =
        runTest {
            val review =
                """{"review":{"cycleId":1,"unspentPaise":31000,"rolloverTo":"save",""" +
                    """"toSavePaise":31000,"toNextSpendPaise":0,"goalId":2},"goalSavedAfter":31000}"""
            assertTrue(call("review.get", """{"cycleId":1}""").isNull("result"))
            val closed = call("review.close", review).getJSONObject("result").getJSONObject("closed")
            assertEquals(31000L, closed.getLong("toSavePaise"))
            assertEquals(31000L, cycles.goalSaved)
            assertTrue(call("review.close", review).getJSONObject("result").has("alreadyClosed"))
            assertEquals("save", call("review.get", """{"cycleId":1}""").getJSONObject("result").getString("rolloverTo"))
            val noAmount = review.replace(""","goalSavedAfter":31000""", "").replace(""""cycleId":1""", """"cycleId":2""")
            assertEquals("bad_request", errorCode(call("review.close", noAmount)))
            val elsewhere = review.replace("\"save\"", "\"elsewhere\"").replace(""""cycleId":1""", """"cycleId":3""")
            assertEquals("bad_request", errorCode(call("review.close", elsewhere)))
            assertTrue(call("cycle.previous").isNull("result"))
        }

    @Test
    fun `sms items carry only the allowed fields and their day in local time`() =
        runTest {
            // 2026-12-09T20:00Z is 10 Dec in India.
            sms.items += txn(1, sentAt = Instant.parse("2026-12-09T20:00:00Z").toEpochMilli())
            val item = call("sms.waiting").getJSONArray("result").getJSONObject(0)
            assertEquals("2026-12-10", item.getString("sentOn"))
            assertEquals(45_000L, item.getLong("amountPaise"))
            assertEquals("debit", item.getString("direction"))
            assertEquals(
                setOf(
                    "id", "direction", "kind", "amountPaise", "counterparty", "accountLast4", "sentOn", "sentAtEpochMs",
                    "status", "spend", "incomeSourceId", "instrument",
                ),
                item.keys().asSequence().toSet(),
            )
        }

    @Test
    fun `tracking an sms needs a known bucket kind and reports a changed item`() =
        runTest {
            sms.items += txn(1)
            val ok = call("sms.track", """{"id":1,"bucketName":"Spend","bucketKind":"spend","category":null}""")
            assertEquals(7L, ok.getJSONObject("result").getLong("spendId"))
            assertEquals("bad_request", errorCode(call("sms.track", """{"id":1,"bucketName":"Spend","bucketKind":"fun"}""")))
            assertEquals("bad_request", errorCode(call("sms.track", """{"id":1,"bucketName":" ","bucketKind":"spend"}""")))
            assertEquals("rejected", errorCode(call("sms.track", """{"id":1,"bucketName":"Spend","bucketKind":"spend"}""")))
        }

    @Test
    fun `deleting a spend tells the sms inbox first`() =
        runTest {
            call("ledger.deleteSpend", """{"id":7}""")
            assertEquals(listOf(7L), sms.deletedSpends)
        }

    @Test
    fun `sms settings report counts and the ask-after day`() =
        runTest {
            call("sms.setEnabled", """{"enabled":true}""")
            call("sms.askAfter", """{"day":"2026-12-17"}""")
            sms.items += txn(1)
            val r = call("sms.settings").getJSONObject("result")
            assertTrue(r.getBoolean("enabled"))
            assertEquals("2026-12-17", r.getString("askAfter"))
            assertEquals(1, r.getInt("pending"))
            assertEquals("bad_request", errorCode(call("sms.askAfter", """{"day":"17/12/2026"}""")))
        }

    @Test
    fun `unsorted list, cash wallet and manual spend merge round-trip through store`() =
        runTest {
            sms.unsortedItems += SmsTxn(10, null, null, null, null, null, 0, SmsStatus.Unsorted, null, null, null)
            assertEquals(1, call("sms.unsorted").getJSONArray("result").length())
            call("sms.dismissUnsorted", """{"id":10}""")
            assertEquals(0, call("sms.unsorted").getJSONArray("result").length())

            sms.items += txn(11)
            call("sms.moveToWallet", """{"id":11}""")
            assertEquals("wallet", sms.items.single { it.id == 11L }.status.key)
            val wallet = call("sms.cashWallet").getJSONObject("result")
            assertEquals(1, wallet.getJSONArray("deposits").length())

            val spend =
                """{"spend":{"amountPaise":20000,"bucketName":"Spend","bucketKind":"spend","category":null,"note":"tea","spentOn":"2026-12-10","source":"manual"}}"""
            call("ledger.addSpend", spend)
            assertEquals(1, sms.mergedCalls.size)
        }

    @Test
    fun `account deleteAll invokes wipeAccount callback`() =
        runTest {
            assertTrue(call("account.deleteAll").getBoolean("result"))
            assertTrue(wiped)
        }

    @Test
    fun `receipts save, search, filter by spend and delete through store`() =
        runTest {
            val saved =
                call(
                    "receipts.save",
                    """{"receipt":{"spendId":5,"title":"TV invoice","merchant":"LG","amountPaise":3500000,"category":"shopping","warrantyUntil":"2028-12-10","note":"2yr","filePath":"/data/r/tv.jpg","fileSizeBytes":84200}}""",
                ).getJSONObject("result")
            assertEquals(1L, saved.getLong("id"))
            assertEquals(1, call("receipts.list").getJSONArray("result").length())
            assertEquals(1, call("receipts.search", """{"query":"lg"}""").getJSONArray("result").length())
            assertEquals(1, call("receipts.forSpend", """{"spendId":5}""").getJSONArray("result").length())

            val bad =
                call(
                    "receipts.save",
                    """{"receipt":{"title":"","filePath":"","fileSizeBytes":0}}""",
                ).getJSONObject("result")
            assertTrue(bad.getJSONArray("problems").length() >= 2)

            val deleted = call("receipts.delete", """{"id":1}""").getJSONObject("result")
            assertTrue(deleted.getBoolean("deleted"))
            assertEquals("/data/r/tv.jpg", deleted.getString("filePath"))
            assertEquals(0, call("receipts.list").getJSONArray("result").length())
        }

    private fun txn(
        id: Long,
        sentAt: Long = 0,
    ) = SmsTxn(id, SmsDirection.Debit, SmsKind.Normal, 45_000, "ZUDIO", "1234", sentAt, SmsStatus.Pending, null, null, null)

    private fun errorCode(envelope: JSONObject) = envelope.getJSONObject("error").getString("code")
}

private class FakeSms : SmsInbox {
    val items = mutableListOf<SmsTxn>()
    val unsortedItems = mutableListOf<SmsTxn>()
    val deletedSpends = mutableListOf<Long>()
    val mergedCalls = mutableListOf<Long>()
    private var settings = SmsSettings(enabled = false, askAfter = null, readUpToEpochMs = 0)

    override suspend fun settings() = settings

    override suspend fun setEnabled(enabled: Boolean) {
        settings = settings.copy(enabled = enabled, askAfter = null)
    }

    override suspend fun askAfter(day: LocalDate) {
        settings = settings.copy(askAfter = day)
    }

    override suspend fun markReadUpTo(epochMs: Long) {
        settings = settings.copy(readUpToEpochMs = epochMs)
    }

    override suspend fun ownAccounts(): Set<String> = emptySet()

    override suspend fun capture(sms: CapturedSms): CaptureOutcome = CaptureOutcome.Disabled

    override suspend fun waiting() = items.filter { it.status == SmsStatus.Pending }

    override suspend fun answered() = items.filter { it.status != SmsStatus.Pending }

    override suspend fun pendingCount() = waiting().size

    override suspend fun unsortedCount() = unsortedItems.size

    override suspend fun unsorted(): List<SmsTxn> = unsortedItems.toList()

    override suspend fun dismissUnsorted(id: Long) {
        unsortedItems.removeAll { it.id == id }
    }

    override suspend fun moveToWallet(id: Long) {
        val i = items.indexOfFirst { it.id == id }
        if (i >= 0) items[i] = items[i].copy(status = SmsStatus.Wallet)
    }

    override suspend fun cashWallet(): CashWalletData {
        val w = items.filter { it.status == SmsStatus.Wallet }
        return CashWalletData(deposits = w.mapNotNull { it.amountPaise }, cashSpends = emptyList(), withdrawals = w)
    }

    override suspend fun mergeManualSpend(
        spendId: Long,
        spend: Spend,
        createdAtEpochMs: Long,
    ): Long? {
        mergedCalls += spendId
        return null
    }

    override suspend fun track(
        id: Long,
        bucketName: String,
        bucketKind: BucketKind,
        category: String?,
    ): Long {
        val i = items.indexOfFirst { it.id == id && it.status == SmsStatus.Pending }
        if (i < 0) throw SmsAnswerRejected("already answered")
        items[i] = items[i].copy(status = SmsStatus.Tracked, spendId = 7)
        return 7
    }

    override suspend fun dontTrack(
        id: Long,
        always: Boolean,
    ) = Unit

    override suspend fun markIncome(
        id: Long,
        incomeSourceId: Long,
    ) = Unit

    override suspend fun notInPlan(
        id: Long,
        always: Boolean,
    ) = Unit

    override suspend fun later(id: Long) = Unit

    override suspend fun applyMatch(id: Long) = Unit

    override suspend fun undo(id: Long) = Unit

    override suspend fun spendDeleted(spendId: Long) {
        deletedSpends += spendId
    }

    override suspend fun accounts(): List<SmsAccount> = emptyList()

    override suspend fun setAccountTracked(
        last4: String,
        tracked: Boolean,
    ) = Unit

    override suspend fun rules(): List<SmsRule> = emptyList()

    override suspend fun deleteRule(id: Long) = Unit
}

private class FakeProfiles : ProfileRepository {
    val state = MutableStateFlow<Profile?>(null)
    val value get() = state.value
    var failWith: Exception? = null

    override fun observe(): Flow<Profile?> {
        failWith?.let { throw it }
        return state
    }

    override suspend fun setLanguage(language: AppLanguage) {
        state.value = state.value?.copy(language = language)
            ?: Profile(language, Profile.DEFAULT_PERSONA, Profile.DEFAULT_DAILY_FLOOR_PAISE, appLockEnabled = false)
    }

    override suspend fun setAppLock(enabled: Boolean) = update { it.copy(appLockEnabled = enabled) }

    override suspend fun setPersona(persona: String) = update { it.copy(persona = persona) }

    override suspend fun setFont(font: String) = update { it.copy(font = font) }

    override suspend fun setDailyFloor(paise: Long) = update { it.copy(dailyFloorPaise = paise) }

    override suspend fun setAboutYou(
        ageBand: AgeBand?,
        occupation: Occupation?,
    ) = update { it.copy(ageBand = ageBand, occupation = occupation) }

    override suspend fun setOnboardingStep(step: OnboardingStep) = update { it.copy(onboardingStep = step) }

    override suspend fun setNoFixedCosts(none: Boolean) = update { it.copy(noFixedCosts = none) }

    override suspend fun setPlanPerSource(perSource: Boolean) = update { it.copy(planPerSource = perSource) }

    private fun update(change: (Profile) -> Profile) {
        state.value = change(checkNotNull(state.value))
    }
}

private class FakeInputs : PlanInputsRepository {
    val incomes = MutableStateFlow<List<IncomeSource>>(emptyList())
    val costs = MutableStateFlow<List<FixedCost>>(emptyList())
    val goalList = MutableStateFlow<List<Goal>>(emptyList())
    private var nextId = 1L

    override fun incomes(): Flow<List<IncomeSource>> = incomes

    override fun fixedCosts(): Flow<List<FixedCost>> = costs

    override fun goals(): Flow<List<Goal>> = goalList

    override suspend fun saveIncome(income: IncomeSource): Long = (nextId++).also { incomes.value += income.copy(id = it) }

    override suspend fun deleteIncome(id: Long) {
        incomes.value = incomes.value.filterNot { it.id == id }
    }

    override suspend fun setFixedCostPayer(id: Long) {
        incomes.value = incomes.value.map { it.copy(paysFixedCosts = it.id == id) }
    }

    override suspend fun saveFixedCost(cost: FixedCost): Long = (nextId++).also { costs.value += cost.copy(id = it) }

    override suspend fun deleteFixedCost(id: Long) {
        costs.value = costs.value.filterNot { it.id == id }
    }

    override suspend fun saveGoal(goal: Goal): Long = (nextId++).also { goalList.value += goal.copy(id = it) }

    override suspend fun deleteGoal(id: Long) {
        goalList.value = goalList.value.filterNot { it.id == id }
    }

    override suspend fun saveGoalFirst(goal: Goal): Long = (nextId++).also { goalList.value = listOf(goal.copy(id = it)) + goalList.value }

    override suspend fun setGoalOrder(ids: List<Long>) {
        goalList.value = goalList.value.sortedBy { ids.indexOf(it.id).let { i -> if (i < 0) Int.MAX_VALUE else i } }
    }
}

/** Today is 2026-12-09 for these tests. */
private class FakePlans : PlanRepository {
    private val versions = mutableListOf<PlanVersion>()
    private val today = LocalDate.of(2026, 12, 9)

    override suspend fun planId(incomeSourceId: Long?): Long = 1

    override fun currentVersion(planId: Long): Flow<PlanVersion?> = MutableStateFlow(versions.lastOrNull())

    override suspend fun history(planId: Long): List<PlanVersion> = versions.reversed()

    override suspend fun choose(
        planId: Long,
        rule: String,
        splitJson: String,
        reason: PlanChangeReason,
        effectiveFrom: LocalDate,
    ): PlanChangeResult {
        if (reason.countsAsChange && versions.any { it.reason.countsAsChange }) {
            return PlanChangeResult.AlreadyChangedToday(today, today.plusDays(1))
        }
        val v = PlanVersion(versions.size + 1L, planId, rule, splitJson, effectiveFrom, reason, Instant.EPOCH)
        versions += v
        return PlanChangeResult.Saved(v)
    }
}

private class FakeSpends : SpendRepository {
    val rows = mutableListOf<Spend>()

    override suspend fun add(spend: Spend): Long {
        val id = rows.size + 1L
        rows += spend.copy(id = id)
        return id
    }

    override suspend fun between(
        from: LocalDate,
        to: LocalDate,
    ): List<Spend> = rows.filter { it.spentOn in from..to }.sortedByDescending { it.spentOn }

    override suspend fun delete(id: Long) {
        rows.removeAll { it.id == id }
    }
}

private class FakeCycles : CycleRepository {
    var running: Cycle? = null

    override suspend fun current(): Cycle? = running

    override suspend fun start(cycle: Cycle): CycleStart {
        val now = running
        if (now != null && !now.scheduled.isBefore(cycle.scheduled)) return CycleStart.AlreadyStarted(now)
        return CycleStart.Started(cycle.copy(id = 1).also { running = it })
    }

    override suspend fun updateIncome(
        id: Long,
        actualIncomePaise: Long?,
        bonusChoice: BonusChoice?,
        coverShortfallFromSavings: Boolean,
    ): Cycle? {
        val now = running ?: return null
        if (now.id != id) return null
        return now.copy(
            actualIncomePaise = actualIncomePaise,
            bonusChoice = bonusChoice,
            coverShortfallFromSavings = coverShortfallFromSavings,
        ).also { running = it }
    }

    val reviews = mutableMapOf<Long, MonthReview>()
    var goalSaved: Long? = null

    override suspend fun previous(before: LocalDate?): Cycle? = null

    override suspend fun review(cycleId: Long): MonthReview? = reviews[cycleId]

    override suspend fun close(
        review: MonthReview,
        goalSavedAfter: Long?,
    ): MonthClose {
        reviews[review.cycleId]?.let { return MonthClose.AlreadyClosed(it) }
        goalSaved = goalSavedAfter
        return MonthClose.Closed(review.also { reviews[review.cycleId] = it })
    }
}

private class FakeScans : ScanPayments {
    val started = mutableListOf<ScanStart>()
    private val rows = mutableListOf<ScanPayment>()

    override suspend fun start(start: ScanStart): Long {
        started += start
        val id = rows.size + 1L
        rows +=
            ScanPayment(
                id = id,
                payeeName = start.payeeName,
                amountPaise = start.amountPaise,
                bucketName = start.bucketName,
                bucketKind = start.bucketKind,
                category = start.category,
                status = ScanStatus.Opened,
                spendId = null,
                handedOffAtEpochMs = Instant.parse("2026-12-10T13:00:00Z").toEpochMilli(),
            )
        return id
    }

    override suspend fun confirm(
        id: Long,
        paid: Boolean,
    ): ScanPayment {
        val i = rows.indexOfFirst { it.id == id }
        if (i < 0 || rows[i].status != ScanStatus.Opened) throw ScanAnswerRejected("already answered")
        rows[i] = rows[i].copy(status = if (paid) ScanStatus.Pending else ScanStatus.Cancelled, spendId = if (paid) 9 else null)
        return rows[i]
    }

    override suspend fun recent(): List<ScanPayment> = rows.reversed()
}

private class FakeReceipts : ReceiptRepository {
    private val rows = mutableListOf<Receipt>()

    override suspend fun list(limit: Int): List<Receipt> = rows.reversed().take(limit)

    override suspend fun search(
        query: String,
        limit: Int,
    ): List<Receipt> {
        val q = query.trim().lowercase()
        if (q.isEmpty()) return list(limit)
        return rows
            .reversed()
            .filter { r ->
                r.title.lowercase().contains(q) ||
                    (r.merchant?.lowercase()?.contains(q) == true) ||
                    (r.category?.lowercase()?.contains(q) == true) ||
                    (r.note?.lowercase()?.contains(q) == true)
            }.take(limit)
    }

    override suspend fun forSpend(spendId: Long): List<Receipt> = rows.filter { it.spendId == spendId }.reversed()

    override suspend fun save(item: NewReceipt): Long {
        val id = rows.size + 1L
        rows +=
            Receipt(
                id = id,
                spendId = item.spendId,
                title = item.title,
                merchant = item.merchant,
                amountPaise = item.amountPaise,
                category = item.category,
                warrantyUntil = item.warrantyUntil,
                note = item.note,
                filePath = item.filePath,
                fileSizeBytes = item.fileSizeBytes,
                capturedOn = item.capturedOn ?: LocalDate.of(2026, 12, 10),
                createdAtEpochMs = Instant.parse("2026-12-10T13:00:00Z").toEpochMilli(),
            )
        return id
    }

    override suspend fun delete(id: Long): Receipt? {
        val idx = rows.indexOfFirst { it.id == id }
        if (idx < 0) return null
        return rows.removeAt(idx)
    }
}
