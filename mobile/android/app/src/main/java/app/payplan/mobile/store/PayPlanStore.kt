package app.payplan.mobile.store

import app.payplan.core.data.db.isStorageFailure
import app.payplan.core.data.ledger.BonusChoice
import app.payplan.core.data.ledger.BucketKind
import app.payplan.core.data.ledger.Cycle
import app.payplan.core.data.ledger.CycleRepository
import app.payplan.core.data.ledger.CycleStart
import app.payplan.core.data.ledger.MonthClose
import app.payplan.core.data.ledger.SpendRepository
import app.payplan.core.data.plan.GoalCashImpact
import app.payplan.core.data.plan.GoalDeleteOutcome
import app.payplan.core.data.plan.GoalSaveOutcome
import app.payplan.core.data.plan.GoalSavingsLedger
import app.payplan.core.data.plan.PlanChangeReason
import app.payplan.core.data.plan.PlanChangeResult
import app.payplan.core.data.plan.PlanInputsRepository
import app.payplan.core.data.plan.PlanRepository
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.Profile
import app.payplan.core.data.profile.ProfileRepository
import app.payplan.core.data.receipts.ReceiptRepository
import app.payplan.core.data.scanpay.ScanAnswerRejected
import app.payplan.core.data.scanpay.ScanPayments
import app.payplan.core.data.scanpay.ScanStart
import app.payplan.core.data.security.DatabaseKeyUnavailable
import app.payplan.core.data.sms.SmsAnswerRejected
import app.payplan.core.data.sms.SmsInbox
import kotlinx.coroutines.flow.first
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeParseException

/**
 * The encrypted database's single entry point for JavaScript (ADR-0007),
 * shaped like the engine bridge (ADR-0004): one method name, a JSON request,
 * and always a JSON envelope back:
 *
 *     {"result": …}                         on success
 *     {"error": {"code": "…", "message": "…"}}  on failure
 *
 * Error codes: `rejected` (an SMS or Scan & Pay answer for an item that changed meanwhile),
 * `key_unavailable` (the database key is lost: offer restore,
 * never start empty; ADR-0005), `storage` (disk or SQLCipher failure, may be
 * retried), `bad_request` and `unknown_method` (JavaScript bugs). Anything else
 * is a programming error here and is thrown, so it crashes loudly.
 *
 * Nothing here works out money: values are stored and returned as given.
 */
