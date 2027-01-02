package app.payplan.mobile

import app.payplan.mobile.alerts.PayPlanAlertsModule
import app.payplan.mobile.auth.PayPlanAuthStorageModule
import app.payplan.mobile.engine.PayPlanEngineModule
import app.payplan.mobile.google.PayPlanGoogleSignInModule
import app.payplan.mobile.lock.PayPlanLockModule
import app.payplan.mobile.receipts.PayPlanReceiptModule
import app.payplan.mobile.scanpay.PayPlanScanPayModule
import app.payplan.mobile.share.PayPlanShareModule
import app.payplan.mobile.specs.NativePayPlanAlertsSpec
import app.payplan.mobile.specs.NativePayPlanAuthStorageSpec
import app.payplan.mobile.specs.NativePayPlanEngineSpec
import app.payplan.mobile.specs.NativePayPlanGoogleSignInSpec
import app.payplan.mobile.specs.NativePayPlanLockSpec
import app.payplan.mobile.specs.NativePayPlanReceiptSpec
import app.payplan.mobile.specs.NativePayPlanScanPaySpec
import app.payplan.mobile.specs.NativePayPlanShareSpec
import app.payplan.mobile.specs.NativePayPlanSmsSpec
import app.payplan.mobile.specs.NativePayPlanSpeechSpec
import app.payplan.mobile.specs.NativePayPlanStoreSpec
import app.payplan.mobile.specs.NativePayPlanUpdatesSpec
import app.payplan.mobile.specs.NativePayPlanWidgetSpec
import app.payplan.mobile.updates.PayPlanUpdatesModule
import app.payplan.mobile.sms.PayPlanSmsModule
import app.payplan.mobile.speech.PayPlanSpeechModule
import app.payplan.mobile.store.PayPlanStoreModule
import app.payplan.mobile.widget.PayPlanWidgetModule
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/** Registers the app's own TurboModules: the money engine, the encrypted store, the app lock, Google sign-in, bank SMS tracking, the assistant's voice, sharing a month, Scan & Pay and money alerts. */
class PayPlanPackage : BaseReactPackage() {
    override fun getModule(
        name: String,
        reactContext: ReactApplicationContext,
    ): NativeModule? =
        when (name) {
            NativePayPlanEngineSpec.NAME -> PayPlanEngineModule(reactContext)
            NativePayPlanStoreSpec.NAME -> PayPlanStoreModule(reactContext)
            NativePayPlanLockSpec.NAME -> PayPlanLockModule(reactContext)
            NativePayPlanGoogleSignInSpec.NAME -> PayPlanGoogleSignInModule(reactContext)
            NativePayPlanSmsSpec.NAME -> PayPlanSmsModule(reactContext)
            NativePayPlanSpeechSpec.NAME -> PayPlanSpeechModule(reactContext)
            NativePayPlanShareSpec.NAME -> PayPlanShareModule(reactContext)
            NativePayPlanAlertsSpec.NAME -> PayPlanAlertsModule(reactContext)
            NativePayPlanAuthStorageSpec.NAME -> PayPlanAuthStorageModule(reactContext)
            NativePayPlanScanPaySpec.NAME -> PayPlanScanPayModule(reactContext)
            NativePayPlanUpdatesSpec.NAME -> PayPlanUpdatesModule(reactContext)
            NativePayPlanWidgetSpec.NAME -> PayPlanWidgetModule(reactContext)
            NativePayPlanReceiptSpec.NAME -> PayPlanReceiptModule(reactContext)
            else -> null
        }

    override fun getReactModuleInfoProvider(): ReactModuleInfoProvider =
        ReactModuleInfoProvider {
            mapOf(
                NativePayPlanEngineSpec.NAME to PayPlanEngineModule::class.java.name,
                NativePayPlanStoreSpec.NAME to PayPlanStoreModule::class.java.name,
                NativePayPlanLockSpec.NAME to PayPlanLockModule::class.java.name,
                NativePayPlanGoogleSignInSpec.NAME to PayPlanGoogleSignInModule::class.java.name,
                NativePayPlanSmsSpec.NAME to PayPlanSmsModule::class.java.name,
                NativePayPlanSpeechSpec.NAME to PayPlanSpeechModule::class.java.name,
                NativePayPlanShareSpec.NAME to PayPlanShareModule::class.java.name,
                NativePayPlanAlertsSpec.NAME to PayPlanAlertsModule::class.java.name,
                NativePayPlanAuthStorageSpec.NAME to PayPlanAuthStorageModule::class.java.name,
                NativePayPlanScanPaySpec.NAME to PayPlanScanPayModule::class.java.name,
                NativePayPlanUpdatesSpec.NAME to PayPlanUpdatesModule::class.java.name,
                NativePayPlanWidgetSpec.NAME to PayPlanWidgetModule::class.java.name,
                NativePayPlanReceiptSpec.NAME to PayPlanReceiptModule::class.java.name,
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
