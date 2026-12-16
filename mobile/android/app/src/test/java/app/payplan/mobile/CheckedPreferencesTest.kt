package app.payplan.mobile

import android.content.SharedPreferences
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.lang.reflect.Proxy

class CheckedPreferencesTest {
    private val calls = mutableListOf<String>()

    private fun preferences(commitSucceeds: Boolean): SharedPreferences {
        val editorType = SharedPreferences.Editor::class.java
        val editor =
            Proxy.newProxyInstance(editorType.classLoader, arrayOf(editorType)) { proxy, method, _ ->
                calls.add(method.name)
                when (method.name) {
                    "clear" -> proxy
                    "commit" -> commitSucceeds
                    else -> error("Unexpected editor call ${method.name}")
                }
            }
        val type = SharedPreferences::class.java
        return Proxy.newProxyInstance(type.classLoader, arrayOf(type)) { _, method, _ ->
            require(method.name == "edit")
            editor
        } as SharedPreferences
    }

    @Test
    fun `clear waits for a successful commit`() {
        preferences(true).clearAndCheckCommit()
        assertEquals(listOf("clear", "commit"), calls)
    }

    @Test
    fun `a failed commit cannot be reported as a successful erase`() {
        assertThrows(IllegalStateException::class.java) { preferences(false).clearAndCheckCommit() }
        assertEquals(listOf("clear", "commit"), calls)
    }
}
