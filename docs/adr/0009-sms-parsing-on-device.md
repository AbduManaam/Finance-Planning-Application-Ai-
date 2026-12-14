# ADR-0009: Bank SMS are parsed in Kotlin, and only answers change the plan

- Status: Accepted (2026-12-10)
- Builds on: ADR-0001 (architecture), ADR-0002 (threat model T-2), ADR-0005 (on-device encryption), ADR-0007 (React Native app)
- Requirements: FR-27–FR-35, FR-74, FR-78, FR-83–FR-85, NFR-6, NFR-8, NFR-11

## Context

M6 reads bank debit and credit SMS so that spends do not have to be typed. SMS hold personal text, OTPs and full account numbers. Google Play allows `READ_SMS`/`RECEIVE_SMS` only for declared uses ("SMS-based money management") with a prominent in-app disclosure. The app is React Native, but its encrypted database and receivers live in Kotlin, and a new SMS must be handled while the app is closed.

## Decision

1. **Parser in a pure Kotlin/JVM module** (`mobile/android/sms-parser`): no Android, no I/O, no clock. The receiver and the inbox catch-up call it in the same process and drop the text right after. JavaScript never sees SMS text; it reads parsed items through the store (`sms.*` methods).
2. **Rules are data** (`SmsRules`: DLT sender headers, keyword lists), so the server can ship updated rules later (FR-74) without an app release.
3. **Stored fields only**: direction, kind, amount in paise, shop or person, account last 4 digits, SMSC time and a SHA-256 hash of sender, SMSC time and body (FR-29). The hash is unique in `sms_transactions`, so the live receiver and the inbox catch-up never record one SMS twice (FR-78).
4. **Capture records, answers change**: capture never adds, edits or removes a spend. A spend is added (`track`), removed (`applyMatch` for a refund or reversal, `undo`), or settled as cash (`moveToWallet`) only by the user's tap, with two automatic exceptions: a failed or reversed payment cancelling a debit the user has not answered, and an ATM cash withdrawal moving to the Cash wallet (`wallet`) without touching Spend until cash spends occur (FR-35). Manual or voice non-cash spends within ±2 hours of a bank debit SMS for the same amount auto-merge bi-directionally without double counting (`FR-34`).
5. **No work before the first unlock**: the receivers are not direct-boot aware, so the database key is never needed while it is unavailable (ADR-0005, NFR-8); the boot receiver reads the inbox after unlock.
6. **Notifications are local** (FR-33, FR-85), in the app's language, with amounts hidden on the lock screen; a Sunday reminder (`sms_unsorted`) fires only when pending or unsorted items remain (`AlertReceiver`).

## Consequences

- The parser's corpus test runs on any JVM (CI: `:sms-parser:test`); accuracy work needs no device.
- Kotlin and the store share `sms_*` tables; JavaScript cannot bypass the answer rules.
- A partial refund cannot shrink the original spend (that would be money math outside the engine); it is offered as a credit for the user to place.
- Real-world accuracy (NFR-6) depends on collecting anonymised SMS from more banks; the current corpus is synthetic.
