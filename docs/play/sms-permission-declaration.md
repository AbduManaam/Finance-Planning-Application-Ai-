# Google Play SMS permission declaration (draft)

Draft answers for the **Permissions Declaration Form** (Play Console → App content → Sensitive app permissions) for PayPlan's bank SMS tracking (M6, FR-27 to FR-31, FR-78, FR-83 to FR-85). Policy checked on 2026-12-10 against Google's [SMS and Call Log permissions](https://support.google.com/googleplay/android-developer/answer/10208820) and [Permissions Declaration Form](https://support.google.com/googleplay/android-developer/answer/9214102) help pages. Check both again just before submission; the policy changes.

## 1. Permissions we declare

| Permission | Why | Requirement |
| --- | --- | --- |
| `RECEIVE_SMS` | Read each new bank debit or credit SMS the moment it arrives, so the user can put the spend in a bucket and safe-to-spend updates within a second | FR-27, NFR-2, FR-83 |
| `READ_SMS` | Catch up on bank SMS that arrived while the phone was restarting or before the first unlock; read the current cycle's bank SMS once when the user turns tracking on | FR-78 |

We do **not** request `SEND_SMS`, `WRITE_SMS`, `RECEIVE_MMS`, `RECEIVE_WAP_PUSH` or any Call Log permission. Both permissions sit behind the user's choice: the app works fully without them (manual entry stays).

## 2. Core functionality and use case

**Use case to select:** *SMS-based money management* (Google's example: budget tracking). Eligible permissions for it: `READ_SMS`, `RECEIVE_MMS`, `RECEIVE_SMS`, `RECEIVE_WAP_PUSH`.

**Core functionality text (paste into the form):**

> PayPlan is a monthly money planner for India. It splits the user's income into Spend, Save and Invest buckets and shows how much they can safely spend each day. To keep that number correct, PayPlan reads the transaction SMS that the user's bank sends for every debit and credit, on the phone only. For each debit it asks which bucket the spend belongs to, with a "Don't track" option; a credit enters the plan only when the user chooses. Only SMS from known bank and UPI sender IDs are read; OTP and promotional messages are skipped. From each bank SMS the app keeps only the amount, the merchant or person, the date, the last 4 digits of the account and a hash of the message. SMS text never leaves the phone and is never uploaded, shared or sold. Without SMS access the user must type every spend by hand, which is the main reason budget apps stop being used.

**Store listing:** the full description must mention this feature prominently, for example:

> Track spends automatically from your bank SMS (optional). PayPlan reads bank transaction SMS on your phone to ask which bucket each spend belongs to. SMS text never leaves your phone.

## 3. Prominent disclosure (in the app, before the Android prompt)

Shown on its own screen during onboarding (skippable, Q-L) and from Settings → SMS tracking. The Android permission prompt opens only after the user taps **Allow SMS tracking**.

> **Track spends from bank SMS**
> PayPlan can read the transaction SMS your bank sends, on this phone, to add each spend to your plan.
> - Only SMS from banks and UPI apps are read. OTPs, personal and promotional messages are skipped.
> - From each bank SMS we keep only the amount, the shop or person, the date and the last 4 digits of the account.
> - SMS text never leaves your phone. It is not uploaded, backed up or shared.
> - Nothing enters your plan without your tap. You can say "Don't track" for any spend.
> - You can turn this off any time in Settings.
>
> [Allow SMS tracking]   [Not now]

Every string goes into `en.ts` and `ml.ts` (Malayalam). "Not now" leads to manual entry with no repeat prompt for 7 days (app-spec §5).

## 4. Video demonstration (required)

Upload unlisted to YouTube (preferred) or share an MP4 link. 60 to 90 seconds, recorded on a real phone with the release build:

1. Fresh install, onboarding up to the **Track spends from bank SMS** screen; pause on the disclosure text.
2. Tap **Allow SMS tracking**, then **Allow** on the Android prompt.
3. Send a test bank debit SMS (or use a real ₹10 UPI payment): the "₹10 at … — which bucket?" notification appears; pick Spend; Home safe-to-spend drops by ₹10.
4. Show a second debit and tap **Don't track**: nothing changes.
5. Show a credit SMS: the app asks "Income or not part of my plan?" and nothing changes until the user picks.
6. Settings → SMS tracking → turn off; show manual Add spend still works.

## 5. Reviewer instructions

> No login is needed. Install, choose a language, skip login ("Continue without account"), enter any income and fixed cost, pick a rule. On the "Track spends from bank SMS" screen tap Allow. Send an SMS to the test phone from a known bank sender ID, or make a small UPI payment, to see the bucket question. Settings → SMS tracking turns it off.

**Restricted content access:** select *All functionality is available without special access* (login is optional, FR-1).

## 6. Checks before submission

- [ ] `AndroidManifest.xml` has only `RECEIVE_SMS` and `READ_SMS` from the SMS group (no `SEND_SMS`).
- [ ] Network trace of the video build shows no SMS text (FR-29, NFR-11).
- [ ] Privacy policy §2 and the Data safety form say SMS are processed on the phone only (docs/legal/README.md table).
- [ ] Store description mentions SMS tracking.
- [ ] Disclosure screen in English and Malayalam matches §3.
- [ ] A release without SMS permissions is ready, in case review takes weeks: Google says review "may require up to several weeks", and the release shows "pending publication" meanwhile. Removing the permissions gives a normal review within hours.

## 7. Risks

- **"Core functionality" test.** Google grants the exception only when the feature is core and has no alternative. SMS tracking is optional in PayPlan (FR-27), which is the right privacy choice but may draw questions. The answer: budgeting is the core feature, SMS is how it stays accurate, and manual entry is a fallback, not an equal alternative. Approval is case by case.
- **If refused:** ship without SMS permissions (manual entry), appeal with a better video, and keep the parser for a later release. Statement upload (PDF/CSV) is the planned backup (app-spec §11 risk 3).
- **Submit early.** Upload the first SMS build to internal testing with the form well before the 25 Feb 2027 launch target.
