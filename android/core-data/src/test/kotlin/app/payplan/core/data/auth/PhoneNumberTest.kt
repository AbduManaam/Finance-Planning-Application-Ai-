package app.payplan.core.data.auth

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PhoneNumberTest {
    @Test
    fun acceptsTheWaysPeopleTypeAnIndianMobileNumber() {
        for (input in listOf("9876543210", "98765 43210", "+91 98765-43210", "919876543210", "09876543210")) {
            assertEquals(input, "+919876543210", PhoneNumber.parseIndian(input)?.e164)
        }
    }

    @Test
    fun rejectsWhatIsNotAnIndianMobileNumber() {
        for (input in listOf(
            "",
            "12345",
            "5876543210",
            "98765432101",
            "+1 9876543210",
            "98765abc10",
            "+44 7911123456",
        )) {
            assertNull(input, PhoneNumber.parseIndian(input))
        }
    }

    @Test
    fun showsOnlyTheLastFourDigits() {
        val phone = PhoneNumber.parseIndian("9876543210")!!
        assertEquals("+91 ••••••3210", phone.masked())
        assertEquals("never print the full number in logs", phone.masked(), phone.toString())
    }
}
