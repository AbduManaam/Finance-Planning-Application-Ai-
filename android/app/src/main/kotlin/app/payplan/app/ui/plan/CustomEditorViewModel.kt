package app.payplan.app.ui.plan

import androidx.lifecycle.ViewModel
import app.payplan.engine.bridge.BucketKind
import app.payplan.engine.bridge.EngineBucketSpec
import app.payplan.engine.bridge.EngineRule
import app.payplan.engine.bridge.PayPlanEngine
import app.payplan.engine.bridge.SplitResult
import app.payplan.engine.bridge.split
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import javax.inject.Inject

private const val BP_PER_PERCENT = 100
private const val FULL_SPLIT = 10_000
private val percent = Regex("[0-9]{1,3}(?:[.][0-9]{1,2})?")

internal fun customRule(
    spend: String,
    invest: String,
    save: String,
): EngineRule? {
    val kinds = listOf(BucketKind.Spend, BucketKind.Invest, BucketKind.Save)
    val buckets =
        listOf(spend, invest, save).zip(kinds).map { (input, kind) ->
            if (!percent.matches(input)) return null
            val whole = input.substringBefore('.').toInt()
            val fraction = input.substringAfter('.', "").padEnd(2, '0').toInt()
            EngineBucketSpec(kind.name, kind, whole * BP_PER_PERCENT + fraction)
        }
    return EngineRule("custom", buckets).takeIf { buckets.sumOf { it.bp } == FULL_SPLIT }
}

@HiltViewModel
class CustomEditorViewModel
    @Inject
    constructor(
        private val engine: PayPlanEngine,
    ) : ViewModel() {
        suspend fun preview(
            amount: Long,
            rule: EngineRule,
        ): SplitResult = withContext(Dispatchers.Default) { engine.split(amount, rule) }
    }
