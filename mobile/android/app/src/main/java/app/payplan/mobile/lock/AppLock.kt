package app.payplan.mobile.lock

import android.os.SystemClock
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * The process-wide lock state (FR-3). It follows the whole app, not one
 * screen: [install] watches the process going to the background and back.
 * Whether the lock is turned on lives in the profile; JavaScript combines the
 * two, so this only says whether an unlock is due.
 */
object AppLock {
    private val policy = AppLockPolicy(elapsedMs = SystemClock::elapsedRealtime)
    private val state = MutableStateFlow(policy.locked)

    /** True while the user must unlock before seeing any money data. */
    val locked: StateFlow<Boolean> = state.asStateFlow()

    /** Call once from `Application.onCreate`, on the main thread. */
    fun install() {
        ProcessLifecycleOwner.get().lifecycle.addObserver(
            object : DefaultLifecycleObserver {
                override fun onStart(owner: LifecycleOwner) = update(policy::onForeground)

                override fun onStop(owner: LifecycleOwner) = update(policy::onBackground)
            },
        )
    }

    /** After the phone's own unlock prompt succeeded. */
    fun unlock() = update(policy::onUnlocked)

    @Synchronized
    private fun update(event: () -> Unit) {
        event()
        state.value = policy.locked
    }
}
