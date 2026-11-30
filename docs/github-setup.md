# GitHub repository setup (one-time, by the owner)

These settings can only be changed by a repository admin in the GitHub web UI.

> **Note (2026-11-30):** on GitHub Free, rulesets on a private repository are saved but **not enforced**. Until the plan changes, the protection is the process: every change goes through a PR, nobody pushes or merges to `main` directly, and the founder merges only when every required check is green.

## 1. Protect `main`

Settings → Rules → Rulesets → **New branch ruleset**

| Setting | Value |
|---|---|
| Name | `main` |
| Enforcement status | Active |
| Target branches | Include default branch |
| Restrict deletions | ✅ |
| Block force pushes | ✅ |
| Require linear history | ✅ |
| Require a pull request before merging | ✅ — required approvals: 1 (0 while you are the only developer), dismiss stale approvals on new commits, require review from Code Owners, require conversation resolution |
| Allowed merge methods | Squash only |
| Require status checks to pass | ✅ — require branches to be up to date; add the checks below |

Required status checks (names appear after the first CI run on a PR):

- `Go (engine)`
- `Go (backend)`
- `Engine fuzz (short)`
- `Engine AAR (gomobile)`
- `Admin web`
- `Design tokens (contrast + drift)`
- `Android`
- `Secret scan (gitleaks)`
- `Vulnerability scan (OSV-Scanner + Grype)`

Leave the bypass list empty (or add only yourself, for emergencies).

## 2. Merge settings

Settings → General → Pull Requests: allow **squash merging** only; enable "Automatically delete head branches".

## 3. Security

Settings → Code security: enable **Dependabot alerts**, **Dependabot security updates**, and **Secret scanning + push protection** (if available on your plan).

## 4. Actions

Settings → Actions → General → Workflow permissions: **Read repository contents** (the workflows ask for nothing more).
