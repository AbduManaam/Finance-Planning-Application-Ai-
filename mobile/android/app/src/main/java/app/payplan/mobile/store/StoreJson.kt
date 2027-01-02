package app.payplan.mobile.store

import app.payplan.core.data.ledger.BalanceScope
import app.payplan.core.data.ledger.BalanceSnapshot
import app.payplan.core.data.ledger.BucketKind
import app.payplan.core.data.ledger.Cycle
import app.payplan.core.data.ledger.MonthReview
import app.payplan.core.data.ledger.NewBalanceSnapshot
import app.payplan.core.data.ledger.NewSnapshotBillItem
import app.payplan.core.data.ledger.PaymentMethod
import app.payplan.core.data.ledger.RolloverTo
import app.payplan.core.data.ledger.SnapshotBillItem
import app.payplan.core.data.ledger.SnapshotBillStatus
import app.payplan.core.data.ledger.SnapshotBillsState
import app.payplan.core.data.ledger.SnapshotGoalCommitmentState
import app.payplan.core.data.ledger.SnapshotIncomeState
import app.payplan.core.data.ledger.SnapshotSource
import app.payplan.core.data.ledger.Spend
import app.payplan.core.data.ledger.SpendSource
import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.FixedCostPreset
import app.payplan.core.data.plan.Goal
import app.payplan.core.data.plan.GoalCashImpact
import app.payplan.core.data.plan.GoalContribution
import app.payplan.core.data.plan.GoalCycleSummary
import app.payplan.core.data.plan.GoalLedgerResult
import app.payplan.core.data.plan.GoalPreset
import app.payplan.core.data.plan.GoalStatus
import app.payplan.core.data.plan.IncomeFrequency
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.IncomeType
import app.payplan.core.data.plan.Occupation
import app.payplan.core.data.plan.PlanVersion
import app.payplan.core.data.profile.Profile
import app.payplan.core.data.receipts.NewReceipt
import app.payplan.core.data.receipts.Receipt
import app.payplan.core.data.scanpay.ScanPayment
import app.payplan.core.data.sms.CashWalletData
import app.payplan.core.data.sms.SmsTxn
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeParseException

// JSON shapes shared with mobile/src/store/types.ts. Money is integer paise;
// dates are "YYYY-MM-DD". Requests are decoded strictly: a wrong type or a
// fraction where paise are expected is a BadRequest, never a rounded number.

/** A request the JavaScript side should never send; a programming error there. */
class BadRequest(
    message: String,
) : IllegalArgumentException(message)

internal fun JSONObject.requiredLong(key: String): Long =
    when (val v = opt(key)) {
        is Int -> v.toLong()
        is Long -> v
        else -> throw BadRequest("$key must be an integer")
    }

internal fun JSONObject.optionalLong(key: String): Long? = if (isNull(key)) null else requiredLong(key)

internal fun JSONObject.requiredInt(key: String): Int {
    val v = requiredLong(key)
    if (v !in Int.MIN_VALUE..Int.MAX_VALUE) throw BadRequest("$key is out of range")
    return v.toInt()
}

internal fun JSONObject.optionalInt(key: String): Int? = if (isNull(key)) null else requiredInt(key)

internal fun JSONObject.requiredString(key: String): String =
    opt(key) as? String ?: throw BadRequest("$key must be a string")

internal fun JSONObject.optionalString(key: String): String? = if (isNull(key)) null else requiredString(key)

internal fun JSONObject.requiredBoolean(key: String): Boolean =
    opt(key) as? Boolean ?: throw BadRequest("$key must be true or false")

internal fun JSONObject.requiredObject(key: String): JSONObject =
    opt(key) as? JSONObject ?: throw BadRequest("$key must be an object")

internal fun JSONObject.requiredLongList(key: String): List<Long> {
    val array = opt(key) as? JSONArray ?: throw BadRequest("$key must be an array")
    return (0 until array.length()).map { i ->
        when (val v = array.opt(i)) {
            is Int -> v.toLong()
            is Long -> v
            else -> throw BadRequest("$key[$i] must be an integer")
        }
    }
}

