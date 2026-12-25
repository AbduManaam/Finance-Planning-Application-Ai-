package app.payplan.mobile.google

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class PayPlanGoogleSignInModuleTest {
    @Test
    fun `validateSignInInputs requires non-blank clientId and nonce`() {
        assertThrows(IllegalArgumentException::class.java) {
            PayPlanGoogleSignInModule.validateSignInInputs("", "server-nonce-123")
        }
        assertThrows(IllegalArgumentException::class.java) {
            PayPlanGoogleSignInModule.validateSignInInputs("web-client-id", "   ")
        }

        val (clientId, nonce) = PayPlanGoogleSignInModule.validateSignInInputs(" web-client-id ", " server-nonce-123 ")
        assertEquals("web-client-id", clientId)
        assertEquals("server-nonce-123", nonce)
    }
}
