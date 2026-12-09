package app.payplan.mobile.engine

import app.payplan.mobile.specs.NativePayPlanEngineSpec
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/** Registers [PayPlanEngineModule] with React Native. */
class PayPlanEnginePackage : BaseReactPackage() {
    override fun getModule(
        name: String,
        reactContext: ReactApplicationContext,
    ): NativeModule? = if (name == NativePayPlanEngineSpec.NAME) PayPlanEngineModule(reactContext) else null

    override fun getReactModuleInfoProvider(): ReactModuleInfoProvider =
        ReactModuleInfoProvider {
            mapOf(
                NativePayPlanEngineSpec.NAME to
                    ReactModuleInfo(
                        name = NativePayPlanEngineSpec.NAME,
                        className = PayPlanEngineModule::class.java.name,
                        canOverrideExistingModule = false,
                        needsEagerInit = false,
                        isCxxModule = false,
                        isTurboModule = true,
                    ),
            )
        }
}
