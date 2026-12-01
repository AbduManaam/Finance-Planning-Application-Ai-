# ADR-0005: On-device database encryption

- Status: Accepted (2026-12-01)
- Covers: NFR-8 (encrypted database, keys in Android Keystore); ADR-0001 §2.1; threat T-3 (ADR-0002)

## Decision

- **Database:** Room on SQLCipher (`net.zetetic:sqlcipher-android`), file `payplan.db`. Every page is encrypted (AES-256); the file has no plain SQLite header.
- **Key:** a random 256-bit key from `SecureRandom`, generated on first open. It is encrypted with an AES-256-GCM key in the **Android Keystore** (alias `payplan_db_kek`, hardware-backed where available, never exportable), and only that encrypted form is stored, in `noBackupFilesDir/payplan.db.key` (format: version byte, IV length, IV, ciphertext). The raw key never touches storage.
- **Not bound to user authentication or to an unlocked device.** Bank SMS arrive and must be captured in the background, usually while the phone is locked (FR-27), and capture and alerts must survive app close and restart (NFR-16). A key that needs a fingerprint/PIN or an unlocked screen would break that, so the optional app lock (FR-3, M2.3) guards the UI instead.
- **Before the first unlock after a restart** the app's storage (and so the database and key file) is unavailable. PayPlan does not run or store anything then: SMS that arrive are captured after the first unlock by reading the SMS inbox (FR-78), which is already a durable queue kept by the system. Keeping parsed money data in device-encrypted storage before unlock was considered and rejected: it is weaker than credential-encrypted storage and needs a second key path (founder discussion, 2026-12-01).
- **Crash-safe key write:** the encrypted key is written to a temp file, `fsync`ed, then renamed over the key file, so a power loss cannot leave an empty key next to an encrypted database.
- **One database per process:** `PayPlanDatabase.getInstance()` (call off the main thread); screens, receivers and workers share it so Room's change tracking stays consistent.
- **Missing key + existing database** is treated as key loss (`DatabaseKeyUnavailable`), never as a first run.
- **Key loss is loud, not silent.** If the Keystore key is gone (e.g. data copied to another phone) the stored key cannot be decrypted and `DatabaseKeyUnavailable` is thrown. The app must offer restore from the end-to-end encrypted backup (ADR-0001), never quietly start an empty database.
- **Schemas:** Room schemas are exported to `android/core-data/schemas/` and committed; CI fails on uncommitted schema changes. Every later schema version needs a migration and a migration test.
- Android backup and device transfer already exclude all app data (M0 manifest rules), so neither the database nor the key file leaves the phone that way.

## Consequences

- Plus: a lost or stolen phone's files are unreadable without that phone's Keystore; no secret ships in the APK.
- Minus: SQLCipher adds roughly 3–4 MB per ABI (within NFR-4 with AAB splits); a factory-reset or Keystore wipe makes the local database unrecoverable except through backup.
