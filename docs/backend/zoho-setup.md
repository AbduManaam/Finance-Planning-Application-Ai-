# Zoho CPaaS India · Transactional email setup

**B09.5.2 · 22 December 2026 · Offline only**

The [adapter](../../backend/internal/platform/mailer/zoho.go) builds the production-format request and sends it to an in-process HTTP simulator. No setting can enable network submission. **B09.5.3 live testing is on HOLD** until separately authorised with the safeguards below. **Production is on HOLD** under the [provider evaluation](email-provider-evaluation.md). This guide does not authorise provisioning, DNS changes, purchases or sending mail.

## Run offline

Use development or testing with synthetic data. Start from [the example environment](../../.env.example). Supply the following process settings for Zoho simulation only.

| Variable | Value or constraint |
|---|---|
| `PAYPLAN_EMAIL_PROVIDER` | `zoho`. Omit for the existing local render-and-discard path. |
| `PAYPLAN_ZOHO_DC` | `IN` exactly |
| `PAYPLAN_ZOHO_API_URL` | Leave unset. Only `https://cpaas.zoho.in/v1.1/email` is accepted if specified. The destination is constant. |
| `PAYPLAN_ZOHO_API_KEY` | Generate a disposable synthetic value locally. Use 20–1024 printable ASCII characters, no spaces, prefix or header. The format check cannot verify ownership or scope. |
| `PAYPLAN_RESEND_API_KEY` | Unset. Mixed credentials fail validation. |
| `PAYPLAN_EMAIL_FROM_NAME` | `PayPlan` |
| `PAYPLAN_EMAIL_FROM_ADDRESS` | Proposed `accounts@auth-staging.payplan.in` |
| `PAYPLAN_EMAIL_VERIFIED_DOMAIN` | `auth-staging.payplan.in` exactly |
| `PAYPLAN_EMAIL_ACTION_ORIGIN` | `https://staging.payplan.in` exactly |
| `PAYPLAN_EMAIL_TRACKING_DISABLED` | `true` |
| `PAYPLAN_ZOHO_CONTENT_RETENTION_DISABLED` | `true` |
| `PAYPLAN_EMAIL_TIMEOUT` | Per attempt, default `3s`, range `250ms` through `5s` |

The two privacy flags model required settings offline. They cannot inspect or change the dashboard. The production API rejects Zoho even with production sender settings. Legacy Resend startup validation is preserved without attaching its sender. A failure never switches providers. Run `go test -count=1 -run TestZoho ./internal/platform/mailer` from `backend` without any real key or account.

## Account and Agent checklist for a separately approved sandbox

