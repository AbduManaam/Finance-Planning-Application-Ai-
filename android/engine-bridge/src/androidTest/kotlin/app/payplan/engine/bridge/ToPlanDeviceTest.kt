package app.payplan.engine.bridge

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

/** The real Go engine on a device: FR-12 spreading and the Arjun fixture (CLAUDE.md). */
@RunWith(AndroidJUnit4::class)
class ToPlanDeviceTest {
    private val engine = PayPlanEngine()

    @Test
    fun arjunsFixedCosts() {
        val costs =
            listOf(
                EngineFixedCost("Rent", 1_200_000, 1),
                EngineFixedCost("EMI", 400_000, 1),
                EngineFixedCost("Bills", 200_000, 1),
            )
        assertEquals(ToPlanResult.Ok(1_800_000, 2_700_000, 5_400_000), engine.toPlan(4_500_000, costs))
    }

    @Test
    fun aYearlyCostIsSetAsideMonthly() {
        // FR-12 acceptance: ₹12,000 yearly shows ₹1,000 a month.
        val result = engine.toPlan(1_200_000, listOf(EngineFixedCost("Insurance", 1_200_000, 12)))
        assertEquals(100_000L, (result as ToPlanResult.Ok).monthlyFixedPaise)
    }

    @Test
    fun incomeBelowFixedCostsIsAShortfall() {
        val result = engine.toPlan(1_500_000, listOf(EngineFixedCost("Rent", 1_800_000, 1)))
        assertEquals(ToPlanResult.Shortfall(300_000), result)
    }
}
