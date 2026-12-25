package app.payplan.mobile.google

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class PayPlanGoogleSignInModuleTest {
    @Test
    fun `buildGoogleSignInOption requires non-blank clientId and nonce`() {
        assertThrows(IllegalArgumentException::class.java) {
            PayPlanGoogleSignInModule.buildGoogleSignInOption("", "server-nonce-123")
        }
        assertThrows(IllegalArgumentException::class.java) {
            PayPlanGoogleSignInModule.buildGoogleSignInOption("web-client-id", "   ")
        }

        val option = PayPlanGoogleSignInModule.buildGoogleSignInOption("web-client-id", "server-nonce-123")
        assertEquals("web-client-id", option.serverClientId)
        assertEquals("server-nonce-123", option.nonce)
    }
}
