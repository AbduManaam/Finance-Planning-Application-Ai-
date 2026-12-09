package app.payplan.core.data.db

import android.database.SQLException
import app.payplan.core.data.security.DatabaseKeyUnavailable
import java.io.IOException

/**
 * True for failures of the phone's storage, which the user can be shown and
 * may retry: a lost or unreadable key, SQLCipher errors (a wrong key throws
 * `SQLiteNotADatabaseException`, a [SQLException]), a full disk. Anything else
 * is a programming error and must crash loudly.
 */
fun Throwable.isStorageFailure(): Boolean =
    this is DatabaseKeyUnavailable || this is SQLException || this is IOException