/** A known key, or BadRequest: an unknown key from JavaScript is a bug, not a default. */
internal fun <T> key(
    value: String,
    field: String,
    lookup: (String) -> T?,
): T = lookup(value) ?: throw BadRequest("unknown $field \"$value\"")

private fun Any?.orNull(): Any = this ?: JSONObject.NULL

internal fun Profile.toJson(): JSONObject =
    JSONObject()
        .put("language", language.tag)
        .put("persona", persona)
        .put("dailyFloorPaise", dailyFloorPaise)
        .put("appLockEnabled", appLockEnabled)
        .put("ageBand", ageBand?.key.orNull())
        .put("occupation", occupation?.key.orNull())
        .put("onboardingStep", onboardingStep.key)
        .put("noFixedCosts", noFixedCosts)
        .put("planPerSource", planPerSource)
        .put("font", font)
        .put("displayName", displayName.orNull())

internal fun IncomeSource.toJson(): JSONObject =
    JSONObject()
        .put("id", id)
        .put("type", type.key)
        .put("name", name)
        .put("amountPaise", amountPaise)
        .put("frequency", frequency.key)
        .put("payDay", payDay.orNull())
        .put("minimumPaise", minimumPaise.orNull())
        .put("paysFixedCosts", paysFixedCosts)

internal fun JSONObject.toIncomeSource(): IncomeSource =
    IncomeSource(
        id = optionalLong("id") ?: 0,
        type = key(requiredString("type"), "income type") { k -> IncomeType.entries.firstOrNull { it.key == k } },
        name = requiredString("name"),
        amountPaise = requiredLong("amountPaise"),
        frequency =
            key(requiredString("frequency"), "frequency") { k -> IncomeFrequency.entries.firstOrNull { it.key == k } },
        payDay = optionalInt("payDay"),
        minimumPaise = optionalLong("minimumPaise"),
        paysFixedCosts = optBoolean("paysFixedCosts", false),
    )

internal fun FixedCost.toJson(): JSONObject =
    JSONObject()
        .put("id", id)
        .put("preset", preset?.key.orNull())
        .put("name", name)
        .put("amountPaise", amountPaise)
        .put("dueDay", dueDay)
        .put("repeatMonths", repeatMonths)
        .put("paidFromIncomeId", paidFromIncomeId.orNull())
        .put("endsOnEpochDay", endsOnEpochDay.orNull())
        .put("nextDueYearMonth", nextDueYearMonth.orNull())

internal fun JSONObject.toFixedCost(): FixedCost =
    FixedCost(
        id = optionalLong("id") ?: 0,
        preset = optionalString("preset")?.let { key(it, "fixed cost preset", FixedCostPreset::fromKey) },
        name = requiredString("name"),
        amountPaise = requiredLong("amountPaise"),
        dueDay = requiredInt("dueDay"),
        repeatMonths = optionalInt("repeatMonths") ?: 1,
        paidFromIncomeId = optionalLong("paidFromIncomeId"),
        endsOnEpochDay = optionalLong("endsOnEpochDay"),
        nextDueYearMonth = optionalInt("nextDueYearMonth"),
    )

internal fun Goal.toJson(): JSONObject =
    JSONObject()
        .put("id", id)
        .put("preset", preset?.key.orNull())
        .put("name", name)
        .put("targetPaise", targetPaise)
        .put("savedPaise", savedPaise)
        .put("targetYearMonth", targetYearMonth.orNull())
        .put("priority", priority)
        .put("status", status.key)

internal fun JSONObject.toGoal(): Goal =
    Goal(
        id = optionalLong("id") ?: 0,
        preset = optionalString("preset")?.let { key(it, "goal preset", GoalPreset::fromKey) },
        name = requiredString("name"),
        targetPaise = requiredLong("targetPaise"),
        savedPaise = optionalLong("savedPaise") ?: 0,
        targetYearMonth = optionalInt("targetYearMonth"),
        priority = optionalInt("priority") ?: 0,
        status = optionalString("status")?.let { key(it, "goal status") { k -> GoalStatus.entries.firstOrNull { s -> s.key == k } } } ?: GoalStatus.Active,
    )

