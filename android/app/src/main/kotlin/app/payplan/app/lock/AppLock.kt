package app.payplan.app.lock

import android.os.SystemClock
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The process-wide lock state. Whether the lock is used at all is the user's
 * choice in the profile; this only says whether it currently needs unlocking.
 */
@Singleton
class AppLock(
    private val policy: AppLockPolicy,
) : DefaultLifecycleObserver {
    @Inject
    constructor() : this(AppLockPolicy(SystemClock::elapsedRealtime))

    private val _locked = MutableStateFlow(policy.locked)
    val locked: StateFlow<Boolean> = _locked.asStateFlow()

    /** Call once from `Application.onCreate`: follows the whole app, not one screen. */
    fun install() {
        ProcessLifecycleOwner.get().lifecycle.addObserver(this)
    }

    override fun onStart(owner: LifecycleOwner) {
        policy.onForeground()
        _locked.value = policy.locked
    }

    override fun onStop(owner: LifecycleOwner) {
        policy.onBackground()
    }

    fun unlock() {
        policy.onUnlocked()
        _locked.value = false
    }
}
