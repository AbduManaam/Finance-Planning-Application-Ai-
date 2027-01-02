package app.payplan.mobile.lock

import android.content.SharedPreferences
import app.payplan.mobile.MainActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.lang.reflect.Proxy

class PayPlanLockModuleTest {
    private fun inMemoryPrefs(): SharedPreferences {
        val values = mutableMapOf<String, Any?>()
        val editorType = SharedPreferences.Editor::class.java
        val editor =
            Proxy.newProxyInstance(editorType.classLoader, arrayOf(editorType)) { proxy, method, args ->
                when (method.name) {
                    "putBoolean", "putString" -> {
                        values[args[0] as String] = args[1]
                        proxy
                    }
                    "apply" -> Unit
                    "commit" -> true
                    else -> error("Unexpected editor call ${method.name}")
                }
            }
        val prefsType = SharedPreferences::class.java
        return Proxy.newProxyInstance(prefsType.classLoader, arrayOf(prefsType)) { _, method, args ->
            when (method.name) {
                "getBoolean" -> values[args[0] as String] as? Boolean ?: (args[1] as Boolean)
                "getString" -> values[args[0] as String] as? String ?: (args[1] as? String)
                "edit" -> editor
                else -> error("Unexpected prefs call ${method.name}")
            }
        } as SharedPreferences
    }

    @Test
    fun `FLAG_SECURE privacy defaults false when App Lock is off and follows App Lock state`() {
        val prefs = inMemoryPrefs()
        assertFalse(MainActivity.readAppLockPrivacy(prefs))

        MainActivity.writeAppLockPrivacy(prefs, true)
        assertTrue(MainActivity.readAppLockPrivacy(prefs))

        MainActivity.writeAppLockPrivacy(prefs, false)
        assertFalse(MainActivity.readAppLockPrivacy(prefs))
    }

    @Test
    fun `theme mode persistence defaults to system and sanitizes unsupported values`() {
        val prefs = inMemoryPrefs()
        assertEquals("system", PayPlanLockModule.readThemeMode(prefs))

        PayPlanLockModule.writeThemeMode(prefs, "dark")
        assertEquals("dark", PayPlanLockModule.readThemeMode(prefs))

        PayPlanLockModule.writeThemeMode(prefs, "light")
        assertEquals("light", PayPlanLockModule.readThemeMode(prefs))

        PayPlanLockModule.writeThemeMode(prefs, "sepia")
        assertEquals("system", PayPlanLockModule.readThemeMode(prefs))
    }
}
