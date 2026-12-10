# Legal pages: how to publish and keep them true

`privacy-policy.md` and `terms-and-conditions.md` are written for the **v1 launch build** (SRS v2.2 §3) and for publishing as web pages: each has front matter (`title`, `slug`, `version`, `effective_date`) that a static site generator can use, and links between them are relative. Publish them at `[WEBSITE_URL]/privacy` and `[WEBSITE_URL]/terms`, and link both from Settings → About in the app and from the Play Console store listing.

These drafts are not legal advice. Have a lawyer practising Indian data protection law review them before launch.

## Placeholders

Filled on 2026-12-10 with the founder's details: operator and grievance officer Abdu Manam, address Airport Road, Idimuzhikkal, Malappuram, Kerala 673634, contact abdumanam.dev@gmail.com, courts at Malappuram. Still open: `[WEBSITE_URL]` (when the site has a domain) and `[EFFECTIVE_DATE]` (on publishing).

### Original placeholder list

| Placeholder | Meaning |
|---|---|
| `[OPERATOR_LEGAL_NAME]` | Registered name of the person or company that publishes the app (the Play developer account name should match) |
| `[OPERATOR_ADDRESS]` | Postal address for legal notices |
| `[CONTACT_EMAIL]` | Privacy, support and grievance email |
| `[GRIEVANCE_OFFICER_NAME]` | Named person who handles complaints (the founder, unless someone else is appointed) |
| `[JURISDICTION_CITY]` | City for courts, usually the operator's registered city |
| `[WEBSITE_URL]` | Official website, with `/delete-account` page (Play requires a web link for account deletion) |
| `[EFFECTIVE_DATE]` | Date the version goes live |

## Product commitments these pages make

The text promises the behaviour below. Each must be true in the shipped build, or the text must change first.

| Promise | Requirement | Status at 2026-12-10 |
|---|---|---|
| Works with no account | FR-1 | Built (RN onboarding) |
| Encrypted on-phone database, Keystore key, excluded from system backup | ADR-0005 | Built |
| App lock uses the phone's unlock | FR-3 | Native module built; screen pending |
| Google and phone OTP sign-in, hashed identifiers only | FR-1, ADR-0002 | Backend on `feat/FR-1-google-otp-auth`, not merged |
| SMS read on phone only, known senders, OTP/promo skipped, only 5 fields kept | FR-27–FR-31, FR-78, NFR-11 | Built (M6, PR 64) |
| End-to-end encrypted backup, server cannot read | ADR-0001 §3 | Not built. Confirm the restore-key design keeps the server unable to decrypt |
| Export CSV/PDF and account delete in Settings, deletion within 30 days | FR-5, NFR-13 | Not built |
| Web account-deletion page | Play User Data policy | Not built (website) |
| "Share usage statistics" switch in Settings | Privacy §3 | Not in SRS yet: add it, or remove the sentence |
| Crashlytics and FCM as named providers | app-spec §Tech stack | Not built. If dropped or replaced, update §4 |
| Setup has no under-18 option | Q-I | Built (age bands start at 18–24) |
| Retention periods (§6), 48-hour acknowledgement, 30-day resolution | Privacy §6, §9 | Operational: set up mailbox and admin data-request flow (FR-75) |
| 14-day offline entitlement grace | FR-98 | Not built |
| Pack 365 days then read-only; trial 30 days, once per Play account | FR-87–FR-96 | Not built |

When any row changes, update both pages, bump `version`, and add a CHANGELOG entry. Cloud AI (v2, FR-62) is not covered; add a section and the AI provider before it ships.

## Regulatory basis (checked 2026-12-10)

- **DPDP Act 2023 and DPDP Rules 2025** (notified November 2025, phased over 18 months, so most duties apply from about May 2027, after launch). The pages already meet the notice, consent withdrawal, rights, grievance, 1-year log retention and breach-notice duties so no rewrite is needed then.
- **IT Act 2000, s.43A and the SPDI Rules 2011** apply until the DPDP Act fully replaces them. Financial information is sensitive personal data: needs a published privacy policy, consent, reasonable security and a grievance officer who resolves within one month.
- **Consumer Protection Act 2019** for paid plans: refund and grievance contact.
- **Google Play:** privacy policy URL in the listing and in the app; Data safety form must match §2 and §4 of the privacy policy; account deletion in-app and on the web; READ_SMS/RECEIVE_SMS only under the "SMS-based money management" exception with the Permissions Declaration Form, a prominent in-app disclosure before the permission prompt, and no upload of non-financial SMS.

## Play Data safety form (draft answers)

| Data type | Collected (leaves phone) | Shared | Optional | Purpose |
|---|---|---|---|---|
| Phone number | Yes (to OTP provider; stored hashed) | No (service provider) | Yes | Account management |
| User IDs (account ID, Google ID hashed) | Yes | No | Yes | Account management |
| Financial info (budget, purchases) | Only as an encrypted backup the server cannot read; Play counts end-to-end encrypted data as not collected, but declare purchase history | No | Yes | App functionality |
| SMS | No (processed on device only) | No | Yes | App functionality |
| Photos | Only inside the encrypted backup | No | Yes | App functionality |
| Audio | No (phone's speech service) | No | Yes | App functionality |
| Crash logs, diagnostics | Yes | No (service provider) | No | Analytics |
| App interactions | Yes, no amounts | No | Yes, if the switch ships | Analytics |
| Device IDs (FCM token) | Yes | No | No | App functionality |

Data is encrypted in transit: yes. Users can request deletion: yes.
