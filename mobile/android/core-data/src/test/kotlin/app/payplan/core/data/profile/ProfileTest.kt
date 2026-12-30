package app.payplan.core.data.profile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ProfileTest {
    @Test
    fun `normalizeDisplayName trims surrounding whitespace and treats blank or null as null`() {
        assertNull(Profile.normalizeDisplayName(null))
        assertNull(Profile.normalizeDisplayName(""))
        assertNull(Profile.normalizeDisplayName("   \t\n  "))
        assertEquals("Arjun Menon", Profile.normalizeDisplayName("  Arjun Menon  "))
    }

    @Test
    fun `normalizeDisplayName caps at 60 characters and preserves Malayalam and Unicode names`() {
        val exact = "A".repeat(Profile.MAX_DISPLAY_NAME_LENGTH)
        val over = "A".repeat(Profile.MAX_DISPLAY_NAME_LENGTH + 15)
        assertEquals(exact, Profile.normalizeDisplayName("  $over  "))
        assertEquals("അർജുൻ കെ പി", Profile.normalizeDisplayName("  അർജുൻ കെ പി "))
        assertEquals("Arjun ✨", Profile.normalizeDisplayName(" Arjun ✨ "))
    }

    @Test
    fun `profile defaults preserve existing settings when displayName is null`() {
        val profile =
            Profile(
                language = AppLanguage.Malayalam,
                persona = "buddy",
                dailyFloorPaise = 25_000L,
                appLockEnabled = true,
            )
        assertNull(profile.displayName)
        assertEquals(AppLanguage.Malayalam, profile.language)
        assertEquals("buddy", profile.persona)
        assertEquals(25_000L, profile.dailyFloorPaise)
        assertEquals(true, profile.appLockEnabled)
        assertEquals(Profile.DEFAULT_FONT, profile.font)
    }

    @Test
    fun `AppLanguage supports en, ml, and hi round-trip without schema change`() {
        assertEquals(AppLanguage.English, AppLanguage.fromTag("en"))
        assertEquals(AppLanguage.Malayalam, AppLanguage.fromTag("ml"))
        assertEquals(AppLanguage.Hindi, AppLanguage.fromTag("hi"))
        assertEquals("hi", AppLanguage.Hindi.tag)
        assertNull(AppLanguage.fromTag("fr"))
    }
}
