package app.payplan.mobile.engine

import app.payplan.engine.mobile.Mobile
import app.payplan.mobile.specs.NativePayPlanEngineSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext

/**
 * TurboModule over the gomobile engine binding (ADR-0004, ADR-0007). The Go
 * side never throws and always returns a JSON envelope, so this class only
 * passes strings through; decoding and contract checks live in src/engine.
 */
class PayPlanEngineModule(
    context: ReactApplicationContext,
) : NativePayPlanEngineSpec(context) {
    // Async so a slower engine call (simulate, replan) never blocks the JS thread.
    override fun call(
        method: String,
        request: String,
        promise: Promise,
    ) {
        promise.resolve(Mobile.call(method, request))
    }

    override fun contractVersion(): Double = Mobile.version().toDouble()
}
