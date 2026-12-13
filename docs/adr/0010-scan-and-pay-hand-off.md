# ADR-0010: Scan & Pay reads the QR on-device with CameraX + ML Kit and hands the payment to the user's UPI app

- Status: Accepted (2026-12-10; updated 2026-12-13)
- Builds on: ADR-0002 (threat model), ADR-0005 (on-device encryption), ADR-0007 (React Native app), ADR-0008 (structure), ADR-0009 (SMS parsing)
- Requirements: FR-68, FR-69, FR-70, FR-88, FR-92, FR-101

## Context

Scan & Pay moved into v1 as a Plus feature (D-2, SRS v2.2). The user scans a shop's UPI QR, sees what the payment does to the plan, and pays. PayPlan must never pay, hold money or see the UPI PIN (FR-101).

The initial M14 implementation tried Google Play services' unbundled `play-services-code-scanner` (`barcode_ui`) so PayPlan would not ask for `CAMERA` permission. On real sideloaded preview phones this proved brittle: Android App Settings showed no camera toggle, no in-app camera view opened, and Play services' dynamic module download/UI thread call crashed (`PayPlan keeps stopping`) or stayed unavailable when `barcode_ui` was missing.

## Decision

1. **QR reading: on-device CameraX + bundled ML Kit** (`camera-core`, `camera-camera2`, `camera-lifecycle`, `camera-view` + `com.google.mlkit:barcode-scanning`), hosted in a non-exported native `QrScannerActivity` launched by the `PayPlanScanPay` TurboModule.
   - Requests standard OS `android.permission.CAMERA` permission in JavaScript (`PermissionsAndroid`) before launching the scanner, and exposes an "Open phone settings" action if declined, so Android Settings lists Camera cleanly for PayPlan.
   - Uses a pure Kotlin native `Activity` instead of a React Native third-party camera library so there is zero dependency on RN 0.88 native view compatibility, while keeping all camera frames in memory on-device (never stored or uploaded) and returning only the scanned QR text.
   - Replaces unbundled Play services `barcode_ui` so sideloaded preview and release APKs work offline out of the box.
   - Supports choosing a QR screenshot or photo from the phone gallery via Android's permission-free Photo Picker / Document Picker (`QrPickerIntent` + `QrImageScanner`), decoded on-device with the same ML Kit QR reader (both directly on the Scan & Pay screen without camera permission, and from inside `QrScannerActivity`).
2. **Hand-off: the standard UPI intent.** JavaScript builds a `upi://pay` link (`domain/scanpay/upi.ts`); Kotlin (`UpiHandOff`) refuses anything else before opening it, so the bridge cannot open other apps or pages. A QR that fixes the amount is passed on exactly as scanned, because merchant QRs can be signed; an open QR gets the typed amount and `cu=INR`. The chooser lets the user pick their UPI app. Of the UPI app's reply only the status (success, failure, submitted) is kept.
3. **The user, not the UPI app, says whether they paid.** UPI apps often return nothing. The hand-off is recorded first (`opened`); back in PayPlan the user answers "Yes, I paid" or "No". Only "Yes" adds a spend (source `scan`, dated the hand-off day). An unanswered hand-off waits in the Scan & Pay list.
4. **Bank SMS confirms (FR-70).** A normal debit SMS with the same amount, sent from 2 minutes before to 3 days after the hand-off, marks the oldest waiting payment `matched` and is recorded as tracked to that payment's spend, so it never asks "which bucket?" and is never counted twice. An SMS that came while the user was still in the UPI app is matched when they say they paid. Undoing the match keeps the spend (the user said they paid) and lets the SMS be sorted again. Removing the spend, or a failed or reversed payment SMS the user applies, cancels the payment.
5. **What is stored** (`scan_payments`, Room v11, encrypted): amount, payee name, bucket, status, the time of the hand-off and the linked spend and SMS ids. Never the QR text or the payee's UPI ID.
6. **Plus check: one place.** `core/entitlement` answers which plan the user is on. Until billing (M12) it is a stub that reports the 30-day trial (FR-87), so Scan & Pay is on; Free shows an upgrade prompt (FR-92). M12 replaces the stub with the server-verified entitlement (FR-97, FR-98).

## Consequences

- Standard `CAMERA` permission appears in Android App Settings and is requested only when the user taps **Scan a UPI QR**. If denied, Scan & Pay shows a clear message and an **Open phone settings** button.
- Bundled ML Kit slightly increases APK size compared to an external Play services module, in exchange for reliable offline scanning on all Android phones without third-party RN camera bridge churn.
- The budget check is the engine's afford check on Spend left, as on Home; a payment from Save or Invest leaves today's amount unchanged, as for a typed spend.
- Matching is by amount and time, not by shop name: bank SMS name the payee in many different ways. Two waiting payments of the same amount are matched oldest first; the user can undo a wrong match.
- Without SMS tracking a payment stays "Waiting for bank SMS"; the spend still counts because the user said they paid.
- Some UPI apps decline intent payments to personal UPI IDs; the user then answers "No" and nothing is added. FR-69's acceptance still needs a check on real phones with GPay, PhonePe and Paytm.
