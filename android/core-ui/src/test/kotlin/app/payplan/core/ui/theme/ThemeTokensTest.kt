package app.payplan.core.ui.theme

import org.junit.Assert.assertEquals
import org.junit.Test

class ThemeTokensTest {
    @Test
    fun lightSchemeUsesLightTokens() {
        val scheme = payPlanColorScheme(dark = false)
        assertEquals(LightTokens.primary, scheme.primary)
        assertEquals(LightTokens.background, scheme.background)
        assertEquals(LightTokens.onSurface, scheme.onSurface)
        assertEquals(LightTokens.error, scheme.error)
    }

    @Test
    fun darkSchemeUsesDarkTokens() {
        val scheme = payPlanColorScheme(dark = true)
        assertEquals(DarkTokens.primary, scheme.primary)
        assertEquals(DarkTokens.background, scheme.background)
        assertEquals(DarkTokens.onSurface, scheme.onSurface)
    }

    @Test
    fun statusColorsFollowMode() {
        assertEquals(LightTokens.warning, payPlanStatusColors(dark = false).warning)
        assertEquals(DarkTokens.success, payPlanStatusColors(dark = true).success)
    }

    @Test
    fun touchTargetMeetsAccessibilityMinimum() {
        assertEquals(48f, Sizes.minTouchTarget.value)
    }
}
