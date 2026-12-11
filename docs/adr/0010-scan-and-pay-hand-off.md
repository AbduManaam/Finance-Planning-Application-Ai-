# ADR-0010: Scan & Pay reads the QR with Google's code scanner and hands the payment to the user's UPI app

- Status: Accepted (2026-12-10)
- Builds on: ADR-0002 (threat model), ADR-0005 (on-device encryption), ADR-0007 (React Native app), ADR-0008 (structure), ADR-0009 (SMS parsing)
- Requirements: FR-68, FR-69, FR-70, FR-88, FR-92, FR-101

## Context

Scan & Pay moved into v1 as a Plus feature (D-2, SRS v2.2). The user scans a shop's UPI QR, sees what the payment does to the plan, and pays. PayPlan must never pay, hold money or see the UPI PIN (FR-101). The app is React Native 0.88, which is newer than most camera libraries support, and camera access is one more permission to justify to Play and to users.

## Decision

1. **QR reading: Google code scanner** (`play-services-code-scanner`), called from a small TurboModule (`PayPlanScanPay`). The scanner UI runs inside Google Play services: PayPlan asks for **no camera permission**, never sees the camera feed, and gets back only the QR text. It does not depend on React Native's version. Play services fetches the scanner at install (`barcode_ui` meta-data).
2. **Hand-off: the standard UPI intent.** JavaScript builds a `upi://pay` link (`domain/scanpay/upi.ts`); Kotlin (`UpiHandOff`) refuses anything else before opening it, so the bridge cannot open other apps or pages. A QR that fixes the amount is passed on exactly as scanned, because merchant QRs can be signed; an open QR gets the typed amount and `cu=INR`. The chooser lets the user pick their UPI app. Of the UPI app's reply only the status (success, failure, submitted) is kept.
3. **The user, not the UPI app, says whether they paid.** UPI apps often return nothing. The hand-off is recorded first (`opened`); back in PayPlan the user answers "Yes, I paid" or "No". Only "Yes" adds a spend (source `scan`, dated the hand-off day). An unanswered hand-off waits in the Scan & Pay list.
4. **Bank SMS confirms (FR-70).** A normal debit SMS with the same amount, sent from 2 minutes before to 3 days after the hand-off, marks the oldest waiting payment `matched` and is recorded as tracked to that payment's spend, so it never asks "which bucket?" and is never counted twice. An SMS that came while the user was still in the UPI app is matched when they say they paid. Undoing the match keeps the spend (the user said they paid) and lets the SMS be sorted again. Removing the spend, or a failed or reversed payment SMS the user applies, cancels the payment.
5. **What is stored** (`scan_payments`, Room v11, encrypted): amount, payee name, bucket, status, the time of the hand-off and the linked spend and SMS ids. Never the QR text or the payee's UPI ID.
6. **Plus check: one place.** `core/entitlement` answers which plan the user is on. Until billing (M12) it is a stub that reports the 30-day trial (FR-87), so Scan & Pay is on; Free shows an upgrade prompt (FR-92). M12 replaces the stub with the server-verified entitlement (FR-97, FR-98).

## Consequences

- No camera permission, no camera library to keep in step with React Native. Phones without Google Play services cannot scan; the screen says so.
- The budget check is the engine's afford check on Spend left, as on Home; a payment from Save or Invest leaves today's amount unchanged, as for a typed spend.
- Matching is by amount and time, not by shop name: bank SMS name the payee in many different ways. Two waiting payments of the same amount are matched oldest first; the user can undo a wrong match.
- Without SMS tracking a payment stays "Waiting for bank SMS"; the spend still counts because the user said they paid.
- Some UPI apps decline intent payments to personal UPI IDs; the user then answers "No" and nothing is added. FR-69's acceptance still needs a check on real phones with GPay, PhonePe and Paytm.
