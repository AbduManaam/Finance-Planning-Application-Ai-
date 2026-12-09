# PayPlan mobile (React Native)

The React Native (Community CLI) rebuild of the PayPlan Android app. Decision: [ADR-0007](../docs/adr/0007-react-native-app.md). Plan, phases and setup: [docs/react-native-migration.md](../docs/react-native-migration.md).

```bash
make engine-aar          # once, from the repo root: builds the Go engine AAR
cd mobile
npm install
npm run android          # needs an emulator or a phone with USB debugging
npm test && npm run typecheck && npm run lint && npm run format:check
```

Money rules: integer paise from the Go engine only; JavaScript never calculates money (`src/engine`).