internal fun GoalContribution.toJson(zone: ZoneId): JSONObject =
    JSONObject()
        .put("id", id)
        .put("goalId", goalId)
        .put("goalName", goalName)
        .put("cycleId", cycleId ?: JSONObject.NULL)
        .put("type", type.key)
        .put("source", source.key)
        .put("deltaPaise", deltaPaise)
        .put("balanceAfterPaise", balanceAfterPaise)
        .put(
            "occurredOn",
            occurredAtEpochMs?.let { Instant.ofEpochMilli(it).atZone(zone).toLocalDate().toString() } ?: JSONObject.NULL,
        )
        .put("occurredAtEpochMs", occurredAtEpochMs ?: JSONObject.NULL)
        .put("recordedOn", Instant.ofEpochMilli(recordedAtEpochMs).atZone(zone).toLocalDate().toString())
        .put("recordedAtEpochMs", recordedAtEpochMs)
        .put("note", note ?: JSONObject.NULL)
        .put("sourceRef", sourceRef ?: JSONObject.NULL)
        .put("reversedEntryId", reversedEntryId ?: JSONObject.NULL)
        .put("cashImpact", cashImpact.key)

internal fun GoalCycleSummary.toJson(): JSONObject =
    JSONObject()
        .put("cycleId", cycleId)
        .put("goalId", goalId ?: JSONObject.NULL)
        .put("netPaise", netPaise)
        .put("contributedPaise", contributedPaise)
        .put("withdrawnPaise", withdrawnPaise)

internal fun GoalLedgerResult.toJson(zone: ZoneId): JSONObject =
    when (this) {
        is GoalLedgerResult.Recorded ->
            JSONObject()
                .put("recorded", entry.toJson(zone))
                .put("goal", goal.toJson())
        is GoalLedgerResult.Duplicate ->
            JSONObject()
                .put("duplicate", entry.toJson(zone))
                .put("goal", goal.toJson())
        is GoalLedgerResult.Rejected ->
            JSONObject().put("problem", problem.name)
    }

internal fun PlanVersion.toJson(): JSONObject =
    JSONObject()
        .put("id", id)
        .put("planId", planId)
        .put("rule", rule)
        .put("splitJson", splitJson)
        .put("effectiveFrom", effectiveFrom.toString())
        .put("reason", reason.key)
        .put("createdAtEpochMs", createdAt.toEpochMilli())

internal fun Cycle.toJson(): JSONObject =
    JSONObject()
        .put("id", id)
        .put("scheduled", scheduled.toString())
        .put("start", start.toString())
        .put("end", end.toString())
        .put("partial", partial)
        .put("actualIncomePaise", actualIncomePaise ?: JSONObject.NULL)
        .put("bonusChoice", bonusChoice?.key ?: JSONObject.NULL)
        .put("coverShortfallFromSavings", coverShortfallFromSavings)
        .put("cycleState", cycleState.key)
        .put("waitingForRest", waitingForRest)

internal fun SnapshotBillItem.toJson(): JSONObject =
    JSONObject()
        .put("id", id)
        .put("snapshotId", snapshotId)
        .put("fixedCostId", fixedCostId ?: JSONObject.NULL)
        .put("nameSnapshot", nameSnapshot)
        .put("dueAmountPaise", dueAmountPaise)
        .put("status", status.key)
        .put("settledSpendId", settledSpendId ?: JSONObject.NULL)
        .put("updatedAtEpochMs", updatedAtEpochMs)

internal fun BalanceSnapshot.toJson(): JSONObject =
    JSONObject()
        .put("id", id)
        .put("cycleId", cycleId ?: JSONObject.NULL)
        .put("status", status.key)
        .put("supersedesSnapshotId", supersedesSnapshotId ?: JSONObject.NULL)
        .put("scope", scope.key)
        .put("reportedBalancePaise", reportedBalancePaise)
        .put("asOfEpochMs", asOfEpochMs)
        .put("asOfDate", asOfDate.toString())
        .put("incomeState", incomeState.key)
        .put("billsState", billsState.key)
        .put("unpaidBillsIncludedPaise", unpaidBillsIncludedPaise)
        .put("periodicReservesIncludedPaise", periodicReservesIncludedPaise)
        .put("savedInScopePaise", savedInScopePaise)
        .put("cycleGoalCommitmentState", cycleGoalCommitmentState.key)
        .put("plannedGoalCommitmentPaise", plannedGoalCommitmentPaise ?: JSONObject.NULL)
        .put("source", source.key)
        .put("note", note ?: JSONObject.NULL)
        .put("createdAtEpochMs", createdAtEpochMs)
        .put("billItems", billItems.toJsonArray { it.toJson() })

