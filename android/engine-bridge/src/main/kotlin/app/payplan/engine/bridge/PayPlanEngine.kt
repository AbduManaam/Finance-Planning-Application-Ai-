package app.payplan.engine.bridge

import app.payplan.engine.mobile.Mobile
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull

/**
 * The Go money engine's single entry point (ADR-0004). Implemented by the
 * gomobile binding in production and by fakes in JVM tests.
 */
fun interface EngineTransport {
    /** Runs [method] with a JSON [request] and returns the JSON envelope. */
    fun call(
        method: String,
        request: String,
    ): String
}

/** The gomobile-generated binding (`engine/mobile`). */
object GoEngineTransport : EngineTransport {
    override fun call(
        method: String,
        request: String,
    ): String = Mobile.call(method, request)

    /** Contract version compiled into the native engine. */
    fun contractVersion(): Long = Mobile.version()
}

/** Result of one engine call: every number in the app comes from here. */
sealed interface EngineResult {
    data class Ok(
        val result: JsonElement,
    ) : EngineResult

    /**
     * A structured engine error. [shortfall] is set for income below fixed
     * costs (FR-40) and [left] for an unfinished zero-based plan (FR-23).
     */
    data class Err(
        val code: String,
        val message: String,
        val shortfall: Long? = null,
        val left: Long? = null,
    ) : EngineResult
}

/** Thrown when the native engine speaks a different contract than this app. */
class EngineContractMismatch(
    expected: Long,
    actual: Long,
) : IllegalStateException("engine contract $actual, app expects $expected")

/**
 * Typed access to the engine. Money in requests and results is integer paise
 * (Long); this class never does arithmetic on it.
 */
class PayPlanEngine(
    private val transport: EngineTransport = GoEngineTransport,
) {
    /** Calls [method] with [request] and decodes the envelope. */
    fun call(
        method: String,
        request: JsonElement,
    ): EngineResult = decodeEnvelope(transport.call(method, request.toString()))

    companion object {
        /** Must equal `ContractVersion` in engine/mobile/mobile.go. */
        const val EXPECTED_CONTRACT_VERSION: Long = 1L

        /** Fails fast at startup if the bundled engine has another contract. */
        fun checkContract(actual: Long = GoEngineTransport.contractVersion()) {
            if (actual != EXPECTED_CONTRACT_VERSION) throw EngineContractMismatch(EXPECTED_CONTRACT_VERSION, actual)
        }

        internal fun decodeEnvelope(raw: String): EngineResult {
            val envelope = runCatching { Json.parseToJsonElement(raw) as? JsonObject }.getOrNull()
            val result = envelope?.get("result")
            val error = envelope?.get("error") as? JsonObject
            return when {
                envelope == null -> malformed("envelope is not a JSON object")
                result != null -> EngineResult.Ok(result)
                error != null ->
                    EngineResult.Err(
                        code = error.string("code") ?: "internal",
                        message = error.string("message").orEmpty(),
                        shortfall = error.long("shortfall"),
                        left = error.long("left"),
                    )
                else -> malformed("envelope has neither result nor error")
            }
        }

        private fun malformed(why: String) =
            EngineResult.Err(code = "internal", message = "malformed engine response: $why")

        private fun JsonObject.string(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull

        private fun JsonObject.long(key: String): Long? = (this[key] as? JsonPrimitive)?.longOrNull
    }
}
