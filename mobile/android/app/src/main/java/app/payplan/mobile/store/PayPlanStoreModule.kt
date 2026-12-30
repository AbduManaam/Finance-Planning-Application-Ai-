package app.payplan.mobile.store

import androidx.room.InvalidationTracker
import app.payplan.core.data.db.DatabaseHolder
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.ledger.LocalCycleRepository
import app.payplan.core.data.ledger.LocalSpendRepository
import app.payplan.core.data.plan.LocalPlanInputsRepository
import app.payplan.core.data.plan.LocalPlanRepository
import app.payplan.core.data.profile.LocalProfileRepository
import app.payplan.core.data.receipts.LocalReceiptRepository
import app.payplan.core.data.scanpay.LocalScanPayments
import app.payplan.core.data.sms.LocalSmsInbox
import app.payplan.mobile.alerts.AlertScheduler
import app.payplan.mobile.alerts.AlertStore
import app.payplan.mobile.specs.NativePayPlanStoreSpec
import app.payplan.mobile.updates.UpdateStore
import app.payplan.mobile.widget.PayPlanWidgetProvider
import app.payplan.mobile.widget.WidgetPrefs
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.time.Clock
import java.time.ZoneId

/**
 * TurboModule over [PayPlanStore]. Native code owns the one database
 * instance (ADR-0005: one per process), so the later SMS receiver and workers
 * share it with the screens. Every call runs off the main and JS threads.
 */
class PayPlanStoreModule(
    context: ReactApplicationContext,
) : NativePayPlanStoreSpec(context) {
    private val appContext = context.applicationContext
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val access = Mutex()
    private val holder = DatabaseHolder(context)
    private val database = suspend { holder.get().also(::watch) }
    private val store =
        PayPlanStore(
            profile = LocalProfileRepository(database),
            inputs = LocalPlanInputsRepository(database),
            plans = LocalPlanRepository(database, Clock.systemDefaultZone()),
            spends = LocalSpendRepository(database, Clock.systemDefaultZone()),
            cycles = LocalCycleRepository(database, Clock.systemDefaultZone()),
            sms = LocalSmsInbox(database, Clock.systemDefaultZone()),
            scans = LocalScanPayments(database, Clock.systemDefaultZone()),
            receipts = LocalReceiptRepository(database, Clock.systemDefaultZone()),
            zone = ZoneId.systemDefault(),
            wipeAccount = {
                val alerts = AlertStore(appContext)
                val scheduled = alerts.schedule()
                if (scheduled.isNotEmpty()) {
                    AlertScheduler(appContext).replace(scheduled, emptyList())
                }
                alerts.clearAll()
                UpdateStore(appContext).clear()
                appContext.getSystemService(android.app.NotificationManager::class.java).cancelAll()
                for (dir in listOf(
                    File(appContext.filesDir, "receipts"),
                    File(appContext.cacheDir, "share"),
                    File(appContext.cacheDir, "receipt_capture"),
                )) {
                    check(!dir.exists() || dir.deleteRecursively())
                }
                WidgetPrefs.erase(appContext)
                PayPlanWidgetProvider.refreshAll(appContext)
                PayPlanDatabase.wipeAll(appContext)
                watchedDb = null
            },
        )

    @Volatile private var watchedDb: PayPlanDatabase? = null

    override fun call(
        method: String,
        request: String,
        promise: Promise,
    ) {
        scope.launch {
            val result = access.withLock { store.call(method, request) }
            promise.resolve(result)
        }
    }

    /** Tells JavaScript which area changed, whoever wrote it (screens, receivers, workers). */
    private fun watch(db: PayPlanDatabase) {
        if (watchedDb === db) return
        synchronized(this) {
            if (watchedDb === db) return
            db.invalidationTracker.addObserver(
                object : InvalidationTracker.Observer(PayPlanStore.AREAS.keys.toTypedArray()) {
                    override fun onInvalidated(tables: Set<String>) {
                        tables.mapNotNull(PayPlanStore.AREAS::get).toSet().forEach(::emitOnChanged)
                    }
                },
            )
            watchedDb = db
        }
    }

    override fun invalidate() {
        scope.cancel()
        super.invalidate()
    }
}