internal fun JSONObject.toNewBalanceSnapshot(): NewBalanceSnapshot {
    val balance = requiredLong("reportedBalancePaise")
    if (balance < 0L) throw BadRequest("reportedBalancePaise cannot be negative")
    val unpaid = optionalLong("unpaidBillsIncludedPaise") ?: 0L
    val periodic = optionalLong("periodicReservesIncludedPaise") ?: 0L
    val saved = optionalLong("savedInScopePaise") ?: 0L
    val plannedGoal = optionalLong("plannedGoalCommitmentPaise")
    if (unpaid < 0L || periodic < 0L || saved < 0L || (plannedGoal != null && plannedGoal < 0L)) {
        throw BadRequest("snapshot deductions cannot be negative")
    }
    val itemsJson = optJSONArray("billItems")
    val billItems =
        if (itemsJson == null) {
            emptyList()
        } else {
            (0 until itemsJson.length()).map { i ->
                val obj = itemsJson.optJSONObject(i) ?: throw BadRequest("billItems[$i] must be an object")
                val due = obj.requiredLong("dueAmountPaise")
                if (due < 0L) throw BadRequest("dueAmountPaise cannot be negative")
                NewSnapshotBillItem(
                    fixedCostId = obj.optionalLong("fixedCostId"),
                    nameSnapshot = obj.requiredString("nameSnapshot"),
                    dueAmountPaise = due,
                    status = key(obj.requiredString("status"), "bill item status", SnapshotBillStatus::fromKey),
                )
            }
        }
    val asOfDate =
        optionalString("asOfDate")?.let {
            try {
                LocalDate.parse(it)
            } catch (e: DateTimeParseException) {
                throw BadRequest("asOfDate must be YYYY-MM-DD")
            }
        }
    return NewBalanceSnapshot(
        cycleId = optionalLong("cycleId"),
        scope = optionalString("scope")?.let { key(it, "scope", BalanceScope::fromKey) } ?: BalanceScope.BankPlusCash,
        reportedBalancePaise = balance,
        asOfEpochMs = optionalLong("asOfEpochMs"),
        asOfDate = asOfDate,
        incomeState =
            optionalString("incomeState")?.let { key(it, "incomeState", SnapshotIncomeState::fromKey) }
                ?: SnapshotIncomeState.Received,
        billsState =
            optionalString("billsState")?.let { key(it, "billsState", SnapshotBillsState::fromKey) }
                ?: SnapshotBillsState.AllPaid,
        unpaidBillsIncludedPaise = unpaid,
        periodicReservesIncludedPaise = periodic,
        savedInScopePaise = saved,
        cycleGoalCommitmentState =
            optionalString("cycleGoalCommitmentState")?.let {
                key(it, "cycleGoalCommitmentState", SnapshotGoalCommitmentState::fromKey)
            } ?: SnapshotGoalCommitmentState.Included,
        plannedGoalCommitmentPaise = plannedGoal,
        source = optionalString("source")?.let { key(it, "source", SnapshotSource::fromKey) } ?: SnapshotSource.Refresh,
        note = optionalString("note"),
        billItems = billItems,
    )
}

internal fun MonthReview.toJson(): JSONObject =
    JSONObject()
        .put("id", id)
        .put("cycleId", cycleId)
        .put("unspentPaise", unspentPaise)
        .put("rolloverTo", rolloverTo.key)
        .put("toSavePaise", toSavePaise)
        .put("toNextSpendPaise", toNextSpendPaise)
        .put("goalId", goalId ?: JSONObject.NULL)
        .put("rolloverConfirmed", rolloverConfirmed)

