# Kotlin → React Native test parity (migration phase 4)

Phase 4 is done when every Kotlin ViewModel test has a Jest equivalent (`docs/react-native-migration.md`). This table maps each Kotlin test in `android/app/src/test` to the React Native app on `main` as of 2026-12-10. Status comes from reading the RN code and tests, not from running the Kotlin suite against it.

- **Jest** — an RN Jest test checks the same behaviour.
- **Untested** — the RN app does it, but no Jest test checks it yet. Next step: write the test.
- **Missing** — the RN app does not do it yet. Next step: build it (and its test), or record that v1 drops it.

## App shell (`AppViewModelTest`, 23)

| Kotlin test | RN status |
|---|---|
| firstOpenAsksForTheLanguage | Changed by design: RN opens on sign-in, then language (`App.test`: fresh install opens on sign-in) |
| withNoAccountTheAppIsStillUsed, onboardingStartsWithoutAnAccount | Jest (`auth.test`: continuing without an account) |
| afterLoginOnboardingResumesAtTheStoredStep | Jest (`routes.test`, `App.test`: resumes at the saved step) |
| theAppLockAlsoCoversOnboarding, withTheAppLockOnNothingIsShownUntilUnlocked | Jest (`App.test`: lock on start covers the age step) |
| theLockReturnsAfterAMinuteInTheBackgroundNotBefore | Jest for the policy (`AppLockPolicyTest`, JVM) and re-lock (`App.test`) |
| withoutAScreenLockOnThePhoneTheUserIsNotShutOut | Jest (`settings.test`: switch explains, saves nothing) |
| turningTheLockOnDoesNotLockTheUserOutRightAway | Jest (`settings.test`: enable needs one successful unlock, which also unlocks) |
| withTheLockOffTheAppIsNeverLocked | Jest (`useAppLock.test`) |
| theFixedCostsStepHasItsScreen, theGoalsStepHasItsScreen | Jest (`routes.test`) |
| signingInAndOutOnlyChangesWhatSettingsOffers | Missing: Settings has no account row until real sign-in lands |
| firstOpenMarksALanguageAlreadySetInPhoneSettings, languageChangedInPhoneSettings…(2), storedLanguageIsShownWhenTheAppHasNone | Missing: RN does not read or set the Android per-app language |
| choosingALanguageShowsItAndStoresIt, changingTheLanguageInSettingsDoesNotBounceBack | Jest (`settings.test`) |
| quickTapsStoreTheLastChoice | Untested |
| lostDatabaseKeyShowsDataUnavailableNotAnEmptyApp, aPassingStorageFailureCanBeRetried | Jest (`App.test`: data unavailable, retry) |
| aFailedLanguageWriteIsShownNotACrash | Jest (`settings.test`: failed save is shown) |

## Login (`LoginViewModelTest`, 12)

| Kotlin test | RN status |
|---|---|
| anInvalidNumberIsExplainedAndNoCodeIsRequested, aValidNumberMovesToTheCodeStep | Jest (`auth.test`, `gateway.test`) |
| theSixthDigitSubmitsAndTheRightCodeSignsIn, onlyDigitsAreKeptInTheCode, changeNumberGoesBackToThePhoneStep | Untested |
| aWrongCodeClearsTheFieldAndShowsTriesLeft, theFifthWrongCodeShowsTheLockInMinutes, theLockCountsDown… | Missing: needs the real OTP backend (tries left, lock time) |
| aCodeAutoFilledDuringAResendIsSubmittedWhenTheResendEnds | Missing: no SMS auto-fill yet |
| aSuccessfulLoginSaysSoAndKeepsNothingTyped, aMissingLoginServiceIsExplained | Untested (`gateway.test` covers the unavailable gateway only) |
| aStorageFailureIsShownNotACrash | Missing until sign-in stores a session |

## Onboarding

| Kotlin test file | RN status |
|---|---|
| `AboutYouViewModelTest` (8) | Jest for saving an age, the under-18 block and skip (`onboarding.test`). Untested: coming back shows saved answers, save error clears |
| `IncomeViewModelTest` (13) | Jest for a salary in paise and shown problems. Untested: irregular minimum, minimum above estimate, Next needs an income, payer choice, edit keeps payer flag, double tap saves one, removing the edited income. Dropped in v1: plan mode (per-income plan question hidden, FR-9) |
| `FixedCostsViewModelTest` (20) | Jest for a preset and "none". Untested: Arjun ₹18,000, custom needs a name, due day outside the month, edit, double tap, remove while editing, failed save keeps input, engine refusal. Jest for the yearly cost's monthly set-aside line (₹12,000 a year → ₹1,000 a month, from the engine) |
| `GoalsViewModelTest` (21) | Untested: emergency fund ₹54,000 first, none without fixed costs, preset name, failed fund save offers it again. Jest for several goals with move up/down, saved ≤ target, and the emergency fund offered again after removing it. Untested: target month later than this month |
| `OnboardingFieldsTest` (1) | Untested |

## Plan and Home

| Kotlin test file | RN status |
|---|---|
| `RulesViewModelTest` (12) | Jest for every rule's amounts, the recommended rule, saving with Confirm, and the once-a-day refusal (store level). Untested: no income message, shortfall message, engine refusal, failed save, one card open at a time |
| `CustomRuleTest` (2) | Jest for the 100% total (`plan.test`). Untested: basis points and zero shares kept |
| `HomeViewModelTest` (4) | Jest for the "finish setup" list of skipped steps and its store updates (`plan.test`) |
| `RupeesTest` (6) | Jest (`money.test`) |
| `AppLockPolicyTest` (6) | Same JVM test, ported unchanged (`mobile/android/app`) |

## Next

1. Write the **Untested** ones as Jest tests, one feature at a time, after each MVP screens batch merges (the screens are still moving).
2. Decide with the founder which **Missing** items are v1: the Android per-app language. (The under-18 block, yearly set-aside line, several goals with ordering and the Home setup list are SRS Musts and are now built.) OTP lockout, SMS auto-fill and the account row come with the real sign-in.