1. Obtain approval for external processing of synthetic data, including account administrator details, and confirm control of the proposed staging domain. Use an organisation-managed administrator with MFA. Start at [Zoho CPaaS India](https://cpaas.zoho.in/), verify the registered mobile number, complete the organisation profile and review the terms. For an existing Zoho identity confirm its hosting region first. Stop on any non-IN tenant, mismatched API host or unresolved region. Record redacted tenant evidence. [Account setup](https://www.zoho.com/cpaas/help/getting-started.html) and [data centres](https://www.zoho.com/cpaas/help/api/multiple-data-centers.html).
2. Choose **Configuration → Email**. Register the staging subdomain as described below. Under **Add Agent**, name the dedicated Agent `payplan-auth-sandbox`, select the staging domain and check **Create in sandbox mode**. Confirm the beaker symbol. Limit associations to this Agent and remove unintended default associations. Never use a default live Agent key. A [sandbox Agent](https://www.zoho.com/cpaas/help/agent-sandbox.html) processes data externally and suppresses delivery to recipients.
3. Complete Zoho's requested account review for the intended channel. Describe registration verification, password reset requests and security confirmations, expected volumes, transactional triggers, website and privacy notice. Confirm applicable limits, approval status and credits before any separately authorised controlled-inbox test. Never substitute a live Agent for an unavailable sandbox.

## Domain and DNS

1. Under **Domains → Add Domain**, enter `auth-staging.payplan.in` without a scheme or mailbox. Associate the sandbox Agent, add the domain and open its verification page. If onboarding already added the domain, use that record. Select the DNS provider or **Other**. Keep the production domain `auth.payplan.in` separate and unconfigured for this task.
2. Copy the exact **DKIM TXT** host and public value generated for this domain. In the `payplan.in` zone the relative name typically resembles `<selector>._domainkey.auth-staging`. Use the host format expected by the DNS console so the zone suffix appears once. Publish only the public DNS value.
3. Copy the generated **return-path CNAME** owner and target verbatim. Use DNS-only resolution, with no conflicting records at that owner. Zoho handles SPF on the return path. Avoid adding another SPF record, changing MX records or adding a tracking CNAME. The selector, public key and CNAME pair are tenant-specific. Never copy samples from another tenant. [Zoho domain verification](https://www.zoho.com/cpaas/help/domains.html).
4. Query the exact published names using `Resolve-DnsName -Type TXT <DKIM-FQDN>` and `Resolve-DnsName -Type CNAME <return-path-FQDN>`. Compare with Zoho and click **Verify**. Require both checks to pass. Confirm that the proposed sender is authorised for this Agent and that the organisation controls the mailbox.
5. Review TXT at `_dmarc.auth-staging.payplan.in` and the parent `_dmarc.payplan.in`. Preserve enforcement and inheritance. If absent, obtain DNS-owner approval for a policy before inbox testing. Strict SPF alignment may fail with a bounce subdomain. Require aligned DKIM and verify SPF, DKIM and DMARC results in the receiving server's raw headers during a later controlled test. [DMARC guidance](https://www.zoho.com/cpaas/help/dmarc-policy.html).

## Dashboard controls and credentials

- **Settings → Content retention**. Clear **Save content for all Agents**, save and reopen to verify. This is account-wide. Use an isolated organisation if another workload needs retention. Leave exports, message copies, templates with embedded secrets, webhooks and forwarding integrations off. [Content settings](https://www.zoho.com/cpaas/help/content-setting.html).
- **Agents → payplan-auth-sandbox → Email Tracking**. Turn off opens and clicks. Save and recheck both. The adapter also sets `track_opens` and `track_clicks` to false in each request. Later inspect raw MIME for tracking pixels and link rewriting. [Tracking settings](https://www.zoho.com/cpaas/help/email-tracking.html).
- **Agent settings → IP restriction → Add IPs**. Allow only dedicated India egress addresses. Confirm identity and verify the list. Restrict dashboard access, review suppressions, set low limits and alerts, and identify who can shut down the Agent. [Agent controls](https://www.zoho.com/cpaas/help/agents.html).
- **Agents → payplan-auth-sandbox → SMTP/API → API Setup → Agent key**. Only after approval, copy the sending key directly to an India-hosted secret manager. Keep the raw value separate from the `Zoho-enczapikey` prefix. Use no SMTP password, OAuth administration token or shared production credential. Limit access to an approved sandbox runner, inject at runtime, exclude headers and payloads from tracing and rotate by replacing the key, checking the replacement and revoking the old key. Do not use a real key with this offline build. [API authentication](https://www.zoho.com/cpaas/help/api/api-authentication.html).
- Retain only dated, redacted control evidence. A future live transport requires separate code approval, TLS certificate verification, an India-only egress allowlist, no proxies or redirects and a tested shutdown path. Disable sends, revoke credentials and block egress on any anomaly. Never reroute to Resend.

## Delivery semantics and release checks

The [post-commit delivery service](../../backend/internal/identity/email_delivery.go) checks committed, eligible actions. Verification expires after 24 hours and reset requests after 20 minutes. The confirmation uses the consumed event and contains no action token. Each submission uses one recipient, local HTML and text templates, and an opaque SHA-256 hex digest of the existing event kind and UUID key. Retries reuse exactly the same bytes and body `idempotency_key`. Zoho documents a 24-hour duplicate window. Verify its scope and behaviour on the IN tenant before relying on it. [Send Email](https://www.zoho.com/cpaas/help/api/email-sending.html) and [idempotency](https://www.zoho.com/cpaas/help/idempotency_key.html).

| Scenario | Behaviour and verification |
|---|---|
| Timeout, transport error, 408, 429 or transient 5xx | Up to three attempts within ten seconds or the earlier caller/action deadline. Backoff starts at 200 then 400 ms with up to 99 ms of event-specific jitter. Respect longer integer Retry-After delays up to two seconds. Stop for unsupported or longer delays. Check that a wait cannot cross expiry. |
| Quota, expired credits, invalid credentials, domain or policy rejection | Stop, investigate the account and limits, and retain only safe failure categories. Never retry with another provider. [Error codes](https://www.zoho.com/cpaas/help/api/email-api-error-codes.html). |
| Lost response followed by duplicate, malformed success or oversized reply | Acceptance remains unconfirmed. A duplicate block cannot prove the original outcome. Never mint a fresh key to retry the same event. A new authorised action after cooldown replaces the old link. No plaintext retry queue. A process restart can still lose an in-memory job. |
| Simulated HTTP 201 | Exercises parsing only. No DNS, TLS, provider acceptance, downstream delivery or inbox receipt was tested here. |
| Future real HTTP 201 | Require a request ID, overall OK and exactly one successful `EM_104` result. Confirm IN payload compatibility, duplicate suppression, throttling and ambiguous timeouts with synthetic data. Sandbox acceptance proves no mailbox delivery. |
| Future controlled inbox | Requires separate approval and a non-sandbox Agent. Verify receipt independently of API acceptance and receiving-MX acceptance. Inspect MIME, links, expiry, explicit POST confirmation, bounce handling and latency. Never use real customer data for these checks. |

**Production HOLD.** Even with content saving disabled, [processed email logs](https://www.zoho.com/cpaas/help/processed-emails.html) can retain recipient details and subjects for up to 60 days by default. Require a tested per-user purge within PayPlan's 30-day deletion commitment, including restored copies. Obtain binding India-only evidence for processing, queues, message samples, metadata, deduplication, backups, support access, subprocessors and abuse systems. Resolve recipient routing, disclosure, erasure, operational monitoring and restart safety under the [release gates](email-provider-evaluation.md#evidence-required-before-activation). The IN URL alone cannot establish residency.
