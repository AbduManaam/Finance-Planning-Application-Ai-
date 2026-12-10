# Google sign-in setup (FR-1, ADR-0006)

The app signs in with Android Credential Manager ("Sign in with Google"). Google only issues a token when the app's **package name and signing-key SHA-1** match an **Android** OAuth client in the same Google Cloud project as the **Web** client the app asks for.

- Google Cloud project: `payplan-517208`
- Web client ID (in `mobile/src/core/auth/google.ts`): `571474804601-a6m67pu2cdlo997v5g2cuaerfm8osab3.apps.googleusercontent.com`
- The Web client **secret** is for the backend only (M10). It must never be committed or put in the app.

## Android clients to register

Create one Android OAuth client per row (Google Cloud Console → APIs & Services → Credentials → Create credentials → OAuth client ID → Android).

| Build | Package name | SHA-1 |
|---|---|---|
| Preview (demo APK from CI) | `in.payplan.app.preview` | `6C:AB:44:1C:B9:34:76:B7:3D:1F:B3:74:DA:DD:41:B9:89:72:E4:78` |
| Debug (Metro, developers) | `in.payplan.app.rn` | `6C:AB:44:1C:B9:34:76:B7:3D:1F:B3:74:DA:DD:41:B9:89:72:E4:78` |
| Release (Google Play) | `in.payplan.app` | The **app signing key** SHA-1 from Play Console → Test and release → App integrity (added when the app is first uploaded) |

Debug and preview builds are signed with `mobile/android/app/debug.keystore` (password `android`), committed on purpose so the SHA-1 is the same on every machine and in CI. It is not a secret and never signs a store build.

The OAuth consent screen must be set up (app name PayPlan, support email, privacy policy URL from the website). While it is in "Testing", only the test users listed there can sign in.

## What the app does with the token

Release builds keep Google sign-in turned off until the backend verifies the ID token (M10, FR-97); a token the server has not checked never unlocks backup or paid plans. Debug and preview builds use real Google sign-in and keep the demo phone code (123456).

## Errors

- "There is no Google account on this phone": the phone has no Google account, or none allowed for this app.
- "Google sign-in didn't work": usually the package name or SHA-1 above is missing or wrong, the consent screen is in Testing and the account is not a test user, or Play services are out of date.
