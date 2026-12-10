# PayPlan mobile (React Native)

The React Native (Community CLI) rebuild of the PayPlan Android app. Decisions: [ADR-0007](../docs/adr/0007-react-native-app.md) (React Native), [ADR-0008](../docs/adr/0008-repository-structure.md) (folders). Plan and setup: [docs/react-native-migration.md](../docs/react-native-migration.md).

```bash
make engine-aar          # once, from the repo root: builds the Go engine AAR
cd mobile
npm install
npm run android          # needs an emulator or a phone with USB debugging
npm test && npm run typecheck && npm run lint && npm run format:check
```

## Where things go

```
src/
  app/        navigation, startup (engine check, app lock), error screens
  features/   one folder per user flow: screens/ components/ hooks/
  domain/     shared plan logic and types; calls the engine, never does money math
  core/       adapters: engine/ store/ api/ and the native specs/
  ui/         theme and shared components
  i18n/       strings (English, Malayalam; Hindi later)
android/
  app/        Kotlin TurboModules (engine/, store/, later lock/ sms/ billing/)
  core-data/  encrypted database (Room + SQLCipher + Keystore key)
```

A screen talks only to its feature's hooks; hooks use `domain/` and `core/`; only `core/` touches native modules. `npm run lint` fails on a wrong import, and `__tests__/boundaries.test.ts` proves the rules.

Money rules: integer paise from the Go engine only; JavaScript never calculates money.