internal fun JSONObject.toMonthReview(): MonthReview =
    MonthReview(
        cycleId = requiredLong("cycleId"),
        unspentPaise = requiredLong("unspentPaise"),
        rolloverTo = key(requiredString("rolloverTo"), "rollover target", RolloverTo::fromKey),
        toSavePaise = requiredLong("toSavePaise"),
        toNextSpendPaise = requiredLong("toNextSpendPaise"),
        goalId = optionalLong("goalId"),
        rolloverConfirmed =
            if (has("rolloverConfirmed") && !isNull("rolloverConfirmed")) {
                requiredBoolean("rolloverConfirmed")
            } else {
                false
            },
    )

internal fun Spend.toJson(): JSONObject =
    JSONObject()
        .put("id", id)
        .put("amountPaise", amountPaise)
        .put("bucketName", bucketName)
        .put("bucketKind", bucketKind.key)
        .put("category", category ?: JSONObject.NULL)
        .put("note", note ?: JSONObject.NULL)
        .put("spentOn", spentOn.toString())
        .put("source", source.key)
        .put("paymentMethod", paymentMethod?.key ?: JSONObject.NULL)
        .put("createdAtEpochMs", createdAtEpochMs)
        .put("includedInSnapshotId", includedInSnapshotId ?: JSONObject.NULL)

internal fun JSONObject.toSpend(): Spend =
    Spend(
        id = optionalLong("id") ?: 0,
        amountPaise = requiredLong("amountPaise"),
        bucketName = requiredString("bucketName"),
        bucketKind = key(requiredString("bucketKind"), "bucket kind", BucketKind::fromKey),
        category = optionalString("category"),
        note = optionalString("note"),
        spentOn =
            try {
                LocalDate.parse(requiredString("spentOn"))
            } catch (e: DateTimeParseException) {
                throw BadRequest("spentOn must be YYYY-MM-DD")
            },
        source = key(requiredString("source"), "source", SpendSource::fromKey),
        paymentMethod = optionalString("paymentMethod")?.let { key(it, "payment method", PaymentMethod::fromKey) },
        includedInSnapshotId = optionalLong("includedInSnapshotId"),
    )

/** A Scan & Pay hand-off (FR-68–FR-70). Never the QR text or the payee's UPI ID. */
internal fun ScanPayment.toJson(zone: ZoneId): JSONObject =
    JSONObject()
        .put("id", id)
        .put("payeeName", payeeName ?: JSONObject.NULL)
        .put("amountPaise", amountPaise)
        .put("bucketName", bucketName)
        .put("bucketKind", bucketKind.key)
        .put("category", category ?: JSONObject.NULL)
        .put("status", status.key)
        .put("spendId", spendId ?: JSONObject.NULL)
        .put("handedOffOn", Instant.ofEpochMilli(handedOffAtEpochMs).atZone(zone).toLocalDate().toString())
        .put("handedOffAtEpochMs", handedOffAtEpochMs)

/** An SMS item for the review list. Never the SMS text (FR-29). */
internal fun SmsTxn.toJson(zone: ZoneId): JSONObject =
    JSONObject()
        .put("id", id)
        .put("direction", direction?.key ?: JSONObject.NULL)
        .put("kind", kind?.key ?: JSONObject.NULL)
        .put("amountPaise", amountPaise ?: JSONObject.NULL)
        .put("counterparty", counterparty ?: JSONObject.NULL)
        .put("accountLast4", accountLast4 ?: JSONObject.NULL)
        .put("sentOn", Instant.ofEpochMilli(sentAtEpochMs).atZone(zone).toLocalDate().toString())
        .put("sentAtEpochMs", sentAtEpochMs)
        .put("status", status.key)
        .put("spend", spend?.toJson() ?: JSONObject.NULL)
        .put("incomeSourceId", incomeSourceId ?: JSONObject.NULL)
        .put("instrument", instrument.key)
        .put("matchedId", matchedId ?: JSONObject.NULL)

/** Raw Cash Wallet inflows & cash spends; engine computes balance (FR-35). */
internal fun CashWalletData.toJson(zone: ZoneId): JSONObject =
    JSONObject()
        .put("deposits", JSONArray(deposits))
        .put("cashSpends", JSONArray(cashSpends))
        .put("withdrawals", withdrawals.toJsonArray { it.toJson(zone) })

