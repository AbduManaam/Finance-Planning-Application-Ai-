# features/

One folder per user flow (`onboarding/`, `plan/`, `home/`, `goals/`, `settings/`, `lock/`, `auth/`), each with:

- `screens/` — what the user sees. Imports only its own feature's `hooks/` and `components/`, plus `ui/` and `i18n/`.
- `components/` — pieces used only by this feature's screens.
- `hooks/` — the feature's state and actions (the ViewModel). Calls `domain/` and `core/`. Tests sit next to each hook.

A feature never imports another feature: move shared code to `domain/` or `ui/`. ESLint enforces this (ADR-0008).
