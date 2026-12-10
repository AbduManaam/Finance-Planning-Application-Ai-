package app.payplan.mobile.lock

/**
 * When the app must ask for unlock (FR-3): at start, and after it has been in
 * the background for at least [graceMs]. Time comes from [elapsedMs], a clock
 * the user cannot change (`SystemClock.elapsedRealtime`), unlike the wall clock.
 *
 * The grace period must be above zero: on Android 8–9 the phone's PIN screen is
 * a separate activity, so asking for the PIN sends the app to the background
 * and would lock it again as soon as it returns.
 */
class AppLockPolicy(
    private val elapsedMs: () -> Long,
    private val graceMs: Long = DEFAULT_GRACE_MS,
) {
    init {
        require(graceMs > 0) { "a zero grace period re-locks after every PIN prompt" }
    }

    /** True until the user unlocks; a new process starts locked. */
    var locked: Boolean = true
        private set

    private var backgroundedAt: Long? = null

    fun onBackground() {
        backgroundedAt = elapsedMs()
    }

    fun onForeground() {
        val since = backgroundedAt ?: return
        backgroundedAt = null
        if (elapsedMs() - since >= graceMs) locked = true
    }

    fun onUnlocked() {
        locked = false
    }

    companion object {
        /** Long enough to switch to a UPI app and back without unlocking again. */
        const val DEFAULT_GRACE_MS = 60_000L
    }
}