/** Stored bill/receipt metadata (FR-106, M13). */
internal fun Receipt.toJson(): JSONObject =
    JSONObject()
        .put("details", detailsJson?.let { JSONObject(it) } ?: JSONObject.NULL)
        .put("id", id)
        .put("spendId", spendId ?: JSONObject.NULL)
        .put("title", title)
        .put("merchant", merchant ?: JSONObject.NULL)
        .put("amountPaise", amountPaise ?: JSONObject.NULL)
        .put("category", category ?: JSONObject.NULL)
        .put("warrantyUntil", warrantyUntil?.toString() ?: JSONObject.NULL)
        .put("note", note ?: JSONObject.NULL)
        .put("filePath", filePath)
        .put("fileSizeBytes", fileSizeBytes)
        .put("capturedOn", capturedOn.toString())
        .put("createdAtEpochMs", createdAtEpochMs)

internal fun JSONObject.toNewReceipt(): NewReceipt =
    NewReceipt(
        detailsJson = if (isNull("details")) null else requiredObject("details").reviewedDetails(),
        spendId = optionalLong("spendId"),
        title = requiredString("title"),
        merchant = optionalString("merchant"),
        amountPaise = optionalLong("amountPaise"),
        category = optionalString("category"),
        warrantyUntil =
            optionalString("warrantyUntil")?.let {
                try {
                    LocalDate.parse(it)
                } catch (e: DateTimeParseException) {
                    throw BadRequest("warrantyUntil must be YYYY-MM-DD")
                }
            },
        note = optionalString("note"),
        filePath = requiredString("filePath"),
        fileSizeBytes = requiredLong("fileSizeBytes"),
        capturedOn =
            optionalString("capturedOn")?.let {
                try {
                    LocalDate.parse(it)
                } catch (e: DateTimeParseException) {
                    throw BadRequest("capturedOn must be YYYY-MM-DD")
                }
            },
    )

internal fun ageBand(value: String?): AgeBand? = value?.let { key(it, "age band", AgeBand::fromKey) }

internal fun occupation(value: String?): Occupation? = value?.let { key(it, "occupation", Occupation::fromKey) }

internal fun <T> List<T>.toJsonArray(toJson: (T) -> JSONObject): JSONArray = JSONArray().also { a -> forEach { a.put(toJson(it)) } }

// Only reviewed fields may cross into encrypted storage.
internal fun JSONObject.reviewedDetails(): String {
    fun checkField(valid: Boolean) {
        if (!valid) throw BadRequest("invalid receipt details")
    }
    checkField(requiredInt("version") == 1)
    val date = optionalString("date")
    if (date != null) checkField(date.length == 10 && runCatching { java.time.LocalDate.parse(date) }.isSuccess)
    val barcode = optionalString("barcode")
    if (barcode != null) checkField(barcode.matches(Regex("[0-9]{8}|[0-9]{12,13}")))
    val result = JSONObject().put("version", 1).put("date", date ?: JSONObject.NULL)
        .put("barcode", barcode ?: JSONObject.NULL)
    for ((key, limit) in listOf("items" to 100, "taxes" to 12)) {
        val entries = optJSONArray(key) ?: throw BadRequest("missing receipt rows")
        checkField(entries.length() <= limit)
        val rows = JSONArray()
        for (i in 0 until entries.length()) {
            val row = entries.optJSONObject(i) ?: throw BadRequest("invalid receipt row")
            val name = row.requiredString("name").trim()
            checkField(name.length in 1..80)
            val qty = row.optionalString("quantity")
            if (qty != null) checkField(qty.matches(Regex("[0-9]{1,5}([.][0-9]{1,3})?")) && qty.any { it in '1'..'9' })
            val clean = JSONObject().put("name", name).put("quantity", qty ?: JSONObject.NULL)
            for (field in listOf("unitPricePaise", "totalPricePaise")) {
                val amount = row.optionalLong(field)
                if (amount != null) checkField(amount in 0..999_999_999_999_999L)
                clean.put(field, amount ?: JSONObject.NULL)
            }
            rows.put(clean)
        }
        result.put(key, rows)
    }
    return result.toString()
}
