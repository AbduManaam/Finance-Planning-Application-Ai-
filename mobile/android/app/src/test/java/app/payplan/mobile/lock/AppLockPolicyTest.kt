package app.payplan.mobile.lock

import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** FR-3: "with lock on, reopening the app asks for unlock". */
class AppLockPolicyTest {
    private var now = 1_000L
    private val policy = AppLockPolicy(elapsedMs = { now }, graceMs = 60_000L)

    @Test
    fun aNewProcessStartsLocked() {
        assertTrue(policy.locked)
    }

    @Test
    fun shortTripsAwayKeepItUnlocked() {
        policy.onUnlocked()
        policy.onBackground()
        now += 59_999
        policy.onForeground()
        assertFalse(policy.locked)
    }

    @Test
    fun aMinuteAwayLocksItAgain() {
        policy.onUnlocked()
        policy.onBackground()
        now += 60_000
        policy.onForeground()
        assertTrue(policy.locked)
    }

    @Test
    fun comingToTheForegroundWithoutLeavingChangesNothing() {
        policy.onUnlocked()
        now += 600_000
        policy.onForeground()
        assertFalse(policy.locked)
    }

    @Test
    fun eachTripIsTimedFromItsOwnStart() {
        policy.onUnlocked()
        policy.onBackground()
        now += 50_000
        policy.onForeground()
        now += 50_000 // in the app, not away
        policy.onBackground()
        now += 50_000
        policy.onForeground()
        assertFalse(policy.locked)
    }

    @Test
    fun aZeroGracePeriodIsRejected() {
        // It would re-lock every time the phone's PIN screen (a separate activity on Android 8–9) returns.
        assertThrows(IllegalArgumentException::class.java) { AppLockPolicy(elapsedMs = { 0 }, graceMs = 0) }
    }
}
