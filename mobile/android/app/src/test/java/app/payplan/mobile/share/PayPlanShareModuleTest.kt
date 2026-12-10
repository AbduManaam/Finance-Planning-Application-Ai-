package app.payplan.mobile.share

import org.junit.Assert.assertEquals
import org.junit.Test

class PayPlanShareModuleTest {
    @Test
    fun `a report name stays inside the share folder`() {
        assertEquals("payplan-2026-11.pdf", PayPlanShareModule.safeName("payplan-2026-11.pdf"))
        assertEquals("-..-etc-passwd", PayPlanShareModule.safeName("../../etc/passwd"))
        assertEquals("payplan-report.pdf", PayPlanShareModule.safeName("..."))
    }
}
