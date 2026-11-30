# Changelog

All notable changes to PayPlan. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow SemVer.

## [Unreleased] — M0: foundations

### Added
- Monorepo layout: `engine/`, `backend/`, `android/`, `admin-web/`, `design/`, `docs/`.
- `CLAUDE.md` project rules; ADR-0001 architecture, ADR-0002 threat model, ADR-0003 money and rounding; `docs/traceability.md`.
- Design tokens (`design/tokens.json`) with a generator for the Android Material 3 theme and admin-web CSS variables.
- Engine: `Paise` money type with rupee flooring (foundation for M1).
- Backend: chi server with `/healthz`, env config, graceful shutdown, distroless container.
- Android: Compose app shell themed from tokens, English + Malayalam strings, application ID `in.payplan.app` in one place.
- Admin web: Vite + React + TypeScript strict shell.
- CI: Go (vet, golangci-lint with staticcheck + gosec, govulncheck, race tests), Android (Lint, detekt, ktlint, unit tests, release build with R8), web (ESLint, tsc, Vitest, npm audit), gitleaks, OSV-Scanner + Grype (pinned, checksum-verified; replace Trivy, whose releases were unavailable), token drift check; Dependabot; PR template; CODEOWNERS; pre-commit gitleaks.
- Local Postgres 16 + Redis via Docker Compose.

### Changed
- App named **PayPlan**; docs moved to `docs/` and updated with decisions D-1…D-6, Q-A…Q-D and review fixes C1–C13, T1–T4 (SRS v1.1, app spec v1.1).
- Go toolchain pinned to 1.27.4 (1.24 is end-of-life and OSV-Scanner flagged its stdlib advisories); golangci-lint v2.15.0.
- Goal-date check: a target month's own contribution does not count (Q-E, ADR-0003 §6).
- Backup is end-to-end encrypted; the server stores no money data (API and data model in app spec §7.4–7.5).
