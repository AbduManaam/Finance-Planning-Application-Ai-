# Phase 6 Android updates

Build Android with PAYPLAN_API_BASE_URL set to the HTTPS origin of the Phase 6 API. The operator dashboard URL may be different. The API must serve GET /v1/updates with a system-trusted certificate and application/json. Missing or rejected origins leave the build offline. No user identifier, credentials, SMS or rollout seed are sent. The build does not start or deploy the API.

## Operator controls

Use an English flag with an integer percentage from 0 to 100. Each installation stays in the same rollout bucket for a given key. A missing flag defaults to 100.

| Key | Controls |
| --- | --- |
| home_calendar | Calendar card and shortcut on Home |
| home_streak | Streak shortcut on Home |
| announcements | Plain text notices on Home |
| sms_parser_updates | Additional local SMS rules only |

Publish announcements with the same name across translations. Home shows one at a time, preferring the app language then English. Close hides that name, locale and revision on this installation. The API can increment revision when editing a draft, so a previously closed notice can reappear. No push notifications are sent.

Publish parser text as one literal rule per line. For example, use `HDFCBK|debit|charged` or `NEWBNK|credit|funds added`. Use six letters for the sender, debit or credit, and one to four English words. The first word must be 3–24 letters and subsequent words 2–24. Limit the whole feed to 32 rules. Invalid rule syntax disables extensions while independent flags and notices still apply. Rules are shared across languages. Verify with synthetic messages before rollout.

Built-in parsing takes priority. Only previously unrecognized formats with an amount, bank account digits and unambiguous direction qualify. Rules apply to new captures, catch-up and explicit history scans. They cannot grant SMS permission or rewrite past records on refresh. Set sms_parser_updates to 0 or withdraw the parser entry to stop future use.

## Refresh and recovery

Home reads local state first and checks for changes on mount, foreground and hourly while active. A successful snapshot is reused for one hour. An invalid response or connection failure preserves the last valid snapshot for up to seven days. An empty array withdraws all controls and returns to built-in defaults. Erasing local data also clears the snapshot, rollout seed and dismissals. Limits are 128 KiB, 256 entries and 600 characters per value.

Example public response for a test environment

```json
[
  {"kind":"flag","name":"home_streak","locale":"en","value":"0","revision":1},
  {"kind":"announcement","name":"maintenance","locale":"en","value":"Scheduled maintenance","revision":1},
  {"kind":"parser","name":"bank","locale":"en","value":"HDFCBK|debit|charged","revision":1}
]
```

Verify the Home streak shortcut disappears, closing the notice survives reopening, and a synthetic VM-HDFCBK message reading "INR 450 charged from A/C *1234" is recognized with tracking enabled. Withdraw the test entries and check again after refresh. Use only an isolated test app and test account.