class PayPlanStore(
    private val profile: ProfileRepository,
    private val inputs: PlanInputsRepository,
    private val plans: PlanRepository,
    private val spends: SpendRepository,
    private val cycles: CycleRepository,
    private val sms: SmsInbox,
    private val scans: ScanPayments,
    private val receipts: ReceiptRepository,
    private val zone: ZoneId,
    private val wipeAccount: suspend () -> Unit,
    private val clock: Clock = Clock.systemDefaultZone(),
) {
    suspend fun call(
        method: String,
        request: String,
    ): String {
        val handler = handlers[method] ?: return error("unknown_method", "unknown method \"$method\"")
        return try {
            val parsed = try {
                JSONObject(request)
            } catch (e: JSONException) {
                throw BadRequest("request is not a JSON object")
            }
            JSONObject().put("result", handler(parsed) ?: JSONObject.NULL).toString()
        } catch (e: BadRequest) {
            error("bad_request", e.message.orEmpty())
        } catch (e: SmsAnswerRejected) {
            error("rejected", e.message.orEmpty())
        } catch (e: ScanAnswerRejected) {
            error("rejected", e.message.orEmpty())
        } catch (e: DatabaseKeyUnavailable) {
            error("key_unavailable", "the database key is not available")
        } catch (e: Exception) {
            // Storage failures are shown to the user; their messages can hold
            // paths or SQL, so they are not passed on (never log money data).
            if (e.isStorageFailure()) error("storage", "storage failure") else throw e
        }
    }

    private val handlers: Map<String, suspend (JSONObject) -> Any?> =
        mapOf(
            // Profile
            "profile.get" to h { _ -> profile.observe().first()?.toJson() },
            "profile.setLanguage" to h { r ->
                profile.setLanguage(key(r.requiredString("language"), "language", AppLanguage::fromTag))
                null
            },
            "profile.setAppLock" to h { r ->
                profile.setAppLock(r.requiredBoolean("enabled"))
                null
            },
            "profile.setPersona" to h { r ->
                val persona = r.requiredString("persona")
                if (persona !in Profile.PERSONAS) throw BadRequest("unknown persona")
                profile.setPersona(persona)
                null
            },
            "profile.setFont" to h { r ->
                val font = r.requiredString("font")
                if (font !in Profile.FONTS) throw BadRequest("unknown font")
                profile.setFont(font)
                null
            },
            "profile.setDailyFloor" to h { r ->
                val paise = r.requiredLong("paise")
                if (paise < 0L || paise > Profile.MAX_DAILY_FLOOR_PAISE) throw BadRequest("invalid daily floor")
                profile.setDailyFloor(paise)
                null
            },
            "profile.setAboutYou" to h { r ->
                profile.setAboutYou(ageBand(r.optionalString("ageBand")), occupation(r.optionalString("occupation")))
                null
            },
            "profile.setOnboardingStep" to h { r ->
                val step = r.requiredString("step")
                profile.setOnboardingStep(key(step, "onboarding step") { k -> OnboardingStep.entries.firstOrNull { it.key == k } })
                null
            },
            "profile.setNoFixedCosts" to h { r ->
                profile.setNoFixedCosts(r.requiredBoolean("none"))
                null
            },
            "profile.setDisplayName" to h { r ->
                profile.setDisplayName(r.optionalString("displayName"))
                null
            },
            // Incomes, fixed costs and goals. Saving validates first and
            // returns the problems instead of a half-saved row.
            "inputs.incomes" to h { _ -> inputs.incomes().first().toJsonArray { it.toJson() } },
            "inputs.saveIncome" to h { r ->
                val income = r.requiredObject("income").toIncomeSource()
                saved(income.validate()) { inputs.saveIncome(income) }
            },
            "inputs.deleteIncome" to h { r ->
                inputs.deleteIncome(r.requiredLong("id"))
                null
            },
            "inputs.setFixedCostPayer" to h { r ->
                inputs.setFixedCostPayer(r.requiredLong("id"))
                null
            },
            "inputs.fixedCosts" to h { _ -> inputs.fixedCosts().first().toJsonArray { it.toJson() } },
            "inputs.saveFixedCost" to h { r ->
                val cost = r.requiredObject("cost").toFixedCost()
                saved(cost.validate()) { inputs.saveFixedCost(cost) }
            },
            "inputs.deleteFixedCost" to h { r ->
                inputs.deleteFixedCost(r.requiredLong("id"))
                null
            },
            "inputs.goals" to h { _ -> inputs.goals().first().toJsonArray { it.toJson() } },
            "inputs.saveGoal" to h { r ->
                val goal = r.requiredObject("goal").toGoal()
                when (val outcome = inputs.saveGoalChecked(goal)) {
                    is GoalSaveOutcome.Saved -> JSONObject().put("id", outcome.id)
                    is GoalSaveOutcome.Rejected -> JSONObject().put("problems", JSONArray(outcome.problems.map { it.name }))
                }
            },
            "inputs.saveGoalFirst" to h { r ->
                val goal = r.requiredObject("goal").toGoal()
                saved(goal.validate()) { inputs.saveGoalFirst(goal) }
            },
            "inputs.deleteGoal" to h { r ->
                when (inputs.removeGoal(r.requiredLong("id"))) {
                    GoalDeleteOutcome.Deleted -> JSONObject().put("outcome", "deleted")
                    GoalDeleteOutcome.Archived -> JSONObject().put("outcome", "archived")
                    GoalDeleteOutcome.NotFound -> JSONObject().put("outcome", "not_found")
                }
            },
            "inputs.setGoalOrder" to h { r ->
                inputs.setGoalOrder(r.requiredLongList("ids"))
                null
            },
            // Authoritative goal savings ledger (Task 04)
            "goals.contributions" to h { r ->
                val goalId = r.optionalLong("goalId")
                val limit = r.optionalInt("limit") ?: GoalSavingsLedger.DEFAULT_HISTORY_LIMIT
                val beforeEpochMs = r.optionalLong("beforeEpochMs")
                val beforeId = r.optionalLong("beforeId")
                val rows =
                    if (beforeEpochMs != null && beforeId != null) {
                        inputs.goalContributionsBefore(goalId, limit, beforeEpochMs, beforeId)
                    } else {
                        inputs.goalContributions(goalId, limit)
                    }
                rows.toJsonArray { it.toJson(zone) }
            },
            "goals.currentCycleSaved" to h { r ->
                inputs.currentCycleGoalSummary(r.optionalLong("goalId"), r.optionalLong("cycleId"))?.toJson()
            },
            "goals.recordSaving" to h { r ->
                inputs.recordGoalSaving(
                    goalId = r.requiredLong("goalId"),
                    amountPaise = r.requiredLong("amountPaise"),
                    cycleId = r.optionalLong("cycleId"),
                    occurredAtEpochMs = r.optionalLong("occurredAtEpochMs"),
                    note = r.optionalString("note"),
                    idempotencyKey = r.optionalString("idempotencyKey"),
                    cashImpact =
                        r.optionalString("cashImpact")?.let { key(it, "cash impact", GoalCashImpact::fromKey) }
                            ?: GoalCashImpact.OutsideScope,
                ).toJson(zone)
            },
            "goals.recordWithdrawal" to h { r ->
                inputs.recordGoalWithdrawal(
                    goalId = r.requiredLong("goalId"),
                    amountPaise = r.requiredLong("amountPaise"),
                    cycleId = r.optionalLong("cycleId"),
                    occurredAtEpochMs = r.optionalLong("occurredAtEpochMs"),
                    note = r.optionalString("note"),
                    idempotencyKey = r.optionalString("idempotencyKey"),
                    cashImpact =
                        r.optionalString("cashImpact")?.let { key(it, "cash impact", GoalCashImpact::fromKey) }
                            ?: GoalCashImpact.OutsideScope,
                ).toJson(zone)
            },
            "goals.reverseContribution" to h { r ->
                inputs.reverseGoalContribution(
                    entryId = r.requiredLong("entryId"),
                    note = r.optionalString("note"),
                    idempotencyKey = r.optionalString("idempotencyKey"),
                ).toJson(zone)
            },
            // The plan: rule choices are append-only versions (FR-77).
            "plan.id" to h { _ -> JSONObject().put("planId", plans.planId()) },
            "plan.current" to h { r -> plans.currentVersion(r.requiredLong("planId")).first()?.toJson() },
            "plan.history" to h { r -> plans.history(r.requiredLong("planId")).toJsonArray { it.toJson() } },
            "plan.choose" to h { r ->
                val reason = key(r.requiredString("reason"), "reason") { k -> PlanChangeReason.entries.firstOrNull { it.key == k } }
                val result =
                    plans.choose(
                        planId = r.requiredLong("planId"),
                        rule = r.requiredString("rule").also { if (it.isBlank()) throw BadRequest("rule is empty") },
                        splitJson = r.requiredString("splitJson").also { if (it.isBlank()) throw BadRequest("splitJson is empty") },
                        reason = reason,
                        effectiveFrom = date(r.requiredString("effectiveFrom")),
                    )
                when (result) {
                    is PlanChangeResult.Saved -> JSONObject().put("saved", result.version.toJson())
                    is PlanChangeResult.AlreadyChangedToday ->
                        JSONObject().put(
                            "alreadyChangedToday",
                            JSONObject()
                                .put("lastChangedOn", result.lastChangedOn.toString())
                                .put("nextAllowedOn", result.nextAllowedOn.toString()),
                        )
                }
            },
            // Spends (FR-25): stored as given; the engine adds them up.
            "ledger.spends" to h { r ->
                spends.between(date(r.requiredString("from")), date(r.requiredString("to"))).toJsonArray { it.toJson() }
            },
            "ledger.addSpend" to h { r ->
                val spend = r.requiredObject("spend").toSpend()
                saved(spend.validate()) {
                    spends.add(spend).also { id -> sms.mergeManualSpend(id, spend, clock.millis()) }
                }
            },
            "ledger.deleteSpend" to h { r ->
                val id = r.requiredLong("id")
                // A spend from an SMS no longer counts as tracked (FR-31), nor its Scan & Pay payment.
                sms.spendDeleted(id)
                spends.delete(id)
                null
            },
            "ledger.markSpendIncludedInSnapshot" to h { r ->
                spends.markIncludedInSnapshot(r.requiredLong("id"), r.optionalLong("snapshotId"))
                null
            },
            // Plan months (FR-36–FR-38): dates as the engine built them.
            "cycle.current" to h { _ -> cycles.current()?.toJson() },
            "cycle.start" to h { r ->
                val actualIncome = r.optionalLong("actualIncomePaise")
                if (actualIncome != null && actualIncome < 0) throw BadRequest("actualIncomePaise must not be negative")
                val bonusChoice =
                    r.optionalString("bonusChoice")?.let {
                        BonusChoice.fromKey(it) ?: throw BadRequest("unknown bonus choice $it")
                    }
                val coverShortfall =
                    if (r.has("coverShortfallFromSavings") && !r.isNull("coverShortfallFromSavings")) {
                        r.requiredBoolean("coverShortfallFromSavings")
                    } else {
                        false
                    }
                val waitingForRest =
                    if (r.has("waitingForRest") && !r.isNull("waitingForRest")) {
                        r.requiredBoolean("waitingForRest")
                    } else {
                        false
                    }
                val cycle =
                    Cycle(
                        scheduled = date(r.requiredString("scheduled")),
                        start = date(r.requiredString("start")),
                        end = date(r.requiredString("end")),
                        partial = r.requiredBoolean("partial"),
                        actualIncomePaise = actualIncome,
                        bonusChoice = bonusChoice,
                        coverShortfallFromSavings = coverShortfall,
                        waitingForRest = waitingForRest,
                    )
                if (cycle.end.isBefore(cycle.start)) throw BadRequest("end is before start")
                when (val result = cycles.start(cycle)) {
                    is CycleStart.Started -> JSONObject().put("started", result.cycle.toJson())
                    is CycleStart.AlreadyStarted -> JSONObject().put("alreadyStarted", result.cycle.toJson())
                }
            },
            "cycle.updateIncome" to h { r ->
                val id = r.requiredLong("id")
                val actualIncome = r.optionalLong("actualIncomePaise")
                if (actualIncome != null && actualIncome < 0) throw BadRequest("actualIncomePaise must not be negative")
                val bonusChoice =
                    r.optionalString("bonusChoice")?.let {
                        BonusChoice.fromKey(it) ?: throw BadRequest("unknown bonus choice $it")
                    }
                val coverShortfall =
                    if (r.has("coverShortfallFromSavings") && !r.isNull("coverShortfallFromSavings")) {
                        r.requiredBoolean("coverShortfallFromSavings")
                    } else {
                        false
                    }
                val waitingForRest =
                    if (r.has("waitingForRest") && !r.isNull("waitingForRest")) {
                        r.requiredBoolean("waitingForRest")
                    } else {
                        false
                    }
                cycles.updateIncome(id, actualIncome, bonusChoice, coverShortfall, waitingForRest)?.toJson()
                    ?: throw BadRequest("no such cycle")
            },
            // User-reported available money snapshots (Task 06, ADR-0011)
            "cycle.snapshot" to h { _ -> cycles.currentSnapshot()?.toJson() },
            "cycle.snapshots" to h { r ->
                val limit = r.optionalInt("limit") ?: 50
                val beforeEpochMs = r.optionalLong("beforeEpochMs")
                val beforeId = r.optionalLong("beforeId")
                val rows =
                    if (beforeEpochMs != null && beforeId != null) {
                        cycles.snapshotsBefore(limit, beforeEpochMs, beforeId)
                    } else {
                        cycles.snapshots(limit)
                    }
                rows.toJsonArray { it.toJson() }
            },
            "cycle.saveSnapshot" to h { r ->
                cycles.saveSnapshot(r.requiredObject("snapshot").toNewBalanceSnapshot()).toJson()
            },
            "cycle.clearSnapshot" to h { _ ->
                JSONObject().put("cleared", cycles.clearActiveSnapshot())
            },
            "cycle.markBillPaid" to h { r ->
                cycles.markSnapshotBillPaid(r.requiredLong("billItemId"), r.optionalLong("settledSpendId"))?.toJson()
                    ?: throw BadRequest("no such snapshot bill item")
            },
            // Month end (FR-51, FR-52): amounts as the engine worked them out.
            "cycle.previous" to h { r -> cycles.previous(r.optionalString("before")?.let(::date))?.toJson() },
            "review.get" to h { r -> cycles.review(r.requiredLong("cycleId"))?.toJson() },
            "review.close" to h { r ->
                val review = r.requiredObject("review").toMonthReview()
                val goalSavedAfter = r.optionalLong("goalSavedAfter")
                if (review.toSavePaise < 0 || review.toNextSpendPaise < 0) throw BadRequest("rollover amounts are never negative")
                when (val result = cycles.close(review, goalSavedAfter)) {
                    is MonthClose.Closed -> JSONObject().put("closed", result.review.toJson())
                    is MonthClose.AlreadyClosed -> JSONObject().put("alreadyClosed", result.review.toJson())
                    is MonthClose.Rejected -> JSONObject().put("rejected", result.problem.name)
                }
            },
            // Bank SMS (FR-27–FR-31): only the user's answers change the plan.
            "sms.settings" to h { _ ->
                val settings = sms.settings()
                JSONObject()
                    .put("enabled", settings.enabled)
                    .put("askAfter", settings.askAfter?.toString() ?: JSONObject.NULL)
                    .put("pending", sms.pendingCount())
                    .put("unsorted", sms.unsortedCount())
            },
            "sms.setEnabled" to h { r ->
                sms.setEnabled(r.requiredBoolean("enabled"))
                null
            },
            "sms.askAfter" to h { r ->
                sms.askAfter(date(r.requiredString("day")))
                null
            },
            "sms.waiting" to h { _ -> sms.waiting().toJsonArray { it.toJson(zone) } },
            "sms.answered" to h { _ -> sms.answered().toJsonArray { it.toJson(zone) } },
            "sms.unsorted" to h { _ -> sms.unsorted().toJsonArray { it.toJson(zone) } },
            "sms.dismissUnsorted" to h { r ->
                sms.dismissUnsorted(r.requiredLong("id"))
                null
            },
            "sms.moveToWallet" to h { r ->
                sms.moveToWallet(r.requiredLong("id"))
                null
            },
            "sms.cashWallet" to h { _ -> sms.cashWallet().toJson(zone) },
            "sms.track" to h { r ->
                val spendId =
                    sms.track(
                        id = r.requiredLong("id"),
                        bucketName = r.requiredString("bucketName").also { if (it.isBlank()) throw BadRequest("bucketName is empty") },
                        bucketKind = key(r.requiredString("bucketKind"), "bucket kind", BucketKind::fromKey),
                        category = r.optionalString("category"),
                    )
                JSONObject().put("spendId", spendId)
            },
            "sms.dontTrack" to h { r ->
                sms.dontTrack(r.requiredLong("id"), r.requiredBoolean("always"))
                null
            },
            "sms.income" to h { r ->
                sms.markIncome(r.requiredLong("id"), r.requiredLong("incomeSourceId"))
                null
            },
            "sms.notInPlan" to h { r ->
                sms.notInPlan(r.requiredLong("id"), r.requiredBoolean("always"))
                null
            },
            "sms.later" to h { r ->
                sms.later(r.requiredLong("id"))
                null
            },
            "sms.applyMatch" to h { r ->
                sms.applyMatch(r.requiredLong("id"))
                null
            },
            "sms.undo" to h { r ->
                sms.undo(r.requiredLong("id"))
                null
            },
            "sms.accounts" to h { _ ->
                sms.accounts().toJsonArray { JSONObject().put("last4", it.last4).put("tracked", it.tracked) }
            },
            "sms.setAccountTracked" to h { r ->
                sms.setAccountTracked(r.requiredString("last4"), r.requiredBoolean("tracked"))
                null
            },
            // Scan & Pay (FR-68–FR-70): PayPlan never pays; this only records
            // the hand-off and, on the user's "I paid", adds the spend.
            "scan.start" to h { r ->
                val start =
                    ScanStart(
                        payeeName = r.optionalString("payeeName"),
                        amountPaise = r.requiredLong("amountPaise"),
                        bucketName = r.requiredString("bucketName"),
                        bucketKind = key(r.requiredString("bucketKind"), "bucket kind", BucketKind::fromKey),
                        category = r.optionalString("category"),
                    )
                saved(start.validate()) { scans.start(start) }
            },
            "scan.confirm" to h { r -> scans.confirm(r.requiredLong("id"), r.requiredBoolean("paid")).toJson(zone) },
            "scan.recent" to h { r ->
                val limit = r.optionalInt("limit")
                val beforeEpochMs = r.optionalLong("beforeEpochMs")
                val beforeId = r.optionalLong("beforeId")
                val rows =
                    if (beforeEpochMs != null && beforeId != null) {
                        scans.recentBefore(limit ?: 50, beforeEpochMs, beforeId)
                    } else if (limit != null) {
                        scans.recentBefore(limit, null, null)
                    } else {
                        scans.recent()
                    }
                rows.toJsonArray { it.toJson(zone) }
            },
            "sms.rules" to h { _ -> sms.rules().toJsonArray { JSONObject().put("id", it.id).put("match", it.match) } },
            "sms.deleteRule" to h { r ->
                sms.deleteRule(r.requiredLong("id"))
                null
            },
            // In-app Delete Account / Erase All Data (FR-5, DPDP Act)
            "account.deleteAll" to h { _ ->
                wipeAccount()
                true
            },
            // Receipts & bills (FR-106, M13)
            "receipts.list" to h { r ->
                val limit = r.optionalInt("limit") ?: ReceiptRepository.DEFAULT_LIMIT
                receipts.list(limit).toJsonArray { it.toJson() }
            },
            "receipts.search" to h { r ->
                val limit = r.optionalInt("limit") ?: ReceiptRepository.DEFAULT_LIMIT
                receipts.search(r.requiredString("query"), limit).toJsonArray { it.toJson() }
            },
            "receipts.forSpend" to h { r ->
                receipts.forSpend(r.requiredLong("spendId")).toJsonArray { it.toJson() }
            },
            "receipts.save" to h { r ->
                val item = r.requiredObject("receipt").toNewReceipt()
                saved(item.validate()) { receipts.save(item) }
            },
            "receipts.delete" to h { r ->
                val removed = receipts.delete(r.requiredLong("id"))
                JSONObject()
                    .put("deleted", removed != null)
                    .put("filePath", removed?.filePath ?: JSONObject.NULL)
            },
        )

    /** Types a handler lambda as suspending (a bare lambda in `to` would not be). */
    private fun h(block: suspend (JSONObject) -> Any?) = block

    private suspend fun saved(
        problems: List<Enum<*>>,
        save: suspend () -> Long,
    ): JSONObject =
        if (problems.isNotEmpty()) {
            JSONObject().put("problems", JSONArray(problems.map { it.name }))
        } else {
            JSONObject().put("id", save())
        }

    private fun date(value: String): LocalDate =
        try {
            LocalDate.parse(value)
        } catch (e: DateTimeParseException) {
            throw BadRequest("dates must be YYYY-MM-DD")
        }

    private fun error(
        code: String,
        message: String,
    ): String = JSONObject().put("error", JSONObject().put("code", code).put("message", message)).toString()

    companion object {
        /** Tables whose changes JavaScript hears about, by area. Auth tables stay native. */
        val AREAS: Map<String, String> =
            mapOf(
                "profile" to "profile",
                "income_sources" to "inputs",
                "fixed_costs" to "inputs",
                "goals" to "inputs",
                "goal_contributions" to "ledger",
                "plans" to "plan",
                "plan_versions" to "plan",
                "spends" to "ledger",
                "cycles" to "ledger",
                "balance_snapshots" to "ledger",
                "snapshot_bill_items" to "ledger",
                "month_reviews" to "ledger",
                "sms_transactions" to "sms",
                "sms_rules" to "sms",
                "sms_accounts" to "sms",
                "sms_settings" to "sms",
                "scan_payments" to "ledger",
                "receipts" to "ledger",
            )
    }
}
