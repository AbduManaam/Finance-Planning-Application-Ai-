package app.payplan.mobile

import android.annotation.SuppressLint
import android.content.SharedPreferences

/** An erase must report a failed disk write. KTX edit(commit = true) discards the result. */
@SuppressLint("UseKtx")
internal fun SharedPreferences.clearAndCheckCommit() {
    check(edit().clear().commit()) { "Could not clear stored preferences" }
}
