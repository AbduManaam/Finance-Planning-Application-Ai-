package app.payplan.engine.bridge

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Replays every JSON file in engine/mobile/testdata/golden against the real native engine
 * on a device: the same contract the Go tests pin (ADR-0004).
 */
@RunWith(AndroidJUnit4::class)
class GoldenContractTest {
    private val assets = InstrumentationRegistry.getInstrumentation().context.assets

    @Test
    fun nativeEngineHasExpectedContract() {
        PayPlanEngine.checkContract()
    }

    @Test
    fun everyGoldenCaseMatches() {
        val files =
            assets
                .list("golden")
                .orEmpty()
                .filter { it.endsWith(".json") }
                .sorted()
        assertTrue("no golden files packaged", files.size >= 17)
        for (name in files) {
            val golden =
                Json
                    .parseToJsonElement(
                        assets.open("golden/$name").bufferedReader().use { it.readText() },
                    ).jsonObject
            val method = golden.getValue("method").jsonPrimitive.content
            val request = golden.getValue("request").toString()
            val actual = Json.parseToJsonElement(GoEngineTransport.call(method, request))
            assertEquals("golden case $name", golden.getValue("response"), actual)
        }
    }
}
