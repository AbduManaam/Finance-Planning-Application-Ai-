# PayPlan transactional email setup

**Production hold.** [PayPlan security design](05-security-caching.md) calls for verification and reset metadata to remain in India. [Resend’s region guide](https://resend.com/docs/dashboard/domains/regions) says it stores account data, including metadata, logs and API records, in the US regardless of sending region. [Resend’s retention information](https://resend.com/security/gdpr) also covers sent email and logs. The provider processes the recipient and full message, including the private link. Keep real user traffic off until the residency, retention and provider disclosure questions are resolved. Changing the sending region cannot resolve this. Review [PayPlan’s privacy policy](../legal/privacy-policy.md) before rollout.

## Account and domain

1. Create or sign in to a PayPlan-controlled [Resend account](https://resend.com/signup), verify the owner email, enable two-factor authentication and select the correct team. Restrict access to messages, logs and API keys. Use separate staging and production keys. Do not use customer addresses while testing.
2. Confirm control of the `payplan.in` DNS zone. The hosts below are proposed PayPlan configuration, not evidence of ownership or deployment. In [Domains](https://resend.com/domains) choose **Add Domain** and add `auth-staging.payplan.in` for staging. Reserve `auth.payplan.in` for production after approval. Use a separate subdomain for marketing. Select a sending region deliberately and record it with the domain owner. Leave receiving disabled and use the default `send` return path.
3. In the DNS provider for `payplan.in` add the records generated for **that exact domain and region**. The table shows relative names for the production subdomain. Substitute `auth-staging` for `auth` on staging. If the DNS UI expects full names append `.payplan.in` once. If the subdomain is delegated to a separate zone, omit the zone suffix. Use Auto TTL unless the DNS operator requires another value.

| Record | Typical host in the parent zone | Value |
| --- | --- | --- |
| DKIM TXT | `resend._domainkey.auth` | Paste the entire generated public DKIM value from Resend. |
| Return-path MX | `send.auth` | Copy the displayed regional feedback hostname and priority, typically 10. Leave the root MX unchanged. |
| SPF TXT | `send.auth` | Copy the supplied SPF policy, typically `v=spf1 include:amazonses.com ~all`. Avoid multiple SPF policies at this name. |
| Optional DMARC TXT | `_dmarc.auth` | Check the parent policy first. If appropriate start monitoring with `v=DMARC1; p=none` and plan enforcement with the DNS owner. Never weaken an existing policy. |

Use the actual [domain records](https://resend.com/docs/api-reference/domains/get-domain) if Resend supplies a different type, hostname or an additional sending record. Use DNS-only mode for any required CNAME. Do not add inbound mail, open tracking or click tracking records. See [domain verification](https://resend.com/docs/dashboard/domains/introduction), [return path](https://resend.com/changelog/custom-return-path) and [DMARC](https://resend.com/docs/dashboard/domains/dmarc).

4. In Resend choose **Verify DNS Records** and wait for a verified domain with sending enabled. Check the public DNS answers against the dashboard. For example, for production use `Resolve-DnsName resend._domainkey.auth.payplan.in -Type TXT` and `Resolve-DnsName send.auth.payplan.in` with both `-Type MX` and `-Type TXT`. Resolve conflicts with the domain owner. Never replace an unrelated mail service’s records.
5. In the domain’s **Configuration** tab leave both **Open Tracking** and **Click Tracking** off. Disable them if already active. [Tracking is domain-wide](https://resend.com/docs/dashboard/domains/tracking). Verify before deploying and after any domain change. The deployment flag below records the operator check. It cannot reconfigure Resend or detect later drift. If either setting changes, suspend sending until corrected. PayPlan adds no tracking pixels or link wrappers.
6. In [API Keys](https://resend.com/api-keys) create `payplan-auth-staging` with **Sending access** restricted to the verified staging domain. After production approval repeat with `payplan-auth-production` restricted to its own domain. Save each secret directly in its environment’s secret manager at creation. Never paste it into source, a ticket, a test, a URL or mobile configuration. [Sending permissions](https://resend.com/docs/dashboard/api-keys/permissions) cannot read or edit domain settings. Keep full-access credentials out of the API process. Rotate by creating a replacement, deploying, testing with a controlled recipient and then revoking the old key.

## API environment

| Setting | Staging using `PAYPLAN_ENV=development` | Production after approval |
| --- | --- | --- |
| `PAYPLAN_EMAIL_PROVIDER` | `resend` | `resend` |
| `PAYPLAN_RESEND_API_KEY` | Inject staging secret | Inject production secret |
| `PAYPLAN_EMAIL_FROM_NAME` | `PayPlan` | `PayPlan` |
| `PAYPLAN_EMAIL_FROM_ADDRESS` | `accounts@auth-staging.payplan.in` | `accounts@auth.payplan.in` |
| `PAYPLAN_EMAIL_VERIFIED_DOMAIN` | `auth-staging.payplan.in` | `auth.payplan.in` |
| `PAYPLAN_EMAIL_TRACKING_DISABLED` | `true` after checking both switches | Same |
| `PAYPLAN_EMAIL_ACTION_ORIGIN` | `https://staging.payplan.in` | `https://payplan.in` |
| `PAYPLAN_EMAIL_TIMEOUT` | `3s` | `3s` |

The timeout applies per attempt, defaults to three seconds and accepts 250 ms to five seconds. Omit the provider for local development or automated tests without delivery. The production API requires configured delivery. Invalid settings fail startup without printing values. Migrations do not require mail credentials. Configuration validation checks syntax and allowlists only. It cannot establish domain ownership, key permissions or mailbox delivery. No B09.2 public route sends email.

## Delivery and validation

- Only call `SendAction` after issuance commits. It rechecks the active action in PostgreSQL before contacting the provider. `SendResetConfirmation` takes the committed, consumed password-reset row ID. Never persist rendered messages or tokens in logs, job payloads or analytics. No database lock is held across HTTP.
- Verify that the HTTPS origin and the `/verify-email` and `/reset-password` landing pages are deployed and controlled by PayPlan before enabling links. Tokens travel in `#token=…`. GET must have no account side effects. Future handlers must require an explicit POST. Exclude analytics and third-party scripts from these pages and clear the fragment after reading it.
- [Resend submissions](https://resend.com/docs/api-reference/emails/send-email) use the same body and [idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) for retries, scoped to message kind and database event UUID. Resend retains keys for 24 hours. PayPlan caps confirmations at 24 hours and action submissions at their original expiry. Timeouts, transient server errors, rate limits and concurrent key processing get at most three attempts. A retry delay above two seconds stops this call. Quota exhaustion and permanent rejection stop immediately. See [provider errors](https://resend.com/docs/api-reference/errors) and [usage limits](https://resend.com/docs/api-reference/rate-limit).
- A timeout can mean the provider accepted a request whose response was lost. Do not revoke a newer token or automatically issue another on timeout. A later user-authorised resend issues a fresh token through B09.1, invalidating its predecessor. Older messages already in transit may arrive with unusable links. Lost plaintext cannot be reconstructed. Do not use dashboard resend for authentication messages.

| Evidence | What to check |
| --- | --- |
| Isolated simulation | Go tests use synthetic events and a local transport. They exercise rendering, retries, duplicate suppression and rollback without contacting Resend. |
| Provider acceptance | After approval, use a synthetic event and [Resend’s test recipient](https://resend.com/docs/dashboard/emails/send-test-emails) `delivered@resend.dev`. Check the API success and message ID in Resend. This tests the provider path without proving a real mailbox received anything. |
| Confirmed inbox receipt | With approval, test a controlled mailbox. Inspect inbox and spam, sender, SPF/DKIM/DMARC results, both MIME parts, unmodified action host and fragment, lack of provider tracking pixels and a link-free confirmation. A provider delivery event alone cannot establish inbox placement. Never copy private links into evidence. |
