# ADR-0008: Repository and app folder structure

- Status: Accepted (2026-12-09, founder decision)
- Builds on: ADR-0001 (architecture), ADR-0007 (React Native app)

## Context

The React Native app is about to get its screens (migration phase 3 onward). Organising `mobile/src` by technical type (`screens/`, `hooks/`, `components/`) would spread every flow over many folders and make later work slower. The rest of the repository already separates core logic from adapters, but that was never written down as rules.

## Decision

One idea everywhere: core logic in the middle, adapters at the edges, and the UI or HTTP layer talks only to the logic. A light form of clean architecture: no use-case class or interface per action. PayPlan's real domain is the Go engine, so the apps never re-implement it.

### Repository

| Folder | Role | Rule |
|---|---|---|
| `engine/` | Pure money domain (Go) | No I/O, clock or maps in output order (CLAUDE.md). `mobile/` is its only adapter. Unchanged. |
| `backend/` | Go API, **package by feature** | `cmd/api` wires everything. Each feature (`internal/auth`, `backup`, `billing`, `remoteconfig`, `admin`) holds `handler.go` (HTTP only), `service.go` (logic), `store.go` (database behind a small interface). Shared plumbing goes in `internal/platform`. No generic `usecases/` or `repositories/` folders. |
| `mobile/` | React Native app | Layout below. |
| `admin-web/` | React admin | Same `app/ features/ core/ ui/` layout as `mobile/src` once it has screens. |
| `design/` | Tokens → generated theme per app | Never edit generated files. |
| `android/` | Frozen Kotlin app | Deleted at migration phase 5. |

### `mobile/src`

```
app/        navigation, startup (engine contract check, app lock), error screens
features/   one folder per user flow: screens/ components/ hooks/ (+ tests)
domain/     plan logic and types shared by several features; calls the engine
core/       adapters: engine/ store/ api/ and specs/ (TurboModule specs)
ui/         theme (from design tokens) and shared components
i18n/       strings, English and Malayalam (Hindi after launch)
```

Native code: `mobile/android/app` holds Kotlin TurboModules by area (`engine/`, `store/`, later `lock/`, `sms/`, `billing/`); `mobile/android/core-data` is the encrypted database.

### Import rules (enforced by ESLint, `eslint-plugin-boundaries`)

| From | May import |
|---|---|
| `app/` | everything below |
| `features/<x>/screens/` | its own feature's hooks and components, `ui/`, `i18n/` |
| `features/<x>/` (hooks, components) | its own feature, `domain/`, `core/`, `ui/`, `i18n/` |
| `domain/` | `core/` |
| `core/` | `core/` (only `core/` uses `core/specs/`) |
| `ui/` | `ui/`, `i18n/` |
| `i18n/` | nothing |

So a screen never calls a native module, the store or the engine directly; features never import each other; and the money rule (JavaScript never calculates money) has one place to look: `domain/`. Tests may import across boundaries. `mobile/__tests__/boundaries.test.ts` proves each rule with real imports, so a config change cannot silently switch the rules off.

## Consequences

- Plus: everything about one flow is in one folder; shared logic has an obvious home; wrong imports fail `npm run lint` in CI.
- Minus: a small amount of moving when something first becomes shared (from a feature to `domain/` or `ui/`).
- The MVP screens work builds directly into `features/`.
