package app.payplan.mobile

import app.payplan.mobile.engine.PayPlanEngineModule
import app.payplan.mobile.specs.NativePayPlanEngineSpec
import app.payplan.mobile.specs.NativePayPlanStoreSpec
import app.payplan.mobile.store.PayPlanStoreModule
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/** Registers the app's own TurboModules: the money engine and the encrypted store. */
class PayPlanPackage : BaseReactPackage() {
    override fun getModule(
        name: String,
        reactContext: ReactApplicationContext,
    ): NativeModule? =
        when (name) {
            NativePayPlanEngineSpec.NAME -> PayPlanEngineModule(reactContext)
            NativePayPlanStoreSpec.NAME -> PayPlanStoreModule(reactContext)
            else -> null
        }

    override fun getReactModuleInfoProvider(): ReactModuleInfoProvider =
        ReactModuleInfoProvider {
            mapOf(
                NativePayPlanEngineSpec.NAME to PayPlanEngineModule::class.java.name,
                NativePayPlanStoreSpec.NAME to PayPlanStoreModule::class.java.name,
            ).mapValues { (name, className) ->
                ReactModuleInfo(
                    name = name,
                    className = className,
                    canOverrideExistingModule = false,
                    needsEagerInit = false,
                    isCxxModule = false,
                    isTurboModule = true,
                )
            }
        }
}
