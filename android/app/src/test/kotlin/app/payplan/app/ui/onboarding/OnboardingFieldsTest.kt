package app.payplan.app.ui.onboarding

import app.payplan.core.data.plan.FixedCost
import org.junit.Assert.assertEquals
import org.junit.Test

class OnboardingFieldsTest {
    @Test
    fun everyRepeatTheEngineAllowsHasALabel() {
        // The label map and the validated set must not drift apart.
        assertEquals(FixedCost.REPEAT_MONTHS, REPEAT_LABELS.keys)
    }
}
