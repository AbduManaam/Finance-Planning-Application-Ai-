# PayPlan

Android money planner for India: fixed costs first, then a split rule, goal planning with dates, spend tracking (manual, voice, bank SMS) and an assistant whose numbers all come from one money engine.

PayPlan never holds, moves or pays money, and gives no investment, tax or legal advice.

## Repository

| Path         | What                                                             |
|--------------|------------------------------------------------------------------|
| `engine/`    | Go money engine: pure, deterministic, integer paise              |
| `backend/`   | Go API (`/v1`, `/admin/v1`): auth, config, encrypted backup      |
| `android/`   | Kotlin + Jetpack Compose app (min SDK 26)                        |
| `admin-web/` | React + TypeScript admin panel (totals only, never money data)   |
| `website/`   | Official site: landing, /privacy, /terms, /delete-account (static) |
| `design/`    | Design tokens (`tokens.json`) and the generator for Android/web  |
| `docs/`      | SRS, app spec, ADRs, traceability, walkthrough notes             |

Start with [`CLAUDE.md`](CLAUDE.md) (project rules), [`docs/srs.md`](docs/srs.md) and [`docs/adr/`](docs/adr/).

## Local checks

```bash
make check          # Go (engine + backend), web, design tokens
make up             # Postgres 16 + Redis for local backend work
```

Android builds and tests run in GitHub Actions (`.github/workflows/ci.yml`); locally use Android Studio or `cd android && ./gradlew check`.
