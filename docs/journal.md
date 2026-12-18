# PayPlan engineering journal

The story of how PayPlan is built: phases, decisions, problems and how they were solved. One entry per phase; newest at the bottom. Each problem is written as **symptom → cause → how it was detected → fix → lesson**.

Team: Abdu Manam (founder, product owner, Go backend) with Claude Code as development assistant. Working rule: every change goes through a PR with green CI; the founder merges.

---

## Phase 0 — Spec review (2026-11-30)

**Goal:** turn the product kit (SRS, app spec, walkthroughs, build prompt) into a buildable plan before writing code.

**What happened:** every engine number in the docs was re-simulated by hand. Most matched; several did not.

**Key findings and decisions**
- **Undefined bucket kinds broke a claim.** The docs said "no standard rule reaches Manali by Jun 2027 (best 70·15·15)". Whether that is true depends on which buckets count as savings, which was never defined. Founder defined bucket kinds per rule (Q-A); the correct claim became "best is 60·20·20 at ₹12,800, still short of ₹13,430".
- **Rounded percentages lose money.** The suggested custom split "58·15·27" is a rounding of 57.67·15·27.33; applied literally it misses the goal by ₹90/month. Decision: goal-fix splits are stored as exact amounts.
- **Two formulas for the same thing.** The spec's mid-month example and the fixture used different formulas and rounding. Decision: the fixture's prorated formula, floored to the rupee (ADR-0003).
- **Architecture contradiction.** One document said "encrypted backup", another had full money tables on the server. Decision (Q-B): end-to-end encrypted backup; the server never holds readable money data (ADR-0001).
- **A hidden ambiguity:** does a "Jun 2027" target count June's own contribution? It changes which suggestion appears. Decision (Q-E): no, money must be ready before June starts (ADR-0003 §6).
- **Platform traps:** Android 8–9 lack TLS 1.3 (allow strong TLS 1.2 there); `in.payplan.app` cannot be a Kotlin package because `in` is a keyword (code uses `app.payplan`, the store ID stays `in.payplan.app`).

**Lesson:** re-derive every number in a spec before coding. Contradictions are cheapest to fix on paper.

---

## Phase 1 — M0 foundations (PR #1, v0.1.0)

**Goal:** monorepo, docs, CI and security gates, buildable stubs for engine, backend, Android and admin web.

**Decisions:** one CI workflow with Go, Android, web, design-token, secret and vulnerability jobs; design tokens in one JSON file generated into Kotlin and CSS, with a WCAG contrast check; float and `time.Now` banned in the engine by lint.

**Problems**
1. **No Android SDK in the dev container.** `dl.google.com` is blocked, so Android cannot be built locally. *Fix:* build Android only in GitHub Actions; run the ktlint and detekt CLIs locally on the Kotlin sources. *Lesson:* know what your environment can verify and push the rest to CI early.
2. **A lint rule that silently did nothing.** *Detected* by writing a probe file that should fail (a `float64` in the engine) and seeing which rules fired. The exclusion path was relative to the wrong directory. *Lesson:* test your guards; a rule nobody saw fail may not work.
3. **gitleaks failed in CI:** `Resource not accessible by integration` (HTTP 403). *Cause:* the action lists PR commits and needs `pull-requests: read`. *Fix:* grant exactly that permission to that one job.
4. **Trivy disappeared.** The pinned action tag and every release download returned 404. *Decision (founder):* replace it with OSV-Scanner (dependencies) and Grype (container image), downloaded at pinned versions and verified against published SHA-256 checksums.
5. **OSV-Scanner's first run failed with ~40 standard-library advisories.** *Cause:* Go 1.24 was end-of-life. govulncheck had passed because it only reports vulnerable code you actually call. *Fix:* Go 1.27.4. *Lesson:* two scanners with different philosophies catch different things.

---

## Phase 2 — M1 money engine (PR #2, v0.2.0)

**Goal:** one pure Go engine that computes every number in the app, proven by the founder's fixtures.

**Design:** money is `int64` paise; percentages are basis points (1% = 100); products that could overflow use `math/big`; the engine never reads the clock. Android talks to it through one JSON entry point, `Call(method, json)`, because gomobile only binds simple types (ADR-0004). 17 golden request/response files pin that contract.

**Problems**
1. **Property tests "failed" twice.** *Cause:* the random generator created impossible states (Spend left larger than all of "to plan"), and the engine correctly rejected them. *Fix:* constrain the generator to realistic states. *Lesson:* when a property test fails, first ask whether the input is realistic.
2. **Are the tests actually strong?** *Detected by a mutation check:* the daily rounding was broken on purpose and three fixtures failed. *Lesson:* a test suite you have never seen fail proves little.
3. **Self-review: the goal-check custom split could not be used later.** It produced exact amounts but `Split` and `Replan` only accepted percentage rules. *Fix:* exact-amount rules (`CustomAmounts`); Invest and Save fixed, Spend gets the rest.
4. **gomobile CI job: `yes: standard output: Broken pipe`.** *Cause:* `yes | sdkmanager` under `set -o pipefail`; `yes` is killed by SIGPIPE when sdkmanager stops reading, and pipefail reports it as failure. *Fix:* accept licences in a step that tolerates SIGPIPE.

---

## Phase 3 — Supply-chain hardening (PR #3)

**Goal:** pin every GitHub Action to a commit SHA and lock Android dependency versions.

**Problems**
1. **Lockfile generation failed with "cannot choose between the following variants".** *Cause:* resolving AGP's internal configurations at the artifact level. *Fix:* resolve the dependency graph only (`incoming.resolutionResult.root`), and lock only the classpaths that ship or run tests.
2. **The Android SDK is unavailable locally, so lockfiles cannot be generated here.** *Fix:* a CI workflow generates them and prints the diff into the job log; the diff is applied from the log. Later it became a permanent manual "Gradle lockfiles" workflow.

---

## Phase 4 — Process lessons from merging

1. **Stacked PRs and squash merges.** After a base PR was squash-merged, the next PR showed a conflict. *Cause:* squash merge creates a new commit; the stacked branch still has the original commits. *Fix:* merge `main` into the branch and prove the files are unchanged by comparing tree hashes before and after.
2. **Tag push refused (HTTP 403).** The cloud session's git proxy blocks tag pushes. *Fix:* the founder creates release tags through GitHub Releases.
3. **Branch protection is not enforced on GitHub Free private repos.** *Fix:* the process is the protection: PRs only, merge only when all checks are green.

---

## Phase 5 — Dependabot triage and the AGP 9 toolchain (PRs #15, #16)

**Problems**
1. **Three Dependabot PRs each failed alone.** AGP 9 needs Gradle ≥ 9.6, AGP 8 breaks on Gradle ≥ 9.6, and new Compose needs AGP ≥ 9.1. *Fix:* upgrade them together in one PR; Dependabot now groups the Android toolchain.
2. **TypeScript 7 PR failed `npm ci` (ERESOLVE).** *Cause:* `typescript-eslint` supports TypeScript < 6.1 only. *Fix:* close it and tell Dependabot to ignore TypeScript ≥ 6.1 for now; `--force` was rejected because it hides the conflict.
3. **Compose needed `compileSdk` 37.1, not 37.** *Detected* from AAR metadata errors in the Android job. *Fix:* AGP 9's `compileSdk { release(37) { minorApiLevel = 1 } }`.
4. **Stale lockfile entries.** *Cause:* `--write-locks` keeps entries for configurations that no longer exist. *Fix:* regenerate lockfiles from scratch.
5. **Trust but verify.** Every new action SHA was checked against its release tag with `git ls-remote`, and every Gradle distribution checksum by downloading and hashing it.

---

## Phase 6 — M2.1 engine on Android (PR #17)

**Goal:** run the Go engine inside the Android app and prove it gives identical answers on a device.

**Design:** the AAR is installed into a project-local Maven repository (a library module cannot depend on a raw `.aar`); a Kotlin `PayPlanEngine` wraps the JSON contract; an emulator job replays all 17 golden files.

**Problems**
1. **The emulator never booted:** `adb: device 'emulator-5554' not found` until timeout. *Detected* by scrolling past the timeout to the emulator's own `FATAL` line: "Not enough space to create userdata partition". *Fix:* free disk on the runner and give the AVD a 2 GB data partition. *Lesson:* a timeout is an effect; the cause is logged earlier.
2. **A green job that proved nothing.** The device-test job passed but the log named no tests. *Fix:* a CI step that reads the JUnit XML, prints every passing test and fails if zero ran.
3. **"Not a valid Kotlin file".** *Cause:* `golden/*.json` inside a KDoc comment: `/*` opens a nested comment in Kotlin.

---

## Phase 7 — M2.2 encrypted database (PR #20)

**Goal:** money data on the phone is unreadable without that phone (NFR-8).

**Design (ADR-0005):** Room on SQLCipher; a random 256-bit database key encrypted by an Android Keystore AES-GCM key; only the encrypted key is stored. Key loss raises `DatabaseKeyUnavailable`, never a silent empty database.

**Decisions with the founder**
- The key works while the phone is locked, because bank SMS arrive in the background (FR-27).
- Before the first unlock after a restart, storage is unavailable. The founder proposed queueing SMS; the chosen design is **catch-up from the SMS inbox after unlock** (FR-78), because the inbox is already a durable queue and storing money data in pre-unlock storage is weaker.

**Problems**
1. **Schema check failed on purpose.** Room generates the schema at build time and the build only runs in CI. The CI check fails on uncommitted schema changes and prints the file, which is then committed. *Lesson:* make drift loud.
2. **Self-review found four real bugs:** (a) a missing key file with an existing database silently created a new key; (b) the key file was renamed into place without `fsync`, so a power loss could leave an empty key; (c) unchecked Keystore exceptions on some phones would crash the app; (d) every `open()` created a separate database instance. All fixed with tests. *Lesson:* "atomic" (rename) is not "durable" (fsync); and look for code that fills a missing value with a fresh one while something else still depends on the old value.

---

## Phase 8 — M2.3a app shell and language (FR-4)

**Goal:** a real app structure (dependency injection, navigation) and the first user choice: the app's language.

**Design**
- **Hilt only in `app`.** `core-data` stays plain Kotlin; the app's Hilt module builds its classes. Libraries without a DI framework are easier to test and reuse.
- **State-driven top level.** One `AppViewModel` watches the profile: no profile → language screen; profile → main screens; lost key → "data unavailable". No navigation events to get lost on rotation.
- **Two places hold the language:** the encrypted profile and Android's per-app language (which the user can also change in phone settings on Android 13+). The rule: the screen language changes first and the profile follows; on start, a language set in phone settings wins, and an empty app language is filled from the profile.

**Problems**
1. **A race found while designing, caught by a test.** Saving the profile first and then switching the screen language lets the profile observer see "profile = Malayalam, screen = English", decide the phone settings changed, and write English back. *Fix:* switch the screen language first. *Detection:* `changingTheLanguageInSettingsDoesNotBounceBack` counts profile writes; the wrong order makes two. *Lesson:* when two stores hold one value, decide which one leads and write it first.
2. **Self-review found three real bugs** (`/code-review`, before CI):
   - (a) Any database error other than a lost key, such as a wrong key, a corrupt file or a full disk, was rethrown on the main thread. That would crash the app on every start. A failed language write crashed it the same way.
   - (b) A temporary Keystore failure showed a final "key is gone" screen with no way out.
   - (c) A language changed in phone settings while the app was alive was never stored. The screen is recreated, but the profile doesn't change, so it never emits and the sync never runs.
   - *Fixes:*
     - Storage failures (`DatabaseKeyUnavailable`, `SQLException` including SQLCipher's `SQLiteNotADatabaseException`, `IOException`) become a "data unavailable" screen with **Try again**. Other exceptions still crash, because they are bugs.
     - The sync also runs every time the screen is created.
     - Language writes are serialised with a `Mutex`, so quick taps are stored in tap order.
   - *How to find this class of bug yourself:* for every `catch`, ask what it *doesn't* catch and where that goes. For every "react when X changes", ask which ways X can change without the thing you observe emitting.
   - *Prevention:* each case has a unit test (`aPassingStorageFailureCanBeRetried`, `aFailedLanguageWriteIsShownNotACrash`, `languageChangedInPhoneSettingsWhileTheAppRunsUpdatesTheProfile`, `quickTapsStoreTheLastChoice`).
3. **A test that asserted the wrong thing** (CI, Android job: `quickTapsStoreTheLastChoice` failed).
   - *Symptom:* the final state was correct, but the test expected exactly 2 profile writes and got 3.
   - *Cause:* the two tap writes run one after another. In between, the profile emits the first tap's language, the sync sees it differs from the screen and queues one more (harmless) write.
   - *Fix:* test the real guarantee. The order of landed writes is recorded, and the older tap must never land after the newer one. That check fails without the `Mutex` and passes with it.
   - *Lesson:* assert the behaviour the user cares about, not an implementation detail such as a call count, unless the count *is* the behaviour (as in the bounce-back test, where a second write means the bug).

---

## Phase 9 — M2.3b login with a fake backend (FR-1)

**Goal:** phone + OTP login, with the FR-1 lockout (5 wrong codes → 15 minutes per number), before the server exists.

**Design**
- **The rule lives in one place:** `Login` (core-data) is plain Kotlin with three interfaces (`AuthRepository`, `LoginAttemptStore`, `SessionStore`) and an injected `Clock`. JVM tests drive the clock, for example "14:59 later still locked, 15:00 later a fresh count", without waiting 15 minutes.
- **The lock is stored in the encrypted database** (founder decision), so killing the app does not reset it. It is per number, as in ADR-0002 T-4.
- **The client lock is a convenience, not security.** The user can move the phone's clock forward. The real boundary is the server's lock in M10. Writing that down stops a future reader from trusting the client lock.
- **Login does not navigate.** A successful code stores a session; `AppViewModel` sees the session and shows Home. This is the same state-driven pattern as the language step.
- **First schema change (v1 → v2).** It only adds tables, so Room's `AutoMigration` generates the SQL; the device test opens a v1 database with a profile row on SQLCipher, migrates, and checks the row survived.
- **Not done here, on purpose:** SMS Retriever auto-fill and a resend cooldown both depend on the real SMS provider (MSG91 message format, server throttle), so they come with M10.
- **Founder decision Q-G:** after "phone default" in Android settings, the saved language is restored (SRS §8).

**Problems**
1. **The same comment bug twice.** A KDoc mentioning `` `/v1/auth/*` `` made the file unparseable: `/*` opens a nested comment in Kotlin, exactly as in Phase 6. ktlint caught it locally before CI. *Lesson:* a written lesson helps only if you reread it; a tool that runs every time is what prevents a repeat. Here the local ktlint run is that tool. Never push Kotlin without it.
2. **Self-review found five real bugs before CI ran:**
   - (a) After Log out, the login screen came back on the code step with the old number and code, because the login ViewModel lives as long as the activity.
   - (b) The fake login (123456) was bound in release builds too, guarded only by a comment.
   - (c) A lock message never ended: "Try again in 15 minutes" stayed, and the field stayed disabled, after the lock was over.
   - (d) An auto-filled code arriving during a resend was dropped, because the busy check returned early.
   - (e) Room rows printed the full phone number in `toString()`.

   *Fixes:*
   - (a) The state resets after a successful login.
   - (b) The fake now lives only in the `debug` source set; release builds bind `NoAuthService`, which refuses every login (fail closed) and still builds.
   - (c) A countdown updates each minute and clears the lock at the end.
   - (d) A complete code is submitted when a step finishes.
   - (e) The rows mask the number.

   *Lessons:*
   - "Must not ship" belongs in the build (source sets), not in a comment.
   - Any ViewModel that outlives its screen needs an explicit reset.
   - Every "disabled until X" needs a path that re-enables it when X happens.
3. **A side effect inside `MutableStateFlow.update {}`.** I first called the lock countdown from inside the update lambda. `update` retries its lambda when another write wins the race, so a side effect there can run twice. *Fix:* start the countdown in the step body, and return only a pure state change. *How to spot it:* any `update { }` that calls something other than `copy`.

---

## Phase 10 — M2.3c app lock (FR-3)

**Goal:** someone who picks up an unlocked phone cannot see the user's money (ADR-0002 T-3).

**Design**
- **The lock guards the screen, not the data key.** The database key must work while the phone is locked, because bank SMS arrive in the background (ADR-0005). So the app lock is a UI gate. That is also why `BIOMETRIC_WEAK | DEVICE_CREDENTIAL` is enough: no key depends on it. The stronger `BIOMETRIC_STRONG | DEVICE_CREDENTIAL` is also not supported on Android 9–10, which we support.
- **The phone's own PIN is the fallback,** so PayPlan never stores a PIN of its own and has nothing to brute-force.
- **The time away is measured on `elapsedRealtime`,** a clock the user cannot change. M2.3b's login lock taught that the wall clock can be moved.
- **A 1-minute grace period, and why it cannot be zero.** On Android 8–9 the phone's PIN screen is a separate activity. Asking for the PIN therefore sends PayPlan to the background. With no grace period, it would lock again the moment it came back, an endless loop. 1 minute also lets the user pay in a UPI app and return without unlocking.
- **Turning the lock on proves it works.** The prompt runs before the setting is saved, and a successful prompt counts as an unlock, so switching the lock on does not lock the user out immediately.
- **`FLAG_SECURE` only while the lock is on:** a user who wants the lock wants the content hidden in recent apps. Others keep screenshots.
- **What is not tested automatically:** the biometric prompt itself, because the CI emulator has no enrolled fingerprint or screen lock. The rules (`AppLockPolicy`) and the screens are tested; the prompt is checked by hand on a phone before release.

**Problems**
1. **detekt: too many parameters on `SettingsScreen` (7 > 6).** *Fix:* a `SettingsState` and a `SettingsActions` object, the same shape as the login screen. *Lesson:* when a screen keeps growing parameters, group them by what they are (data vs. callbacks). Every screen then follows one pattern.
2. **Self-review found four important bugs and two smaller ones.**
   - (a) **Locked out for good:** with the lock on, a user who later removed the phone's screen lock could never pass the prompt, because it fails at once with no credential, and could not turn the lock off either.
   - (b) **Money visible for a moment:** after a relock, the old Home screen could show until the database emitted again. The lock was computed inside the cached, database-driven state.
   - (c) **The switch stayed disabled** after the user set a screen lock, because availability was read once.
   - (d) **Rotating during the prompt dropped the result.**
   - (e) Coming back to the lock screen did not prompt again, and (f) a relock reset navigation to Home.

   *Fixes:*
   - (a) The lock applies only while the phone has a screen lock. Removing one needs the phone's PIN, so nobody gets in who could not already unlock the phone, and the switch can be turned off without a prompt.
   - (b) The screen reads the lock flag directly (`withLock`, a pure function), which changes in `onStart` before the next frame.
   - (c) Availability is checked on every resume.
   - (d) The activity is no longer recreated for rotation or size changes; Compose redraws itself.
   - (e) The prompt runs on each resume, at most one at a time.
   - (f) The navigation controller sits above the lock.

   *Lessons:*
   - For every gate, ask "what if the thing that opens it disappears?" A lock with no possible key is a denial of service against your own user.
   - Security-relevant UI must not wait on unrelated I/O: derive "locked" from the fastest source.

**Founder decisions (Q-H):** 1-minute grace, screenshots blocked while the lock is on, and the phone's own PIN only (no app PIN). All three match the implementation, and they are recorded in SRS §8.

**Manual checks on a real phone:** the CI emulator has no screen lock, so the biometric prompt cannot be tested there. CI now uploads the debug APK (artifact `payplan-debug-apk`, kept 14 days) so the founder can run the manual checks. Each CI run signs with a different throwaway debug key, so the previous build must be uninstalled first.

**Phone check (founder, Android 13, build TPIA.220624.014):**
- Passed: grace, relock after 1 minute, rotation during the prompt, screenshots blocked, other settings unchanged. Swiping the app away and reopening it asks for unlock.
- Failed: step 8.

3. **A switch that silently did nothing** (founder's phone check, step 8).
   - *Symptom:* with no screen lock on the phone, tapping App lock did nothing.
   - *Cause:* I had disabled the row in that case. A disabled control ignores taps and gives no feedback. The hint line was there in small text, but nothing reacted to the tap.
   - *Why the tests missed it:* `withoutAScreenLockTheSwitchCannotBeTurnedOn` asserted that the switch was disabled, so it confirmed the confusing behaviour.
   - *Fix:* the row stays tappable. A tap explains the problem ("Set a screen lock on your phone first") and offers **Open settings** (the phone's security settings) or **Not now**. Availability is re-checked on resume, so the switch works as soon as the user returns.
   - *New tests:* the tap explains and opens settings without turning the lock on; Not now changes nothing; a lock that is on can still be turned off.
   - *Lessons:*
     - Don't disable an action the user will try. Explain why it can't happen and offer the way forward.
     - A test can lock in a bad UX decision: test what the user should experience, not what the code happens to do.
     - Real-phone checks catch what emulators and unit tests cannot.

---

## Phase 11 — M3.1 onboarding data

**Goal:** store everything onboarding asks for (FR-6–15), before building its screens.

**Founder decisions:**
- Q-I: 18+ only in v1, because the DPDP Act needs parental consent for minors.
- Q-J: monthly and irregular income only, because the engine plans in monthly cycles.
- Q-K: age bands 18–24 … 60+.
- Q-L: fixed costs cannot be skipped but accept "I have none"; age and occupation and goals can be skipped (FR-79).

**Design**
- **Validation lives in the domain models** (`IncomeSource.validate()` and the others), as plain Kotlin with JVM tests. The screens will show the problems; the repositories refuse invalid values as a second line of defence.
- **"Not answered" vs "none":** `noFixedCosts` is a separate flag, because an empty table cannot tell "the user has none" from "the user has not got there yet". The same reasoning makes a skipped age band `null`, not a default.
- **Foreign key with `SET NULL`:** deleting an income keeps its fixed costs, unassigned, rather than silently deleting the rent.
- **Keys match the engine:** occupation keys are the engine's (`engine/recommend.go`), with a test that fails if they drift.

**Problems**
1. **A comment that lied about a number.** The maximum amount was written as `100_000_000_000_000L / 1_000` with the comment "₹1,000 crore". Running the arithmetic gave ₹100 crore, ten times smaller. *Fix:* a plain literal (`1_000_000_000_000L`) with the arithmetic in the comment, plus a test at the exact limit. *Lesson:* compute a constant before trusting its comment, and prefer literals a reader can check.

---

## Phase 12 — M3.2 About you and income screens

**Goal:** the first onboarding screens. They write the M3.1 data and resume where the user left off.

**Design**
- **The stored step drives the screens** (`AppState.Onboarding(step)`), the same state-driven pattern as language and login. Kill the app on the income step and it reopens there.
- **Steps without screens reach Home** (`BUILT_STEPS`), so every PR leaves a usable app. M3.3 and M3.4 add their steps to that set.
- **Money input:** whole rupees, digits only, at most 10 digits (₹999 crore), and the input is cut, never wrapped. Paise are stored. Display uses Indian grouping (`₹1,00,000`) in every app language.
- **Problems beside fields:** the form shows the M3.1 `validate()` problems, and the next edit clears them. The screen never re-implements a rule the model already has.
- **Founder decision:** "Allowance" stays, with a short explanation beside it ("money you get regularly from family or others").

**Problems**
1. **detekt size limits** (`PayPlanApp` complexity, `IncomeFormCard` length, too many functions). *Fix:* split by responsibility: a `TopScreen` composable, `TypeChooser` / `AmountFields`, shared `OnboardingFields.kt` (also used by M3.3 and M3.4), and one `openForm(income?)` instead of separate add and edit functions. *Lesson:* a size warning usually points at a missing seam; raising the limit hides it.
2. **Self-review found two important bugs and seven smaller ones.**
   - (a) **The app lock didn't cover onboarding:** `withLock` only locked `Ready`. A user with the lock on who reopened the app on an onboarding step saw their incomes without unlocking and without `FLAG_SECURE`.
   - (b) **The payer choice could be silently reversed:** the edit form copied the payer flag when it opened and wrote it back on Save, after the user had picked another payer.
   - Smaller ones:
     - Back to About you showed empty chips, and Skip then erased the saved answers.
     - Choosing the payer re-validated and rewrote the whole income, so a stored row that fails today's rules crashed the radio button.
     - "Is this the first income?" read a cached list that starts empty.
     - The save-error message never cleared.
     - Pasted leading zeros used up the 10-digit limit.
     - `Rupees.format` used `BigDecimal`, which CLAUDE.md bans in money paths.
     - A monthly income without a pay day was shown as "day 1".

   *Fixes:*
   - The lock applies to every signed-in state that can show money (`AppState.lockEnabled`).
   - The payer flag is read from storage at save time, and changed with a dedicated `setFixedCostPayer`.
   - About you starts from the saved answers (only on an untouched screen, so a quick tap wins), and Skip keeps them.
   - The save error resets on each write.
   - Leading zeros are trimmed before the digit limit is applied.
   - Formatting uses integer arithmetic only.
   - A missing pay day is shown as such.

   *Lessons:*
   - A new screen state must ask every cross-cutting rule (lock, `FLAG_SECURE`) whether it applies.
   - A form that copies data when it opens must not write fields it does not edit.
   - "Never invent a value" applies to display too.
3. **The JDK can't group in lakhs** (CI, `RupeesTest.formatsWithIndianGrouping`).
   - *Symptom:* `₹1,00,000` was expected, but the JVM produced `₹100,000`.
   - *Cause:* I assumed `NumberFormat` for `en-IN` groups as 1,00,000. Android's ICU does, but the JDK's `DecimalFormat` supports only one group size. The same code would have shown different numbers on the phone and in tests.
   - *Detected:* by CI, then reproduced here with a five-line Java program before changing anything.
   - *Fix:* group the digits in our own code: the last three, then pairs. It is integer-only and gives the same result on every platform.
   - *Also caught:* a wrong expected value in my own new test. Pairs continue above a crore (`₹99,99,99,99,999`). I checked the algorithm in a quick script before trusting the test.
   - *Lesson:* platform formatting libraries differ, so for a format the product depends on, own the rule and test it.
   - *And once more:* the next run failed on a different line. `1_000_000_000` paise is ₹1,00,00,000 (one crore), but I expected ₹10,00,00,000. I had checked the algorithm on rupee values, not the test's own paise inputs, so a paise/rupee slip in the expected value got through. *Fix:* a script reads every `Rupees.format(...)` assertion from the test file and computes the expected output; all 12 now match. *Lesson:* check a test's expected values against its actual inputs, not a convenient restatement of them. A wrong test costs a CI round trip, or worse, passes wrong code.

**Founder's phone check of M3.2:** all steps passed, including the under-18 block, answers kept after Back, the Allowance explanation, payer changes surviving an edit, and resume after closing the app. Decision Q-M: money is typed in whole rupees.

---

## Phase 13 — M3.3 fixed costs

**Goal:** fixed costs (FR-10–12), with the founder's option B: no skip, but "I have no fixed costs".

**Design**
- **The engine computes the set-aside.** "₹12,000 yearly → ₹1,000 a month" is money arithmetic, so it comes from the Go engine (CLAUDE.md), not from Kotlin. A typed `toPlan` call in `engine-bridge` builds the JSON once. The app sees it only through a one-method `FixedCostMath` interface, faked in JVM tests and real on the device (`ToPlanDeviceTest`).
- **A small trick:** to get one cost's monthly set-aside from `toPlan`, the request passes the cost's own amount as the income, which always covers its set-aside, so the answer is never a shortfall. The real income-versus-costs check belongs to the plan (FR-40, M4).
- **"I have no fixed costs" is an answer, not a skip.** It is offered only while no cost is saved, and checked again against storage, because a stale screen must not record "none" next to a saved rent. Adding a cost later and tapping Next clears the earlier "none".
- **The end date (FR-13) is not entered yet:** its only use, the "where does the freed money go" prompt, needs cycles (M7). The column exists since M3.1.

**Problems**
1. **Self-review: double-tap Save stored two rents** (₹24,000 set aside), and **removing a cost that was open in the edit form brought it back on Save**. The income screen from M3.2 had both bugs too.
   - *Cause:* the form closed only after the write finished, so a second tap passed validation again. Delete didn't touch an open form holding the same id, and upsert re-inserted the row.
   - *Fix:*
     - Close the form *before* the write starts (one tap, one save), and reopen it with what was typed if the write fails.
     - Delete closes a form that holds the same id.
   - *How the tests catch it:* the fake repository can be slow on purpose (`saveDelayMs`), so the second tap lands while the first save is still running. With an instant fake, the race never happens and the test would pass against the bug.
   - *Lesson:* any action that starts asynchronous work must be idempotent or block re-entry, and a test for a race needs a way to make the race happen.
2. **Smaller findings:**
   - The total could briefly sit next to a newer list. Costs and set-aside now travel in one flow.
   - Saving a cost now clears an earlier "no fixed costs".
   - An engine refusal now shows a message instead of silently hiding the total.
3. **An edit script that silently did nothing** (CI, `AppViewModelTest.stepsWithoutScreensYetReachHome`).
   - *Symptom:* the test expected Home for the fixed-costs step, which now has a screen.
   - *Cause:* my script replaced the test's one-line call, but the formatter had already split that call across several lines in M3.2. `str.replace` found nothing and changed nothing, with no error.
   - *Fix:* the test uses the goals step, and a new test checks that fixed costs opens its screen.
   - *Prevention:* edit scripts now `assert` that the text they replace is present. After this failure, every other scripted edit in this PR was checked with `grep`.
   - *Lesson:* an edit that can fail silently will; make tools fail loudly.
4. **Founder's phone check: three UX problems the tests could not see.**
   - (a) **The edit form opened at the bottom**, below five cards, and went unnoticed.
   - (b) **The selected option was hard to see:** a subtle chip colour, and on the radio rows only the small dot reacted to a tap.
   - (c) **Typing, selecting and tapping did not feel smooth.**

   *Causes:*
   - (a) One form slot sat below the list.
   - (b) Default `FilterChip` styling, and `RadioButton(onClick)` without a tappable row.
   - (c) Three things:
     - Every key press went through an asynchronous `combine` → `StateFlow` → recompose round trip, so text fields lagged a frame.
     - Nothing animated.
     - The founder was testing a *debug* build, which is far slower than release.

   *Fixes:*
   - The form opens in place of the tapped card (`FormFrame`: primary border, "Editing …" title, `BringIntoViewRequester`).
   - `ChoiceChip`: primary fill, an animated ✓ and a haptic tick. `ChoiceRow`: the whole row is selectable.
   - Form state is Compose snapshot state read directly by the screen, so typing is synchronous.
   - `AnimatedContent` / `AnimatedVisibility` for forms, messages and steps.
   - A `preview` build type (R8, debug-signed, fake login) in CI.

   *Two traps caught while doing it:*
   - `AnimatedContent` keyed on the form object would restart on every key press. `contentKey = { it != null }` animates only open and close.
   - A fade between Home and the lock screen would show money for a few frames, so there is no transition around `Locked`.

   *Lessons:*
   - Judge smoothness on a release-like build.
   - Text fields want synchronous state.
   - Show selection three ways: colour, shape and touch.
5. **A review fix I had reported as done was not applied.** Finding 3 (costs and total in one flow) used the same silent `str.replace` as problem 3, and the formatter had split the code it searched for. It is applied now, with `assert`s on every scripted edit. *Lesson:* report "fixed" only after checking the code, not after running the edit.
6. **Two new UI tests failed on the CI emulator.**
   - *Symptom:* `theEditFormOpensInPlaceOfTheTappedCard` and `theWholeChoiceRowIsTappableNotJustTheDot` failed. The log showed only "2 failed", because the summary step printed passing tests but not failing ones.
   - *Detected:* by diffing the passing list against every `@Test` in the sources.
   - *Cause:* the emulator screen is small. With a form open, or two income cards, the checked card or row is below the visible area. "Is displayed" fails for off-screen nodes, and a click cannot reach them.
   - *Fix:* `performScrollTo()` first, as a user would. The CI summary now prints every failing test with its first message line.
   - *The assert habit paid off at once:* the first attempt at this fix stopped on its own `assert`, because the formatter had reflowed a line. It failed loudly instead of silently.
   - *Lessons:*
     - UI tests must not assume a screen size.
     - A CI summary that hides failures costs a debugging round trip.

## Phase 14 — M3.4 goals and Finish setup

**Goal:** the last onboarding step, goals (FR-14) with the emergency-fund suggestion (FR-15), and the "Finish setup" list on Home for skipped steps (FR-79).

**Design**
- **Priority is the list order.** The first goal is filled first (FR-16 in M4). ↑ and ↓ buttons move a goal; they are easier to hit and to read with TalkBack than drag-and-drop. The new order is written in one transaction (`setGoalOrder`), and an edit keeps a goal's place.
- **The emergency fund comes from the engine**, like the set-aside: `toPlan` already returns 3 × monthly fixed costs. Arjun's ₹18,000 suggests ₹54,000. Added from the suggestion, it goes first, as FR-15 says. The user can still edit, move or remove it. The card disappears once a fund goal exists or after "Not now".
- **A target month must be next month or later.** ADR-0003 §6: the target month's own contribution does not count, so this month is already too late. The month follows the phone's time zone, because the app clock is UTC and India is 5:30 ahead: on the 1st before 5:30 am, UTC is still last month.
- **Skip is the same button.** With no goals it reads "Skip for now", then onboarding ends.
- **Finish setup on Home** lists what is open: About you (both answers skipped), fixed costs (none saved and no "I have none"), goals (none). Each item reopens its onboarding step; the user walks forward to Home from there. Onboarding is shown for every step except Done, so the old "steps without screens reach Home" rule is gone.
- **Lint:** detekt's `TooManyFunctions` limit (11) is raised to 15 in `config/detekt/detekt.yml`. The goals view model has one function per user action and the repository one per write, so a split by count would scatter one concern across files.

**Problems**
1. **The app clock is UTC, but a month is local.** Found in self-review before the first commit: `YearMonth.now(clock)` on a UTC clock gives last month in India between midnight and 5:30 am on the 1st, so last month would have been accepted as a target. *Fix:* the month uses the phone's zone. *Test:* the test clock is mid-month, so it passes in any zone. *Lesson:* an instant needs a time zone before it becomes a date or a month.
2. **Review (`/code-review`): four concurrency and ordering bugs in the goals step.**
   - (a) **Quick ↑ / ↓ taps could lose a move.** Each move read the order, then wrote it. Two moves running at once both read the old order, so the second write undid the first.
   - (b) **A double tap on "Add emergency fund" could add two funds.** The guard read `state.value`, which updates only after the next flow emission.
   - (c) **The fund's "first place" was two transactions** (save, then reorder). If adding failed, the card was gone for good.
   - (d) **`setGoalOrder` with a partial list** left the other goals' old priorities, so one could tie with or jump ahead of a listed goal.

   *Fixes:*
   - The view model runs its writes one at a time (a `Mutex`), and a move reads the order inside the lock.
   - A synchronous `addingFund` flag blocks the second tap and is cleared on failure, so the card comes back. Removing the fund later also brings the card back.
   - A new `saveGoalFirst` inserts and renumbers in one transaction.
   - `setGoalOrder` renumbers every goal: the listed ones first, then the rest in their current order.

   *Tests:* `quickMovesAreAllKept` and `aDoubleTapOnAddEmergencyFundAddsOne` use the slow fake (`saveDelayMs`) so the race actually happens. Also `aFailedFundSaveOffersTheFundAgain`, `removingTheFundOffersItAgain`, and the device tests `aPartialOrderPutsTheOthersAfterInTheirOrder` and `aGoalSavedFirstGoesFirst`.

   *Lesson:* a read-then-write from a tap handler is a race unless writes are serialised. M3.3 fixed this for Save; reordering is the same problem in a new place.
3. **Smaller findings:**
   - An edit refused a target month that had passed since the goal was saved. That month is now allowed on an edit.
   - Back dropped an open form. It now waits, like Finish.
   - The Malayalam "Pick a month" read as "within one month". It is now "ഒരു മാസം തിരഞ്ഞെടുക്കുക".
   - `MonthPicker`'s modifier covered only its first row. It now wraps both rows.
4. **Two of my own tests failed on CI** (`aTargetMonthMustBeLaterThanThisMonth`, `anEditMayKeepAMonthThatHasPassed`).
   - *Cause:* the tests built "this month" as `nextMonth - 1` on the YYYYMM number. With next month January 2027 (202701), that gives 202700, which is month 00 and not a real month, so validation refused it for the wrong reason or threw an exception.
   - *Fix:* the tests compute the month with `YearMonth` arithmetic. The app code already did; only the tests did arithmetic on the number.
   - *Lesson:* YYYYMM is a key, not a number to add to. Run date tests across a year boundary (December here caught it).

## Release v0.4.0 — M3 onboarding

M3 is complete: onboarding data (M3.1), About you and Income (M3.2), fixed costs (M3.3), goals and Home "Finish setup" (M3.4). PRs #25–#28, all green, 64 device tests on the last run. The founder checked the preview APK on a phone: install, open, onboarding and the SMS permission prompt all work.

## SRS v2.2 — the commercial model

The founder delivered SRS v2.1 and a plans/costs/project-plan document. v2.1 was written from SRS v1.0, so three of its requirement numbers (FR-77, FR-78, FR-79) collided with requirements this repository has already built and merged: rule change once a day, SMS catch-up after a restart, and skippable onboarding. His decision, and the right one: **never renumber shipped requirements.** The repo keeps FR-77 to FR-79, and the new, unbuilt block was renumbered to FR-80 onward (32 new requirements, FR-80 to FR-111).

What actually changes for the build:

- **No account.** FR-1 is reversed: the planner must work with no login at all. OTP is only for backup, restore and paid plans. The app asks for login before onboarding today, so this is a code change, not just a doc change (next PR).
- **v1 is now the full commercial product.** Billing, the 30-day trial, packs, Scan & Pay and bill storage all ship in v1. The milestone list grows from M11 to M19.
- **The trial is complete and Free is limited**, deliberately: a thin trial has nothing to lose at the end of it, and a complete Free plan has no reason to upgrade.
- **Cloud AI stays out of the trial.** It is the only feature with a real per-question cost; in the founder's own figures, giving it away during the trial turns the optimistic case from +₹10,245 to −₹1,455.
- **Free's goal limit (1 goal + emergency fund)** is not enforced yet. The goals screen built in M3.4 has no limit, which is correct for now: every new install is in the trial. The limit arrives with billing in M12.
- **Decisions already made here stay made:** Invest counts toward goals (D-3), MSG91 (D-4), the ₹200 daily floor (D-5).
- **One wording fix:** the pack documents say "a pack = an event", but the loan/EMI payoff simulator is a decision tool, not an event. The SRS says so explicitly, so nobody later builds vendors and a checklist for it.

## Phase 15 — the monthly amount while typing (FR-12)

A fixed cost paid every few months was only read back as a monthly amount **after** it was saved, on its card. The founder's phone check found the gap: on the form, "₹12,000" next to "Every year" reads as ₹12,000 a month.

**What was built**

- Under the amount field, `₹12,000 · Every year = ₹1,000 each month`, for every repeat period above one month.
- The number comes from the engine (`FixedCostMath.setAside` on the typed cost), never from Kotlin arithmetic: CLAUDE.md allows no second place where money is worked out.
- The view model asks the engine on every change to the form, cancels the previous question, and shows an answer only while the form still holds the amount and period it was asked about. The screen checks the same thing again before drawing, so a frame between a keystroke and the engine's answer never shows a stale figure.

**Problems**

1. **A slow answer could land beside a newer amount.** Found while writing the code, not on a phone: the engine call is suspending, so typing ₹12,000 then ₹24,000 could leave "₹1,000 each month" under ₹24,000. *Fix:* one job at a time, plus an identity check against the open form before the answer is stored, because cancellation cannot stop a coroutine that has already resumed. *Test:* `aLateAnswerNeverLandsBesideANewerAmount` uses a deliberately slow engine fake. *Lesson:* an async answer about typed input needs the input it was asked about carried with it.

## Phase 16 — the app without an account (FR-1)

Until now the login stood between the language choice and everything else: no account, no app. That is the wrong order for this product. Someone trying PayPlan for the first time has no reason to hand over a phone number before seeing what it does, and the plan lives on the phone anyway — the account buys backup, restore and the paid features, nothing else.

**What changed**

- `AppState.SignIn` is gone. The top level is language → onboarding → Home; a session no longer decides what is shown.
- `AppState.Ready` carries `signedIn`, which is read in one place: the Account section of Settings. Signed out, it offers Sign in and says what an account is for. Signed in, it offers Log out.
- The login screen is a destination under Settings with its own Back. On success it closes itself (`LoginUiState.signedIn`) instead of waiting for the top-level state to move, because the top-level state no longer moves.
- Logging out now leaves the user on Home, not on a login screen.

**Problems**

1. **A login test still asserted the old blank state.** CI (`:app:testDebugUnitTest`) failed on `afterASuccessfulLoginTheScreenStartsAgainFromTheNumber`, which asserted `LoginUiState()` after a successful code. That test existed because the view model outlived the login screen, so the old number and code had to be cleared for the next time it was shown. It now belongs to the screen and is gone with it, and reports `signedIn = true` instead. *Fix:* the test asserts `LoginUiState(signedIn = true)` and says what that flag is for. *How to find it:* `./gradlew :app:testDebugUnitTest`, or grep for the state class a change touches. *Lesson:* a test's name records an assumption. When the assumption goes (here: "the view model outlives the screen"), the test is part of the change, not collateral — I searched the main sources for `AppState.SignIn` but not the tests for the state objects whose shape I changed.

**Risk to watch**

Backup, restore and the paid features (M10 onward) must each check for a session themselves; the app shell no longer does it for them. The check belongs next to the feature, which is also where the user can be told why it is asked for.

## Phase 17 — the plan rules reach the app (M4.1, FR-19–FR-24)

M4 is the plan: six rules, the user's own amounts, a custom split and a zero-based plan. This first piece carries no screen — it is the typed path from Kotlin to the five engine methods the plan screens will call, so the screens can be written against Kotlin types instead of hand-digging JSON.

**What was built**

- `android/engine-bridge/.../Plan.kt`: `standardRules()`, `recommend()`, `split()`, `zeroBased()` and `periods()`, with `@Serializable` request and result types decoded by kotlinx (`ignoreUnknownKeys`, so a newer engine that answers with more fields still works). The older `ToPlan.kt` digs through `JsonObject` by hand; this is the shape the rest of M4 follows.
- Two engine refusals are not errors but answers the screens must show, so each has its own result type:
  - `SplitResult.NotHundredPercent` for the engine's `split_total` — FR-22's "these add up to 105%".
  - `ZeroBasedResult.Unassigned(leftPaise)` for `unassigned`, carrying what has no job yet (negative when the jobs overspend) — FR-23's "Save only at ₹0 left".
  Anything else stays `Failed(code, message)`: a bug to report, not a sentence for the user.
- No arithmetic anywhere in the file. Every number in it came from the engine and is passed through as paise.
- Tests: `PlanTest` (JVM, fake transport) checks the request JSON the engine receives and that each envelope decodes to the right type, including a malformed answer becoming `null` rather than a crash. `PlanDeviceTest` runs the real Go engine on a device over the Arjun fixtures — 75·15·10 on ₹27,000 → ₹20,250 / ₹4,050 / ₹2,700 and ₹675 a day, 50·30·20, 6 Jars, the freelance zero-based plan, the 105% refusal, the occupation mapping — plus FR-24 over every standard rule at four amounts (including 1 paise) asserting the buckets still add up to the exact input.

**Problems**

1. **A private helper that shadowed the one it was meant to call.** While writing `Plan.kt` I added a `Json.encodeToJsonElement` helper of my own; inside its body the same name resolved to itself, so it recursed. *How it was detected:* reading the file back before the first build, not by a compiler — the stdlib extension and my helper had the same signature, so it type-checked. *Fix:* deleted the helper and used `kotlinx.serialization.json.encodeToJsonElement` directly. *How to find it:* a local function or extension with the exact name of a stdlib one is almost always a mistake; detekt and ktlint do not flag it. *Prevention:* when a wrapper is wanted around a stdlib extension, give it a different name.

2. **A CHANGELOG line landed in a released version without a conflict (from Phase 16, recorded here).** After v0.4.0 was tagged, merging `main` into the FR-12 branch put that branch's `### Added` line inside `## [0.4.0]` instead of `## [Unreleased]` — git matched on the nearest similar lines and merged cleanly, so nothing asked for a decision. *How it was detected:* reading `CHANGELOG.md` after the merge rather than trusting a clean merge. *Fix:* the line was moved back under `[Unreleased]`. *How to find it:* after any merge that touches `CHANGELOG.md`, read the heading above each line you added. *Prevention:* keep an empty `### Added` / `### Changed` skeleton under `[Unreleased]` so a merge has an anchor inside the right section, and do not add entries there while a release PR is open. A clean merge of a file whose structure is headings is worth no more trust than a conflicted one.

**Next**

M4.2 is the plan's own data: schema v4, `plan_versions` append-only, the chosen rule and custom percentages, and FR-77's once-a-day guard. FR-20 needs a day count to turn a month into a day; cycles arrive in M7, so M4 uses the calendar month's length until then — a date, not money, so Kotlin may work it out.

## Phase 18 — the plan is stored (M4.2, FR-19–FR-24, FR-77)

M4.1 gave the app a typed way to ask the engine for a split. This phase gives the answer somewhere to live.

**What was built**

- Schema **v4**: `plans` (one per income source, or one for all income — FR-9) and `plan_versions`.
- `plan_versions` is **append-only**: its DAO has an insert and three reads, no update and no delete. The plan's past cannot be rewritten, which is what makes month-end review and "before → after" possible at all.
- A version stores the rule id and `splitJson` — **the engine's own JSON for that rule, byte for byte**. core-data never parses it. Replaying a saved plan means handing the same bytes back to the engine, so there is no second place that works out what "75·15·10" means. CLAUDE.md allows exactly one.
- FR-77's guard: `choose()` returns `AlreadyChangedToday(lastChangedOn, nextAllowedOn)` instead of writing, when a change was already saved today. The first choice, made in onboarding, is not counted as a change, so someone who picks a rule during setup can still change their mind the same day; a second change that day is refused. The day is the **phone's own day**, not UTC — `Clock.withZone(ZoneId.systemDefault())`, the same pattern the goals screen already uses for target months.

**Problems**

1. **A unique index does not make the all-income plan unique.** `plans.incomeSourceId` is null for the usual "one plan for all income" case, and SQLite counts NULLs as distinct in a unique index — so the index would have allowed any number of all-income plans. *How it was detected:* while writing the index, by asking what it actually enforces, not by a test. *Fix:* get-or-create runs inside a transaction, which is what keeps that row single; the index is kept because it does enforce one plan per income source. Both facts are written at the method. *How to find it elsewhere:* any unique index over a nullable column enforces less than it looks like it does. *Prevention:* when a uniqueness rule covers a nullable column, say in the code which mechanism enforces it.

2. **"Once a day" in UTC would end the day at 5:30 in the morning.** Not a bug that shipped — the injected clock is `Clock.systemUTC()`, so the obvious `LocalDate.now(clock)` would have rolled the day over at 05:30 IST, blocking a change made at 6 a.m. and allowing one at 1 a.m. *Fix:* the repository takes a `ZoneId` (default the phone's) and asks the clock in that zone. *Test:* `aDayEndsAtMidnightWhereTheUserIsNotInUtc` sets the clock to 00:30 IST — 19:00 UTC the day before — and expects the change to be allowed. *Lesson:* an injected UTC clock is right for instants (the login lockout) and wrong for anything the user would call "today".

**Still open for the founder**

- The spec's `plans` table has a `mode` column (`app-spec.md` §6B). It is left out: with the rule id on every version, `mode` would be a second copy of the same fact, and a second copy of a money fact is what drifts. Say if it means something else and it goes back in — a new column is an additive v5 migration.
- FR-77 counts onboarding's first choice as a choice, not a change, as written above. The requirement's wording ("a second rule change on the same day is blocked") allows this reading, and the stricter one would block a first-day change of mind.

**Next**

M4.3: the rules screen — six rules with explanation, who it suits and the trade-off (FR-19), the user's own amounts per month/week/day (FR-20), and the Recommended badge (FR-21).

## Phase 19 — the rules screen (M4.3, FR-19–FR-21, FR-77)

The first screen in the app that shows a plan. Until now the engine could split money and the database could store the result; nobody could see either.

**What was built**

- `PlanMath` (`app/plan/PlanMath.kt`): one call that asks the engine for everything the screen shows — `toPlan`, `standardRules`, `recommend`, a `split` per rule and `periods` for each rule's Spend. It returns `Ok`, `Shortfall`, `NoIncome` or `Failed`, so the screen has a sentence for each case instead of an empty list.
- `RulesScreen`: six cards. Each has the rule's name, a one-line explanation, who it suits and its trade-off (FR-19), and Spend per month, week and day; opening a card lists every bucket's own amount (FR-20). The rule the engine suggests wears a Recommended badge and nothing else is locked (FR-21). Choosing one writes a plan version; a refused second change that day opens a dialog naming the day of the last change and the day the next is allowed (FR-77).
- No arithmetic on money anywhere in the screen or the view model. The only division is basis points by 100 for Custom's label, which is a share, not money.
- The amounts are spread over the calendar month's length. The pay-day cycle is M7; a day count is a date, not money, so it is worked out in the view model.

**Problems**

1. **A card's identity is not its rule id.** Custom has two presets — 70·15·15 and 60·20·20 — and the engine returns both under the one id `custom`. Opening one card would have opened the other, and the Recommended badge would have landed on whichever came first. *How it was detected:* writing the "open one card" test, when the key had to be chosen. *Fix:* each option carries a `key` of id plus position, and the Custom card takes its name from its own percentages, so the two differ on screen. *Test:* `openingACardsAmountsIsAskedForByItsOwnKey` and `everyStandardRuleIsOfferedWithItsShares`, which asserts the keys are distinct. *Lesson:* a list key must come from what makes a row unique on screen, not from what the source calls it.

2. **The shares needed for the label were not in the result.** The split's allocations carry names and amounts, not percentages, so the Custom label had nothing to show. *Fix:* `RuleOption.shares` carries the rule's basis points, documented as "for the label only — never money". *Prevention:* keeping a display-only number in its own field, named so, is cheaper than a comment asking people not to do arithmetic on an amount.

3. **Local detekt was reading a different config from CI's.** CI's Gradle detekt sets `buildUponDefaultConfig = true` (`android/build.gradle.kts`), so it runs the repo's rules *on top of* detekt's defaults. My local CLI runs passed only `--config config/detekt/detekt.yml`, which replaces the defaults instead, so every default rule was silent. The PR went up clean locally and CI failed with three findings (`TooManyFunctions` on the screen file, `ReturnCount` twice in `PlanMath`). *How it was detected:* `:app:detekt` red on the PR, on rules I had never seen locally. *How to find it:* compare the flags the Gradle plugin passes with the ones you pass by hand; `buildUponDefaultConfig` is the one that silently changes the rule set. *Fix:* split the screen's text helpers into `RuleText.kt`, turn the two three-return functions into single-guard expressions, and from now on run the CLI as `detekt-cli --build-upon-default-config --config config/detekt/detekt.yml`. Re-running with the flag then also caught three findings the first pass had missed, one of which was a real compile error: the helpers moved to `RuleText.kt` were still `private`, which in Kotlin is file-scoped, so `RulesScreen.kt` could not see them (`internal` now). *Prevention:* the flag is part of the command, recorded here; a local check that does not mirror CI's config is not a check.

4. **Every view model test hung instead of failing.** All ten `RulesViewModelTest` tests ended in `UncompletedCoroutinesError`. My flow helper collected with `scope.launch`, which makes the collection a child of the test coroutine; a `StateFlow` collection never completes, so `runTest` waited for it until it timed out. *How it was detected:* `:app:testDebugUnitTest` red on the PR; the Android SDK is not in this container, so CI is the first run of these tests. *How to find it:* `UncompletedCoroutinesError` always means an unfinished child of `runTest`, almost always a collector. *Fix:* collect in `runTest`'s `backgroundScope`, which it cancels when the test ends — the pattern the other view model tests in this repo already use. *Prevention:* a new test helper that collects a flow copies that pattern; the helper now says in its own comment why a plain `launch` cannot work. The fixed clock also moved from 06:00Z to 12:00Z while I was in the file: the view model reads the day in the machine's own zone, so 06:00Z would have been the previous day on a runner west of UTC-6.

**Known partial**

Zero-based's card is present and explained (FR-19's acceptance), but it cannot be chosen yet: a zero-based plan is a list of named jobs, and that editor is M4.4. FR-21's "any rule can be chosen" is therefore true of the five percentage rules now and of all six after M4.4.

**Next**

M4.4: Custom's own percentages with the 100% check (FR-22) and the zero-based job list (FR-23), both with before → after and nothing applied until the user taps Apply.

## Phase 20 — two decisions written down (FR-77, FR-9)

Documentation only: no code changed, and PR #35 was deliberately left alone so the implementation scope stays separate.

**What the founder decided (2026-12-04)**

1. **FR-77, onboarding (Q-N).** The once-a-day rule-change limit starts only when onboarding commits the plan. The first choice *and any re-choices inside onboarding* are not changes, so the day the plan is activated still has its full allowance.
2. **FR-9, several incomes (Q-O).** v1 Free plans all income in one combined view and shows exactly one daily safe-to-spend number. Salary and irregular income still get separate engine treatment: salary drives the regular budget, irregular income is planned at its conservative minimum and tops its buckets up only when money actually arrives. Independent per-income plans are a Plus feature after v1.
3. **`plans.mode`,** TEXT NOT NULL DEFAULT `'combined'`, with `'per_source'` reserved. Recorded in the SRS; not yet built.

**What this changed**

FR-9's requirement no longer offers a v1 choice between one plan and one per source — it asks only which income pays fixed costs. FR-82 followed, because its acceptance line said "two sources, two plans", which v1 will not do. FR-77 gained the onboarding carve-out in both its requirement and its acceptance. §6.3 gained a `Plan` row carrying `mode`, so the reserved value is written down where the data model lives rather than only in a migration.

**What the decisions do not yet match in the code**

- Q-N is only half true today. `PlanVersionDao.changesOn` already ignores versions whose reason is `onboarding`, so the *first* choice costs nothing. But `RulesViewModel.choose` picks the reason by asking whether a version exists at all: the second save is `mid_month` even when the user is still inside onboarding, so a re-choice there would be refused. Closing it needs the view model to read `profile.onboardingStep` and keep using `onboarding` until that step is `done`. Left for the implementation task, not done here.
- `plans.mode` does not exist in any schema version, and `profile.planPerSource` (a boolean, schema v3) currently carries the same intent. Adding `mode` without deciding which of the two is authoritative would leave two sources of truth. Reported to the founder before touching the schema.

## Phase 21 — the plan's mode, and onboarding's free re-choices (FR-9, FR-77)

Three things the founder decided on 2026-12-04, kept out of M4.4 on purpose: a schema change and an onboarding rule are not percentage editors, and reviewing them together would have made both harder to read.

**What was built**

- `plans.mode`, TEXT NOT NULL DEFAULT `'combined'`, with `PlanMode.PerSource` reserved. v1 writes only `combined`; `LocalPlanRepository` derives the value from the income source it was asked for, so a row can never claim to be combined while naming an income.
- `plans.onlyCombined` and its unique index, which keep the combined plan single (see problem 4: this began as a partial index and could not stay one).
- `RulesViewModel` keeps the `Onboarding` reason until `profile.onboardingStep` is `done`.

**Problems**

1. **The migration could not be generated.** Adding a column with a literal default is exactly what Room's auto-migrations are for; the index is not. Only one combined plan may exist, which in SQLite needs `CREATE UNIQUE INDEX ... WHERE incomeSourceId IS NULL`, and Room's `@Index` has no `WHERE`. *How it was detected:* writing the entity, when there was nowhere to put the condition. *Fix:* `MIGRATION_4_5` by hand, registered with `addMigrations`, doing both steps. The first attempt kept the partial index and assumed Room would leave an index it had not declared alone; problem 4 below is what that cost and how it ended. *Lesson:* the half of a migration Room can generate does not decide how the other half is written.

2. **SQLite's NULLs had hidden the hole for two versions.** v4 put a unique index on `incomeSourceId`, which reads as "one plan per income source, and one plan for all income". It only ever enforced the first half: NULLs are distinct in a SQLite unique index, so two combined plans were always possible, and only a transaction in `LocalPlanRepository` stopped them. *How it was detected:* re-reading that index while deciding where `mode` belonged; the KDoc written at v4 already admitted it. *Fix:* the partial index, with a test that inserts a second combined plan straight through the DAO and expects the database to refuse it. *Prevention:* a unique index over a nullable column is a comment, not a constraint, until something proves otherwise.

3. **A test fake had been proving the wrong thing.** `RulesViewModelTest`'s fake repository refused a save once `saved.size` reached a threshold, so "a second rule change today is blocked" passed by counting *saves*. The real repository counts *changes* — an onboarding version is not one — so the real sequence is onboarding, then one change, then a refusal. The fake and the guard disagreed, and the view model test would have kept passing had the production rule been wrong. *How it was detected:* writing the Q-N test, where three onboarding choices should be free and the fake blocked the second. *Fix:* the fake counts non-onboarding saves, as the real DAO query does, and the FR-77 view model test performs the real sequence. *Prevention:* a fake that stands in for a rule should implement the rule, not a shape that happens to pass; the device test on the real repository is the reference.

4. **A hand-written index does not exist on a fresh install, and Room does validate it.** The first version of this work put `uniq_one_combined_plan`, a partial index (`… WHERE incomeSourceId IS NULL`), in the migration alone, on the reasoning that Room's `@Index` cannot express a `WHERE` and that a name outside Room's `index_` prefix would be ignored by its schema check. Both halves of that were wrong, and CI said so in two different voices: `MigrationTest` failed with `IllegalStateException: Migration didn't properly handle: plans` — Room compares the indices it finds against the exported schema, whatever they are named — and `PlanRepositoryTest.aSecondCombinedPlanIsRefusedByTheDatabase` failed with *nothing thrown*, because a fresh install runs `createAllTables` from the generated schema and never runs a migration, so new phones had no such index at all. The second failure is the serious one: the guarantee existed only for upgraded databases. *How it was detected:* the device tests on the emulator; the unit tests and every fresh-install repository test passed, which is itself the clue — the column was fine, the index was not. *Fix:* `plans.onlyCombined`, `1` on the combined plan and `null` on a per-income plan, derived in `PlanEntity` from `incomeSourceId` so the two cannot disagree, with `@Index(value = ["onlyCombined"], unique = true)`. SQLite's distinct NULLs then do the work a `WHERE` would: any number of per-income rows, exactly one combined. Because the index is declared, Room creates it on a fresh install and expects it when validating a migration. The rule is not weakened — it now holds on more databases than before. *Prevention:* anything a migration creates must also be in the entity, or new installs silently lack it; `runMigrationsAndValidate` plus one fresh-install test covers both directions, and it took both to catch this.

5. **The exported schema is an asset, so a stale one fails the migration test.** After problem 4's fix the emulator went from four failures to three: `PlanRepositoryTest.aSecondCombinedPlanIsRefusedByTheDatabase` passed, proving the index now exists on a fresh install, while all three `MigrationTest` cases still failed with `Migration didn't properly handle: plans`. The migration was correct; the answer key was not. `5.json` had been committed from an earlier CI run, before `onlyCombined` existed, and it ships into the test APK as an asset, so `runMigrationsAndValidate` compared a correctly migrated database against an outdated expectation. *How it was detected:* the pass/fail split — one fresh-install test flipping to green while every migration test stayed red points at the schema file, not the SQL — confirmed by reading the committed `5.json`, which listed one index and no `onlyCombined`. *Fix:* take the regenerated file from the drift step's diff in the Android job log and commit it; identity hash `1d6c299e…` → `36ab82d3…`. The migration's `ADD COLUMN onlyCombined INTEGER DEFAULT NULL` also lost its redundant `DEFAULT NULL`, so that `PRAGMA table_info` reports no default where the schema declares none, instead of relying on Room skipping that comparison. *Prevention:* this container cannot run the Android SDK, so any schema change costs two CI runs by construction — the first regenerates the file, the second tests against it. Expect the first run to be red on the drift step and read it as the export, not a failure.

**Proving the migration keeps the money**

The founder asked for evidence, not a green tick, and he is right to: this is the first migration that touches a table holding money. `V4Fixture.kt` builds a v4 database with a row in **every** table — profile (including `planPerSource = 1`), session, login attempts, two income sources (a ₹45,000 salary on the 7th and irregular freelance with a ₹5,000 minimum), two fixed costs (Rent ₹12,000, an EMI ₹4,000 with an end date), two goals (Manali ₹40,000 with ₹3,500 saved, the ₹54,000 emergency fund), the combined plan and two plan versions. `v4ToV5KeepsEveryRecordAndDefaultsTheModeToCombined` migrates that database and reads every amount, day, flag, null and JSON string back, the new `mode` and `onlyCombined` included. It is a migration of an existing database, not a fresh install: `MigrationTestHelper.createDatabase(dbName, 4)` writes a real v4 file, and `runMigrationsAndValidate` both runs `MIGRATION_4_5` and checks the result against the committed `5.json`, so schema correctness and data preservation are asserted in the same test.

Two things worth stating plainly. First, `ALTER TABLE … ADD COLUMN … DEFAULT 'combined'` backfills **every** existing plan row with `combined`, including one that named an income source — and that is right for every plan any build could have created, because `RulesViewModel` only ever asks for the combined plan. Second, schema v4 itself is in no release (the newest tag is v0.3.0, 2026-12-02, and `plans` arrived after it), so no user's phone holds a v4 database yet. The test matters anyway: internal installs are at v4, and a migration is only ever written once.

**Known partial**

`profile.planPerSource` stays as it is, by the founder's instruction: the column, its repository method and the onboarding toggle are untouched. Nothing that plans money reads it — `LocalPlanRepository` is given a database, a clock and a zone, and cannot reach a profile — so the preference cannot become a second answer to how a plan was built. Under Q-O the onboarding toggle offered something v1 will not do, so it is hidden behind `PLAN_MODE_CHOICE_SHOWN = false` in `IncomeScreen.kt`, with the screen, the strings, the action and the stored preference all kept: restoring the feature at **M12, with Plus**, is that flag and the plan builder, not a rewrite. One test had been using those rows to prove that a whole `ChoiceRow` is tappable, not just its dot; it now proves the same on the "pays fixed costs" row, which v1 keeps, and a new test asserts the plan-mode question never appears.

**Note on the previous commit**

`d3981e7` carried a message naming the CHANGELOG and the journal, but a failed edit meant it contained only `docs/traceability.md`; the next commit holds the other two.

The CHANGELOG bullets were put at the top of `[Unreleased] ### Added`, away from the `### Changed` lines PR #36 touched, and that file did merge cleanly. This one did not: every PR appends a phase to the end of `docs/journal.md`, so #35, #36 and this branch each wrote a different ending and git stopped three times. Keeping both sides in order is quick, but the cost is now recurring, and the fix — one file per phase under `docs/journal/`, with the index generated — has been put to the founder as a change of its own.


## 2026-12-07 — CI dependency scan fix

PR #37 passed its application checks but failed OSV scanning because the admin web lockfile resolved minimatch 11.0.9. The scanner identifies 11.0.10 as the fixed version. A targeted npm lockfile update changes only minimatch and its registry integrity metadata; existing ESLint and TypeScript ESLint dependency ranges accept the patch. No vulnerability suppression or CI threshold change is needed. Acceptance: a clean npm install resolves 11.0.10 and the standard local checks pass. The hosted OSV scan must be rerun because this cloud environment blocks api.osv.dev.

## Phase 22 — engineering master plan review (2026-12-08, documentation only)

Reviewed the supplied `ENGINEERING_MASTER_PLAN.md` against remote main
`1e748486e619307165fbc309fab6763da6a3320e` and added the corrected draft under
`docs/`. PR37 is merged; its original F07/F24 fixes remain closed. No application
source, dependencies, schemas, accepted ADRs or requirement decisions changed.

**Corrections and limits**

- Preserved SRS commerce/account/history decisions, existing API routes and
  ECS Fargate deployment specification; labelled deployment alternatives, tools,
  lifecycle design and stricter operational targets as proposals.
- Recorded the unresolved cloud-AI quota, IST/device-zone and stale requirement
  text conflicts without choosing silently or superseding any ADR.
- Restored install-size, reliability, performance, SMS accuracy and background
  key/capture requirements; added billing, backup/deletion and update-safety
  acceptance considerations. Added immutable source references for findings.
- PDFs/workbooks named inside the attachment were unavailable. Their figures
  remain explicitly unverified; no price, legal/Play-policy or deployed-cloud
  validation is claimed. Detailed prior Actions logs remain unverified.

**Validation**

- Remote SHA and PR37 merge metadata rechecked; baseline CI run 47859075663
  remains reported successful by GitHub. This is not this documentation PR's CI.
- Documentation checks passed: 45 local/pinned source-link targets and line
  bounds, 26 unique finding IDs, balanced code fences and `git diff --check`.
- Design-token drift check passed. `make check` then stopped because this
  environment's `/usr/bin/go` is not the Go compiler (`Go: Unknown option: vet`).
  Go tests/lint and Android/native tests were not completed locally; no full-suite
  success is claimed. No Android source changed.
- Initial npm install failed at the default cache path; retrying with a writable
  `/tmp` cache passed clean install, TypeScript checking, ESLint, Vitest (one test)
  and production build. Fresh npm audit reports zero vulnerabilities.

**Next**

Founder reviews the documentation PR and outstanding decisions in §23. Merge,
implementation and architecture changes are not authorized by this review.


## Phase 23 — complete Android dependency locks (PR #40)

The grouped Android update changed catalog versions and two library lockfiles,
but left the app and engine-bridge locks stale. For example, the app retained
Room 2.8.4, Hilt 2.60.1 and Kotlin 2.4.21 while the catalog requested newer
versions. Both Android CI jobs failed on the original PR; detailed log downloads
were unavailable in the review environment, so the lock mismatch was verified
from source rather than attributed to a specific inaccessible error message.

Updated the branch with main, then ran the existing hosted `resolveAndLockAll
--write-locks` workflow. Run 47971381212 succeeded on retry and generated the
missing app/engine-bridge updates; no lock versions were hand-edited. A temporary
branch-only workflow step committed generated locks because artifact downloads
were blocked. That step and its write permission were removed before final CI.
No application code, test expectations, checks or dependency updates were removed.

Validation: generated locks inspected and whitespace checked; the normal full CI
suite must pass on the final PR head before merge. The final check status is in
PR #40. A green lockfile workflow alone is not application/device-test evidence.
No functional requirement is marked complete by this dependency repair.


**Follow-up: compiler compatibility**

Lock regeneration exposed a second blocker. The Android check in run
48023223709 failed at `:app:hiltJavaCompileDebug`: Hilt reported metadata version
2.5.0 while its maximum supported version is 2.4.0. A temporary CI annotation
made the compiler diagnostic available through the Checks API despite blocked
log downloads. The fix retains the existing Kotlin 2.4.21 compiler plugins
instead of suppressing metadata validation or changing application code. Other
requested library updates remain. Dependabot defers Kotlin >=2.5 until Hilt
supports its metadata; revisit this constraint with the next compatible Hilt
release. Regenerate locks again after retaining Kotlin, remove temporary
diagnostics/write permissions, and require all checks on the final head.

## M4 — custom percentage preview (FR-22, F03)

The Rules screen previews a draft against the current amount to plan using the existing Go split contract. Percentages accept hundredths; invalid shares hide the previous result. The chosen badge compares the stored rule payload for Custom. Applying a draft depends on the activation and replan work (F05/F06). The editor has no repository write path.

## 2026-12-09 — React Native migration, phase 1 (ADR-0007)

Founder chose to rebuild the app in React Native before launch after an assessment estimating 4 to 6 weeks to parity and a launch move to about April 2027. Scaffolded with the Community CLI (RN 0.88.2) in `mobile/`, removed iOS files (Android only), raised min SDK to 26, kept backup exclusion and the strict network config (debug alone allows Metro cleartext), and enabled R8. The engine is reached through a Kotlin TurboModule over the unchanged gomobile AAR; the JS decoder mirrors `engine-bridge` and refuses numbers outside the safe integer range so paise cannot lose precision. Jest replays all 17 golden envelopes; the device replay through the TurboModule is phase 2. The container cannot reach dl.google.com, so the Gradle build is verified only in CI; the generated codegen spec signatures were checked locally. The Kotlin app stays until parity.

## 2026-12-09 — React Native migration, phase 2: encrypted database (ADR-0007)

Reused `android/core-data` unchanged instead of a JavaScript SQLite library: it is already tested (key wrapping, crash-safe key file, loud key loss, migrations 1 to 5), it keeps one native owner for the database that the future SMS receiver needs, and identical file, key file and Keystore alias mean the React Native build reads the Kotlin app's data when it replaces it. The module's Gradle file was rewritten in Groovy without the version catalog, with versions compatible with React Native's Kotlin 2.2 (Room 2.7.2, KSP 2.2.0-2.0.2, coroutines 1.10.2); the Room Gradle plugin is replaced by the `room.schemaLocation` KSP argument and an androidTest assets folder for the schemas. The `PayPlanStore` TurboModule mirrors the engine envelope; storage error messages are not passed to JavaScript because they can contain paths or SQL. The store bridge's 12 JVM tests were compiled and run here with Kotlin 2.2.0 against the core-data models (Room stubbed out); the Android build, Room code generation and device tests run only in CI because the dev container cannot reach dl.google.com. Risk: KSP 2.2.0-2.0.2 with AGP 9.2 relies on React Native's `android.builtInKotlin=false`.

## 2026-12-09 — MVP screens, batch 1: sign-in and onboarding

Founder shared a 7:33 concept walkthrough (kept locally in `_ref/`, gitignored) and asked for the MVP UI to follow it, with a better login. Founder chose sign-in first (Google and mobile OTP), then language; a "Continue without an account" link keeps FR-1. Sign-in is UI only: the release gateway answers "unavailable" and the debug gateway lets the screens be reviewed. Navigation is a small state stack in `app/` that the migration thread will replace with React Navigation. Screens follow the store's own enums (age bands, occupations, income types) rather than the video's labels where they differ. All amounts are parsed and shown as strings of digits; no money arithmetic in JavaScript. Tested with Jest screen tests over an in-memory store fake; the Android build runs only in CI.

## 2026-12-09 — Folder structure and import rules (ADR-0008)

Founder asked for a structure that stays easy to understand as the app grows. Chose feature folders with three light layers over textbook clean architecture, because PayPlan's domain already lives in the Go engine and per-action use-case classes would only wrap the existing JSON bridges. Moved the phase 1 and 2 code (`src/specs`, `src/engine`, `src/store` → `src/core/`; `App.tsx` → `src/app/AppRoot.tsx`; strings → `src/i18n/`) and its tests next to it; updated the codegen `jsSrcsDir`. `eslint-plugin-boundaries` 7.4 enforces the rules; `__tests__/boundaries.test.ts` lints real imports (including two throwaway feature folders it creates and removes) so the rules cannot be switched off by a config slip. The Android Kotlin code is unchanged, so codegen output is the same; CI confirms the build.

## 2026-12-09 — React Native migration, phase 3: app lock (FR-3, ADR-0007)

Ported `AppLockPolicy` and its six tests unchanged into `mobile/android/app` (package `app.payplan.mobile.lock`). `AppLock` is a process-wide object installed in `MainApplication.onCreate` over `ProcessLifecycleOwner`, so the lock follows the whole app, not the React activity; time comes from `SystemClock.elapsedRealtime`, which the user cannot change. The `PayPlanLock` TurboModule exposes synchronous `isAvailable`/`isLocked`, a promise `authenticate(title)` running `BiometricPrompt` (`BIOMETRIC_WEAK | DEVICE_CREDENTIAL`, as in the Kotlin app) on the UI thread, and an `onLockChanged` event. The enable/disable rules live in a plain TypeScript controller so they are unit tested without React; `useAppLock` wires it to the native state. No lock screen or new strings yet, to avoid clashing with the MVP screens batch that rewrites `AppRoot` and the i18n files; the screen comes with React Navigation. Codegen output for the new spec was checked locally; the Gradle build (biometric 1.4.0, lifecycle-process 2.10.0) is verified only in CI.

## 2026-12-10 — Privacy policy and terms of use (NFR-13)

The first draft (PR 43) covered only the local Kotlin build. The pages now describe the whole v1 launch scope, because they must be live on the website and in the Play listing at launch and Play's Data safety form is checked against them. Every promise in the text is listed in `docs/legal/README.md` with the requirement that makes it true and its build status, so a feature that changes or slips shows up as a row to fix before publishing. Decisions taken in the text that the SRS does not yet cover: a "Share usage statistics" switch, retention periods, and a 48-hour acknowledgement for complaints; they are flagged in the README. Operator name, address, contact email, grievance officer and court city are placeholders until the founder supplies them. Regulatory basis was checked on 2026-12-10: DPDP Rules 2025 phase in over 18 months, so the SPDI Rules still apply at launch.

## 2026-12-10 — MVP screens, batch 2: choosing a plan

Founder chose a small engine method over adding incomes in JavaScript, so `PlannableIncome` and `SummarizeRule` were added to the Go engine and exposed through the mobile JSON bridge; every amount on the rule screens comes from one `ruleSummary` call per rule. Goal dates use the calendar month's day count and the profile's goals in priority order, with Invest counting toward goals (D-3). Custom shares move in 5% steps and are basis points, not money, so their total is checked in JavaScript; the amounts come from the engine. Zero-based asks the engine what is left after each job and refuses a job that would go below ₹0. Choosing a rule writes a plan version only after the confirm dialog. Screen tests use a fake engine that replays 15 calls recorded from the real engine, so the tests cannot drift from the engine's numbers. golangci-lint in the container is older than the module's Go version; CI runs it.

## 2026-12-10 — MVP screens, batch 3: Home and a demo APK

Founder needed an installable demo the same evening covering sign-in, language, onboarding, choosing a rule and what happens after. Home sits in `features/plan` for now because it only shows the plan; it moves to `features/home` when spends and SMS arrive. The first cycle starts on the day the plan is chosen and runs for that month's length, so Home's daily amount matches the rule screens (₹675 for Arjun) until pay-day cycles land (M5). Safe to spend and the afford check come from the engine's `dailySafe` and `afford`; the floor is the profile's daily floor. There is no spends table yet, so added spends live in memory for the session. The CI debug APK loads JavaScript from Metro and cannot be shown on its own, so a `preview` build type (release settings, debug key, `.preview` suffix) is built in CI after flipping `PREVIEW_BUILD` in `src/core/auth/previewBuild.ts`, which turns on the demo sign-in gateway for that APK only.


## 2026-12-10 — React Native migration, phase 3: navigation and lock screen (FR-3, ADR-0007)

Replaced the hand-written state stack in `app/AppRoot.tsx` with React Navigation 7 (`@react-navigation/native` 7.5, `native-stack` 7.21, `react-native-screens` 4.31, which supports React Native 0.86+). `routes.ts` keeps the `Route` union and `resumeStack` from the MVP screens work and adds the param lists plus `navigationState`, which turns a saved stack into the navigator's initial state with consecutive plan screens nested under one `plan` entry, so one PlanProvider stays mounted between them. Screens still take only callback props; small route components in `app/` adapt navigation to them. Choosing a plan resets the stack so back cannot undo it. `MainActivity` passes `null` to `onCreate`, as `react-native-screens` requires, so Android does not restore stale fragments after process death. Jest now compiles `@react-navigation` (ES modules). The lock screen keeps the app mounted under it, so nothing typed is lost, and hides it from accessibility; a ref stops two prompts at once. There is no switch to turn the lock on until the Settings screen exists. The Gradle build with `react-native-screens` is verified only in CI.
## 2026-12-10 — Official website

Static site in `website/`: landing page, `/privacy` and `/terms` rendered from `docs/legal`, and `/delete-account`, which Google Play requires as a web link for account deletion. Chose a single Node build script with one dependency (`marked`) over a site framework: four pages do not need one, and every extra package is more for Dependabot, `npm audit` and OSV to track. The site loads nothing from other hosts and sets no cookies, so it keeps the privacy policy's promise of no tracking; its own CSP blocks inline scripts and styles. Hosting is GitHub Pages through a workflow that is off until the founder sets `WEBSITE_DEPLOY`, and its release build fails while any `[PLACEHOLDER]` in the legal text or `site.config.json` is unfilled, so an unfinished policy cannot go live.

## 2026-12-10 — MVP: light theme and Google account chooser

Founder tried the preview APK: the phone's dark mode turned the app dark, unlike the light walkthrough, and "Continue with Google" moved on without showing any account. The app now uses the light colours only (the Android theme is `Theme.AppCompat.Light`, the status bar icons stay dark); the dark token set stays for a later design pass. Real Google Sign-In needs a Google Cloud project, OAuth clients per signing certificate and the backend (ADR-0006), which a CI preview APK signed with a throwaway debug key cannot have, so demo builds use `AccountManager.newChooseAccountIntent` instead: the system chooser lists the phone's Google accounts and returns only the picked address. Nothing is sent anywhere. The JS spec uses the non-enforcing registry lookup so tests and hosts without the module fall back to the preview gateway.


## 2026-12-10 — React Native migration, phase 4: Settings and test parity (FR-3, FR-4)

Added `features/settings` (language and the App lock switch) and wired it from Home through the `onSettings` prop the MVP screens work added. The lock enable/disable rules moved from `features/lock` to `domain/lock.ts`, because Settings and the lock both use them and a feature may not import another (ADR-0008). The switch row stays tappable without a screen lock and explains instead, as the Kotlin screen did; availability is re-checked when the app returns to the foreground. Found while mapping the Kotlin tests: the React Native start-up sent any store failure, including a lost database key, to sign-in, which would start onboarding over locked data. It now shows "can't open your data" with Try again (ADR-0005). `docs/rn-test-parity.md` records each Kotlin ViewModel test as covered, untested or missing; the missing items need a founder decision on v1 scope.

## 2026-12-10 — App icon

The React Native app still shipped Android's template robot icon. The founder chose the "plan slice" mark from a set of options (same idea as the website logo). The foreground is a vector drawable inside the 66dp safe zone, so any launcher mask keeps the slice whole; the same drawable serves as the monochrome layer for themed icons. Legacy PNGs were rendered from the same shapes. A premium animal mark is still being explored; swapping it later only touches these resources.

## 2026-12-10 — Real Google sign-in (FR-1)

The founder created the Google Cloud OAuth clients, so the demo `AccountManager` chooser (`PayPlanAccounts`) was replaced by a `PayPlanGoogleSignIn` TurboModule on Credential Manager 1.6.0 and googleid 1.1.1, using `GetSignInWithGoogleOption` (Google's own sheet, which is what the founder expected). The token is returned to JavaScript in the session for the backend to verify later and is never logged or stored. Release builds stay on the unavailable gateway: until the server checks the token (ADR-0006, FR-97) a phone-side sign-in must not unlock anything. CI signed debug and preview builds with each runner's own debug key, so their SHA-1 changed every run and Google could never match it; a committed, non-secret `debug.keystore` fixes the SHA-1. The Web client secret the founder shared stays out of the repository; rotating it before launch is recommended. The Gradle build with the new dependencies is verified only in CI. googleid 1.2.1 was tried first but is built with Kotlin metadata 2.4, which the React Native Kotlin 2.2 compiler cannot read (CI `compileDebugKotlin` failed), so it is pinned to 1.1.1, which has the same `GetSignInWithGoogleOption` API.

## 2026-12-10 — M5 part 1: spends are saved (FR-25)

Home already had an Add spend sheet, but the spends lived only in memory and were lost on restart. They now go to a new `spends` table (Room v6, auto-migration from v5; no existing row changes). A spend keeps the bucket by name and kind as the plan showed it, so a later rule change never moves an old spend. JavaScript must not add up money, so the engine gained `Status` (`spendStatus` over the bridge): it sums the cycle's Spend-bucket spends, takes them from the Spend budget and reuses `DailySafe`; no existing number changed, and the Arjun 10 December fixture (₹622 a day) is its golden test. Spends from Save or Invest are stored but do not touch today's amount. The cycle is still the plan's first month from the day it was chosen; pay-day cycles (FR-36, FR-37) are the next part of M5. The RN CI job now checks Room schema drift like the Kotlin job; the v6 schema file is generated by the first CI build, since this container cannot reach Google Maven to run Room's compiler.

The founder found no way to change an income, fixed cost or goal once added (only remove). The cards are now tappable and open the same sheet or form filled in; saving sends the row's id, which the store already upserts, so no data path changed. An edited goal keeps its priority, an edited income keeps its own name unless its type changes, and a fixed cost keeps its paying income and end date.

## 2026-12-10 — M5 part 2: pay-day months (FR-36–FR-38)

Home used the calendar month from the day the plan was chosen. Months are now real pay cycles kept in a `cycles` table (Room v7, auto-migration; one row per pay date, so a month cannot start twice). The engine already built cycles (`cycle`); the app stores what it returns. The pay day is the salary that pays the fixed costs, else the first monthly income, else the 1st. The first month usually starts part-way: the founder chose (decision card, 2026-12-10) to share its Spend by the days left, so the daily amount equals a full month's; this is engine `FirstCycleBudget` (floor to the rupee), with Arjun's 15 November fixture (₹10,800, ₹675 a day) as its golden test. The row's `partial` flag marks that month, because a late salary also starts after the pay date and must keep the full amount. A month starts only when the user taps "Salary has come" (SMS detection comes in M6): from 5 days before the pay date (an early start closes the old month the day before, FR-38) or any time after the old month's last day (FR-37). While the salary is late, what is left is spread over 5 more days rather than offered all on one day; this is an interim choice to review with the founder.

## 2026-12-10 — M7: change the plan (FR-45–FR-50)

Plan versions were already append-only with a `reason`; M7 adds the screens and the rules for reading them. The version in force on a day is the newest-created one that has started by then (`domain/planVersions.ts`), so a later change or a cancel replaces a scheduled one without editing any row. A cancel is a new version restating the current plan from the scheduled date, with a new reason `cancel` that FR-77 does not count (Kotlin `countsAsChange`, DAO queries). A change right now stores the engine's `replan` moves next to the rule in `splitJson`; Home takes the month's Spend from the version in force when the pay month began and adds each mid-month move through a new engine `sum` method, because JavaScript must not add money. The rule part is split off again before it goes back to the engine, whose decoder is strict. Goal dates in the preview come from `simulateGoals` with this month's actual amount (old plan plus the moves) and the new plan from the next month. The CLAUDE.md goal months for these fixtures (Oct 2027, Sep 2027) also depend on November's actual saving and the phone fund, which the app does not record yet, so the app tests check the moves and daily amounts and the engine fixtures keep checking the months. The first pay month is now anchored to the first plan's start date, not the newest version's, so a change made right now never turns a full month into a partial one. If this month's spends already pass the new limit, the preview says so; taking it from Save or carrying it over (app-spec §5B step 4) is left for the month-end review work.

## 2026-12-10 — M8: month-end review (FR-51–FR-53)

The engine already had `MonthEndRollover`; the review needed spending per category and a percent without the app doing money math, so the engine gained `ByCategory` (sorted biggest first, ties by name, so map order never shows) and `PercentOf` (floor), each with a golden. A month's review is a row in a new `month_reviews` table (Room v8, auto-migration), unique per cycle, written once in a transaction that also sets the goal's saved amount, so a double tap cannot add the rollover twice. The goal's new amount is worked out by the engine (`sum`) and passed in. Home and the review now share `domain/monthBudget.ts`, which finds the month's plan versions and its Spend (part-month share, mid-month moves, and what the previous month rolled into it), so both see the same month. The review's month is the cycle before the running one, so it appears once the user confirms the salary. A Save rollover is added to the first goal not yet reached (the engine fixtures count November's ₹310 in its goal money); the founder confirmed this on 2026-12-10 (decision card); the switch is `ROLLOVER_COUNTS_TO_GOALS`. Taking an overspend from Save or carrying it over (app-spec §5B step 4) is still not offered: the review says how much was over and nothing rolls. The v8 schema JSON comes from the first CI run, as before.

## 2026-12-10 — M6: spends from bank SMS (FR-27–FR-31, FR-78)

The parser is a pure Kotlin/JVM module (`mobile/android/sms-parser`), not JavaScript, so SMS text never crosses into the JS runtime and the receiver works with the app closed (ADR-0009). Its rules (sender headers, keyword lists) are data, ready for server updates (FR-74). The DLT sender list and the 55-message corpus are synthetic, modelled on common formats of 18 banks including Federal, South Indian, CSB, Dhanlaxmi and Kerala Gramin; real anonymised SMS from the founder's banks are the next accuracy step (NFR-6). Amounts are read digit by digit into paise, never through a float. Captured items live in `sms_transactions` (Room v9) with a unique SMS hash (sender, SMSC time, body), so the live receiver and the inbox catch-up never double-count; the catch-up reads `date_sent`, the same SMSC time the receiver sees. Nothing is stored before the first unlock because the receivers are not direct-boot aware (NFR-8). The plan never changes by itself: capture only records; a spend is added or removed only by the user's answer, and a reversal of a spend already added waits for a tap. A failed payment simply cancels a debit the user had not answered, which changes nothing in the plan. Refunds match the most recent debit with the same amount and shop within 60 days; partial refunds are treated as credits for the user to place, because reducing a spend would be money math outside the engine. `match` could not be a column name (SQLite keyword), so ignore rules use `counterparty`. FR-84 (the 20:00 pay-day reminder) and FR-34 (merging with voice) are not built yet; voice does not exist. The v9 schema JSON comes from the first CI run. Gradle's `testDebugUnitTest` skips JVM modules, so CI runs `:sms-parser:test` by name.

## 2026-12-10 — M8: Ask assistant, batch 1 (FR-54, FR-55, FR-57, FR-58, FR-60)

The founder listed 30 questions with intents and a build order (`docs/ask-question-templates.md`). The router recognises all 30 from the start, so a later handler never changes routing; only the first ten have answers, and the rest say "coming soon" instead of being forced onto a near intent (for example "How much went to bills" is not "When is the next bill due"). Answers are one handler per intent family, returning data, and the screen turns that into words with i18n templates, so Pro/Buddy styles can be added without touching the numbers. Amounts are read as digits ("18k", "1.5 lakh") like `parseRupees`, with no arithmetic in JavaScript. The "save for it" option of a Not now answer needed money math, so the engine gained `FundPurchase`; the CLAUDE.md phone-fund fixture now uses it and still gives Manali Nov 2027. The month count (3) is a constant in `domain/ask/answer.ts` because the fixture uses it; it is a product choice the founder can change. The app's goal money is the salary plan alone (₹6,750 for Arjun), not the fixtures' ₹8,750 with freelance savings, so the app tests check their own engine numbers. Buy anyway records a spend in the Spend bucket because the user tapped it; nothing is paid. "What's left this week" uses the engine's 7-day figure from today, or what is left when fewer than 7 days remain, since cycles have no week ledger.

## 2026-12-10 — M8: Ask assistant, batch 2 (FR-56, FR-59, founder questions 3–30)

The router already knew all 30 intents, so batch 2 added handlers and the details some questions carry (a category, a month, a rule, a fixed cost, how many days late). The handler table is now a complete `Record<Intent, Handler>`, so the compiler refuses a missing answer; the "coming soon" path is gone. Every amount still comes from the engine: "₹500 a day" is the engine `sum` of the days left, a new EMI or a different rent is `sum` then `ruleSummary` before and after, a goal by a month is `checkGoalDate`, the streak groups spends by day with `byCategory`. JavaScript only picks, compares and counts days. "How was last month?" reuses the month-end review; that hook now works the review out even for a closed month (the screen still shows "already closed"). Two answers are approximations by design and say so: bills "due so far" (PayPlan cannot see payments) and repeat payments (same shop or person and amount in both months; a Plus feature once billing lands). Pro/Buddy was already a profile column (`persona`, default `pro`), so only a store call `profile.setPersona` was added (Kotlin validates the value); Buddy overrides the wording of the common answers and falls back to Pro elsewhere. Voice uses a new `PayPlanSpeech` TurboModule: `SpeechRecognizer.createOnDeviceSpeechRecognizer` only (Android 12+), so audio never goes to a server, which is stricter than the privacy policy's "phone's speech service"; older phones type instead. Replies to a spoken question are read aloud once with `TextToSpeech`. The module is built only in CI. The month-to-date answers use a full month's daily figure for before → after previews ("A day over a full month") so they are not mixed up with today's amount.

## 2026-12-11 — fonts, clearer bank SMS, month card and monthly report (FR-53, M9)

The founder tried the preview build and asked for a font choice; the app had never set one, so the handwritten look on their phone was the phone's own font. Four choices now: the phone's font (default, so nothing changes for anyone who skips), Inter, Plus Jakarta Sans and Source Serif. Lora was the first classic pick but has no ₹ sign, and a rupee drawn in a fallback font looks broken; Source Serif 4 has it. The fonts are font-resource families registered with `ReactFontManager.addCustomFont`, so `fontWeight` picks the right file instead of a faked bold; Android 8–8.1 still fakes weights for custom families. Malayalam is not in these fonts and falls back per letter to the phone's Malayalam font. The choice is a profile column (`font`, Room v10, auto-migration with a default), validated in Kotlin; an unknown stored value reads as the phone's font. The v10 schema JSON was written by hand from v9, with Room's identity hash computed the way Room's compiler does (`SchemaIdentityKey`; the script reproduces the committed hashes of v1–v9). Room's drift check does not catch a wrong hash in a hand-written file, because it compares only the tables, so the hash was checked this way.

On the bank SMS list the founder read "Always for RUBEENA" as a setting for the bucket, then saw nothing change on Home. Two causes: the switch only ever applied to Don't track (app-spec §5A), and the SMS were from November while Home shows December, so the spends were saved to November. The switch is replaced by a separate **Never track …** button, and after a tap the list says where the spend went and that it counts in the other month. The inbox catch-up now starts at the current plan month rather than 35 days back, since an older SMS cannot change the running month. Items already waiting from before it are grouped with a **Don't track them** button; nothing is skipped without the tap.

Month end: the share card is now a picture (1080 × 1350) drawn in Kotlin from text the JS builds, so the "no rupee amounts" rule is checked in a JS test on the card's content. The monthly report is an A4 PDF from Android's `PdfDocument`, with the review's own formatted numbers; no new library. Files go to `cache/share` and out through a FileProvider limited to that folder; the file name is sanitised in Kotlin. Both modules are built only in CI.

## 2026-12-11 — M14: Scan & Pay (FR-68–FR-70)

The QR is read with Google's code scanner (Play services) instead of a React Native camera library: no camera permission, no dependency on RN 0.88 support, and PayPlan only gets the QR text (ADR-0010). The hand-off uses the standard UPI intent through a chooser; Kotlin refuses anything but a `upi://pay` link with a payee address. A merchant QR with a fixed amount is passed on byte for byte because it may be signed; an open QR gets the typed amount (digits moved, no arithmetic) and `cu=INR`. UPI apps often return no result, so the user's own "Yes, I paid" adds the spend, not the UPI app's reply; the reply is only shown as a hint. The hand-off is recorded before the UPI app opens, so a payment left unanswered (the app was closed) still asks later. FR-70 matching lives in the encrypted store, next to SMS capture: a normal debit with the same amount within 2 minutes before to 3 days after the hand-off confirms the oldest waiting payment and is stored as tracked to its spend, so it is neither asked about nor counted twice; an SMS that came first is matched on "I paid". Shop names are not compared because banks write them in too many ways. Undoing a match keeps the spend. The budget check reuses Home's engine afford check on Spend left; the FR-68 acceptance numbers (₹2,400 → ₹1,860, ₹240 → ₹186 a day over 10 days) were recorded from the real engine into the test fixture. Billing is M12, so `core/entitlement` is a one-file stub that reports the trial; Free's upgrade prompt is tested by injecting Free. No engine number changed. The table is Room v11 (v10 is the font column that landed first); its schema JSON comes from the CI log. FR-69's real-phone acceptance (GPay, PhonePe, Paytm) is still to do.

## 2026-12-11 — money alerts and quiet hours (FR-42–FR-44, FR-84)

Alerts need figures that only the app works out (Spend with this month's changes, rollovers and the part-month share), but they must fire with the app closed. Rather than run JavaScript in the background or copy that logic into Kotlin, the app plans every alert whenever Home's figures change and hands the phone a finished list: id, time, title and body. That is safe because spends only enter a bucket through a tap in the app (bank SMS wait for an answer), so the figures cannot change while the app is closed; the weekly summaries are worked out for their own Sunday (days left that day). Kotlin only stores, sets alarms and shows. The schedule holds amounts, so it is a file in `noBackupFilesDir` encrypted with its own Keystore key (`payplan_alerts_kek`, same wrapper as the database key, ADR-0005); settings and the "already sent" memory hold no money and sit in private preferences. No Room change, so this does not collide with Scan & Pay's v11.

Choices to confirm with the founder: the 80% and 100% alerts follow Home's Spend figure (all Spend-kind buckets together), since that is the only bucket spends are measured against; each fires once a month even if spends are removed and added again. Bill reminders go out at 9 AM the day before; fixed costs repeating every 2, 3, 6 or 12 months are skipped because the app stores no due month for them. The pay-day alert is the FR-84 reminder at 20:00 and is skipped when any bank SMS credit came in from 5 days before (FR-38's early window); without SMS tracking it always fires unless the month was started. Quiet hours default to 10 PM to 7 AM; alerts inside them wait until they end. Alarms are inexact (`setAndAllowWhileIdle`), so an alert may come a few minutes late, but no exact-alarm permission is needed. A restart or an app update clears alarms: the receiver sets them again from the saved file and shows any missed in the last 6 hours.

`useHome` now returns one memoised object per change of figures, so the alert planner runs only when something changed rather than on every render. New engine calls in the tests (`percentOf`, `sum`, `dailySafe` on new inputs) were recorded from the real Go engine into `arjunEngine.json`. The Kotlin parts are built only in CI; `Alerts` (JSON, restart and FR-84 skip rules) has JVM unit tests, run locally against the real `org.json`.

## 2026-12-11 — add a spend by voice (FR-26)

The founder asked whether voice spend entry was done; PR 66 had voice only in Ask, so it was built next. Home's **Add by voice** reuses the on-device `PayPlanSpeech` module (Android 12+, audio never leaves the phone) and hides itself where there is no on-device recogniser. `domain/spokenSpend.ts` reads the text with the same digit-only amount reader as Ask (`amountIn`: "2k", "1.5 lakh", "₹1,250"), a category from English and Malayalam words, "from savings / invest" for the bucket, and the note from what follows "on / for / at". The sheet is filled from what was heard and the amount box gets the paise back as text by slicing digits, so no money math happens in JavaScript; the user can fix anything and nothing is saved until Add, so the plan never changes without a tap. FR-26 also mentions marking cash or UPI; spends have no payment-method field yet, so that part waits (status 🟨). Voice and SMS merging (FR-34) is still not built.

## 2026-12-13 — Scan & Pay CameraX + bundled ML Kit scanner (FR-68)

Testing the preview APK on a real Xiaomi phone hit `PayPlan keeps stopping` on **Scan a UPI QR** and showed no Camera toggle in Android App Settings: `play-services-code-scanner` relied on Play services downloading `barcode_ui` dynamically and had no `CAMERA` permission or R8 keep rules, throwing on the UI thread in `PayPlanScanPayModule.scanQr`. Replaced `play-services-code-scanner` with CameraX (`1.4.2`) + bundled ML Kit (`com.google.mlkit:barcode-scanning:17.3.0`) inside a non-exported `QrScannerActivity`, declared `CAMERA`, checked/requested permission in `core/scanpay/index.ts` before opening the camera (with an **Open phone settings** fallback when denied), wrapped `scanQr` / `payWithUpiApp` activity launches in `try/catch`, and added R8 keep rules for Camera2 + ML Kit (ADR-0010). `UpiHandOff` and the `upi://pay` intent chooser stay unchanged once a QR is read.

Follow-up on the R8-minified preview APK: `MlKitInitProvider` crashed on startup (`Unsatisfied dependency ... ExecutorSelector`) because `firebase-components`' own rule only kept the class name without `<init>()`, causing R8 full mode to strip the constructors from `CommonComponentRegistrar` and `VisionCommonRegistrar`. Kept `<init>()` and `getComponents()` on all `ComponentRegistrar` implementations in `proguard-rules.pro`.

Later added gallery QR import (`scanQrFromGallery`) both as a **Choose QR from gallery** button on `ScanPayScreen` (no camera permission needed) and as a **From gallery** pill inside `QrScannerActivity`. Reuses `QrPickerIntent` (`ACTION_PICK_IMAGES` when available, else `ACTION_OPEN_DOCUMENT`, zero storage permissions) and `QrImageScanner` (downsamples high-MP photos to <=2048px on `ImageDecoder` and reads the QR on-device with bundled ML Kit).

## 2026-12-13 — edit income, fixed costs & goal after onboarding; 1-goal v1 cap

After onboarding, there was previously no navigation route or Settings entry to add or edit incomes or fixed costs (for instance after tapping "I have no fixed costs" during initial setup). Added `setupIncome` and `setupFixed` routes plus **Your plan** rows (Income, Fixed costs, Goal) in `SettingsScreen`, reusing the onboarding screens with `finishing = true` so `onboardingStep` remains `'done'`. Also subscribed `PlanProvider` to `onStoreChanged` (`inputs`, `profile`, `plan`) so Home and rules recalculate automatically on return, added the `Income − Fixed costs` breakdown and `₹0` edit actions on `RuleListScreen` (plus keeping Settings reachable from `HomeScreen` on shortfall), and enforced the founder's v1 cap of `MAX_GOALS_V1 = 1` goal on `GoalScreen` (5 planned for v2).

## 2026-12-13 — Voice listening modal, error surfacing & standard speech fallback (FR-26, FR-59)

On real Indian Android phones without manually downloaded offline `en-IN`/`ml-IN` speech models, `PayPlanSpeechModule` only allowed Android 12+ on-device recognition and swallowed all `RecognitionListener.onError` codes into `null`. Added `SpeechRecognitionSupport` (tested on JVM) to map speech error codes cleanly (`permission_denied`, `no_speech`, `network`, `unavailable`) and fall back once to `SpeechRecognizer.createSpeechRecognizer` when on-device initialization/pack fails, while streaming `onPartial` transcripts and adding `cancelListening`. On the RN side, shared `useSpeechCapture` and `VoiceListeningSheet` power both **Add by voice** (Home) and **Speak** (Ask) with live transcript preview, stop/cancel buttons, and actionable error messages.

## 2026-12-13 — allow Emergency fund + 1 personal goal in v1 (FR-15, FR-92)

Previously `GoalScreen` counted `emergency_fund` against `MAX_GOALS_V1 = 1`, forcing `[Emergency fund] OR [personal goal]`. Aligned with `FR-92` (`1 goal + EF`) and founder clarification: `atLimit` now counts only goals where `preset !== 'emergency_fund'`, and the Emergency fund card remains available whenever `!hasFund && !fundDismissed && o.emergencyFund !== null`. Users can add Emergency fund + 1 personal goal (e.g., Manali) in either order, while adding a 2nd personal goal stays blocked until v2.

## 2026-12-13 — Cash / UPI payment method on spends (FR-26)

Completed the remaining Cash/UPI tagging piece of FR-26 (`spends.paymentMethod` in Room schema v12 via `AutoMigration(from = 11, to = 12)`, `PaymentMethod` enum in `core-data`, `StoreJson` serialization, `ScanPayments` setting `'upi'`, and `parseSpokenSpend` detecting English/Malayalam Cash & UPI keywords). `HomeScreen`'s `SpendSheet` now shows **Cash** / **UPI** chips prefilled from voice input and editable before tapping **Add**, and `SpendRow` displays the method alongside the bucket/category.

## 2026-12-13 — Bank SMS Duplicate Merge, ATM Cash Wallet, Credit Cards & Weekly Unsorted Reminder (FR-33, FR-34, FR-35)

Completed the remaining M6 bank SMS intelligence and safety workflows across Kotlin, Room v13, alerts, and React Native:
- **Duplicate merge (`FR-34`):** `SmsInbox` now performs symmetric ±2h (`7,200,000 ms`) same-amount merge checks between non-cash `manual` spends (`SpendDao.findMergeCandidate`) and waiting normal bank debits (`SmsDao.findManualMergeCandidate`). Whichever arrives second links to the existing spend in a single Room transaction so totals never double-count; explicit `cash` spends and ATM withdrawals are excluded, and undoing the SMS later preserves the manual spend while unlinking `spendId`.
- **ATM Cash Wallet & Credit Cards (`FR-35`):** `SmsParser` gained `SmsInstrument` (`Bank`, `Atm`, `CreditCard`) and credit-card bill skip rules (`OwnTransfer` for `"credit card bill"`, `"card payment"` etc.). ATM debits default to `SmsStatus.Wallet` (without adding a `Spend`), while users can still Undo/reassign them from Answered history or move a debit to the wallet from `SmsItemCard`. Home calculates Cash Wallet deposits and Cash spends strictly through Go (`math.spendStatus`), rendering a separate Cash Wallet card with `+ Cash spend` preselecting `paymentMethod = 'cash'`. Credit-card swipes carry the `Credit card` tag and enter Spend normally on the swipe date.
- **Weekly Unsorted Reminder (`FR-33`):** `SmsReviewScreen` surfaces individual `unsorted` records with **Done** (`sms.dismissUnsorted` -> `done`), and `planAlerts` schedules weekly Sunday 19:00 `sms_unsorted` alerts when SMS tracking is enabled. `AlertReceiver` evaluates live `waiting().size + unsortedCount()` at alarm fire time to avoid stale notifications, opening `payplan://sms` cleanly when tapped. Room schema bumped to v13 (`AutoMigration(from = 12, to = 13)`, `13.json` committed).

## 2026-12-13 — Non-monthly bill reminders & alert delivery-state fix (FR-42, FR-43)

- **Non-monthly bill due months (`FR-43`):** Added nullable `nextDueYearMonth` (`YYYYMM`, Room v14 `AutoMigration(13→14)`, `14.json` exported via KSP) on `fixed_costs`, exposed across `FixedCost` / `StoreJson` / `types.ts`, picked via the existing `MonthSheet` whenever `repeatMonths > 1` in `FixedCostSheet`, and stepped forward by `repeatMonths` inside `billDueDays`. Existing bills without a due month remain valid and skipped safely.
- **Alert delivery-state fix (`FR-42`):** Fixed `useAlertsSync` marking 80%/100% limit alerts in `memory.sent` before confirming notification permission or calling `device.show`. Now `device.allowed()` and `device.ask()` gate delivery, `memory.sent` is written only after `show` + `schedule` succeed, and `useAlertSettings` triggers `onChanged()` when `AppState` returns active with notifications enabled.

## 2026-12-13 — Goal-Date Correction & User-Editable Daily Floor UI (FR-17, FR-18)

Wired the Go engine's `CheckGoalDate` into `RuleDetailScreen`, `CustomSplitScreen`, and `HomeScreen` via `domain/goalCheck.ts`, `useGoalCheck.ts`, and `GoalCheckCard.tsx`. Any goal with a `targetYearMonth` is now checked against the rule in force or under preview: `on_track` confirms the date, `standard_rule` offers a one-tap switch (with confirm dialog during onboarding or `ChangePlanScreen` before→after once active), `custom_split` applies the exact-amount `CustomAmounts` split or opens `CustomSplitScreen` prefilled with `approxPercent`, and `later_date` explains the daily floor protection (`FR-18`) with **Edit goal** and **Keep my plan** actions. Added `profile.setDailyFloor` in `ProfileRepository` / `PayPlanStore` / `SettingsScreen` so users can customize the default ₹200/day comfort floor (`D-5`) and see an immediate warning on `CustomSplitScreen` if sliders drop Spend/day below it. All test assertions use responses recorded from the real Go engine in `arjunEngine.json`.

## 2026-12-14 — Variable Salary & Fixed-Cost Shortfall (FR-39, FR-40)

- **Go engine (`cycle_income.go`):** Added `ResolveCycleIncome` (and `cycleIncome` mobile handler + golden contracts) so every variable-salary calculation (`exact`, `lower`, `extra` with `goals`/`spend`/`ignore`, and `shortfall` below fixed costs) runs in Go with zero TypeScript money math.
- **Room v15 (`cycles`):** Stored `actualIncomePaise`, `bonusChoice`, and `coverShortfallFromSavings` on `cycles` via `AutoMigration(from = 14, to = 15)` (`15.json` schema committed) plus `cycle.updateIncome`, leaving `income_sources` untouched so the usual salary never gets overwritten by a single uneven month.
- **UI & safety (`SalaryConfirmSheet`, `HomeScreen`, `SmsReviewRoute`):** Added confirmation/adjustment for variable pay (offering **Wait for the rest** on two-part pay vs **Start with what came**, and **Goals (Save)** / **Spend** / **Ignore** on extra pay with explicit Invest/Save/To-goals breakdown) and fixed-cost shortfall recovery (exact gap, explicit non-moving-money copy, **Edit fixed costs**, **Update income**, **Use your own savings**). Full **"No income" mode** stays deferred to its own PR (`docs/traceability.md`).

## 2026-12-14 — Bill & Receipt Photo Storage (FR-106, M13)

Added on-device Bill & Receipt Photo Storage across Kotlin (`core-data` Room v16 + `PayPlanReceiptModule`) and React Native (`features/receipts`):
- Camera captures and gallery picks are downscaled to at most `1600px` on the long edge and JPEG-compressed (adaptive quality and dimensions, under 200,000 bytes) into app-private `filesDir/receipts/`, enforcing canonical path containment for sharing via `FileProvider` and deletion so files outside `receipts/` can never be touched.
- Encrypted SQLCipher Room schema v16 (`ReceiptEntity` with optional `spendId`, merchant, integer-paise amount, category, warranty date, note) lets users attach bills directly from **Recent spends** or open **Bills & receipts** from Home to search, preview, share, or remove stored bills. Gated cleanly behind `core/entitlement` (`free` shows the upgrade message; `trial`/`plus` unlocked). Receipt OCR auto-fill stays v2 per SRS.

## 2026-12-14 — Insights, Recurring Detector & Forecasting (M15)

Built on-device spending insights, recurring charge detection, and 6-month savings forecasting in Go (`engine/insights.go`, `insights` mobile handler + golden contract) and React Native (`features/insights`):
- Every delta, share %, savings rate %, bar progress %, and goal projection stays inside Go integer paise (`ComputeInsights`), keeping zero money arithmetic in JavaScript per ADR-0007.
- `InsightsScreen` compares the active cycle against the previous cycle, highlights category shares, surfaces repeated merchant+amount charges across days (`recurring`), and visualizes 6 months of goal savings growth (`trial`/`plus` unlocked, `free` upgrade screen).

## 2026-12-14 — Combined local preview

- Home shows the logging streak for the current cycle, monthly paydays and scheduled bills. The Android widget displays the latest Home amount and remaining days. Its local snapshot is encrypted with a dedicated Keystore key. App lock hides the amount. On a later day the next widget refresh falls back to opening PayPlan until Home recomputes the plan.
- Insights compares category totals with the previous cycle. The optional six-month scenario holds the current budget constant and repeats the previous full cycle’s Spend expenses. Unused budget increases savings, and overspending reduces contributions to a floor of zero. A missing, empty or partial comparison skips this scenario.
- Settings offers confirmed CSV sharing and confirmed erasure of PayPlan data on the phone. The CSV includes all recorded spends, plan inputs, the current cycle and the 50 latest Scan & Pay records. It contains private information in plain text. External copies, the original gallery photos and remote accounts remain outside local erasure.
- Receipt metadata uses the encrypted database. JPEG files use app-private storage. Pack attachments, cloud backups, cross-device restore and server account deletion remain open.

## 2026-12-16 — Per-goal monthly allocation breakdown & roadmap (FR-16)

Exposed the Go engine's existing month-by-month goal simulation (`engine/goals.go`) so PayPlan can explain how and when monthly savings reach each goal in priority order without mutating `savedPaise` or changing approved `GoalDate` results:
- **Shared deterministic Go path:** Refactored `SimulateGoals` to delegate to `SimulateGoalsBreakdown` (`GoalBreakdownVersion = 1`, additive `"simulateGoalsBreakdown"` handler in `engine/mobile/mobile.go`), preserving `"simulateGoals"`, D-3 Invest counting, Q-E target month rules, overflow/range checks, and `engine/insights.go` untouched. Returns `goalId` (when supplied), validated `goalIndex`, per-month `openingSaved`, `plannedContribution`, `projectedClosing`, `remaining`, and `unallocatedPool`.
- **Free per-goal roadmap UI:** Extended `PlanMath.simulateGoalsBreakdown`, `useHome.loadGoalRoadmap`, `GoalDates`, and `GoalRoadmapSheet` from `HomeScreen`. Future allocations are labelled projected only, higher-priority goal ordering is explained directly, and schedule assumptions (including full first-cycle savings assumed when capacity is unknown) remain visible without requiring a paid Insights plan or writing any ledger data.
- **Verification:** Covered acceptance figures (`₹7,500 + ₹2,000` in Dec, `₹3,000` + `₹6,500` unallocated in Jan), duplicate names, priority reorder, zero savings, already-completed goals, overflow validation, adjusted salary schedules, horizon limits, and Q-E/D-3 rules across `engine/goals_breakdown_test.go`, `engine/mobile/testdata/golden/simulate_goals_breakdown.json`, `mobile/src/domain/plan.test.ts`, and `mobile/src/features/plan/plan.test.tsx`.

## 2026-12-16 — Authoritative goal savings ledger, withdrawals, reversals & confirmed rollover (Task 04, FR-14, FR-52)

- **Authoritative ledger (`goal_contributions`, Room v17, `MIGRATION_16_17`):** Every rupee in `goals.savedPaise` is now backed atomically inside SQLCipher transactions by `GoalSavingsLedger` (`opening`, `contribution`, `withdrawal`, `correction`, `rollover` in integer paise, unique `idempotencyKey` replay guard, `reversedEntryId` double-undo guard, `0 <= balanceAfterPaise <= targetPaise`, `cycleId` tracking). `MIGRATION_16_17` preserves every existing goal balance, reconciles prior `month_reviews` Save rollovers once (`rolloverConfirmed = 1`), and logs migrated opening remainders with `occurredAtEpochMs = NULL` so zero historical dates are invented.
- **Founder-approved policies:**
  1. **Month-End rollover (`FR-52`):** Closing with `rolloverTo = 'save'` requires explicit user confirmation (*"I set aside ₹X externally for \<Goal\>"*) to record an idempotent `rollover` ledger entry and credit `Goal.savedPaise`; unchecked closures save `month_reviews` without altering `Goal.savedPaise`.
  2. **Excess & target reductions:** Preserved `SavedAboveTarget` (`0 <= savedPaise <= targetPaise`), rejecting deposits or target reductions below recorded savings until excess is withdrawn or target adjusted.
  3. **Delete vs archive:** Goals with saved funds, ledger rows, or rollover references soft-archive (`status = 'archived'`), preserving ledger history while freeing active v1 slots; unused goals hard-delete.
- **Available-funds accounting boundary:** `Goal.savedPaise` (`goal_contributions`) represents externally set-aside reserves only. Recording a goal saving or withdrawal never writes a `Spend` row or alters current-cycle `Safe to Spend`, while spending does not reduce recorded `Goal.savedPaise`. Projected plans (`SimulateGoalsBreakdown`, `useHome`, `useInsights`, `useAsk`, `useGoalCheck`) refresh reactively via store invalidation (`"inputs"`, `"ledger"`) starting from the recorded `savedPaise`. Later cash-balance / net-cashflow features must treat `SUM(goal_contributions)` strictly as earmarked goal reserves rather than double-counting planned Save allocations.
- **UI & export:** `GoalScreen` keeps `savedPaise` read-only when editing an existing goal; `GoalDetailScreen` and `GoalRoadmapSheet` embed the Free-tier `GoalSavingsPanel` (external-transfer instruction, current-cycle net/inflow/outflow summary, record/withdraw/undo, idempotency replay guard); CSV/XLSX exports include `goal_contributions`.

---

## 2026-12-16 — Available-money accounting & shared cycle calculation (ADR-0011, Task 06)

Implemented the founder-approved Task 05 accounting model (`docs/adr/0011-available-money-accounting.md`) across the Go engine, encrypted Room v18 store, shared TS reconciliation layer (`domain/cycleAccounting.ts`), and every safety-critical spending, goal, and alert consumer without touching Estimated-mode golden outputs or mutating `income_sources` / `goals.savedPaise` automatically:
- **Go integer-paise engine (`engine/funded.go`, `engine/goalcheck.go`):** Added `FundedSpendStatus` (`fundedCycleStatus` mobile bridge) and optional `FirstMonthPool` on `CheckGoalDate`. Preserves `nil` (`Estimated`) vs confirmed `₹0` (`Funded`), clamps negative effective spend to `₹0`, respects sub-₹200 comfort floor when cash constrains `fundedCapacity`, counts post-snapshot credit card swipes immediately, and prevents double-counting pre-snapshot spends (`includedInSnapshotId` or `<= asOfEpochMs`), settled snapshot bills, in-scope ATM withdrawals, refunds matched to deleted post-snapshot debits, and `goal_contributions` (`outside_scope`, `in_scope_earmark`, `returned_to_scope`).
- **Encrypted Room v18 & Store (`PayPlanDatabase`, `MIGRATION_17_18`, `PayPlanStore`):** Added `balance_snapshots`, `snapshot_bill_items`, `CycleEntity.{cycleState, waitingForRest}`, `SpendEntity.includedInSnapshotId`, `GoalContributionEntity.cashImpact`, and `PaymentMethod.CreditCard` (`credit_card`). Forward-only migration preserves existing rows cleanly; new salary cycles auto-expire prior cycle snapshots back to Estimated mode unless replaced.
- **Shared cycle calculation & cross-screen consistency (`domain/cycleAccounting.ts`, `AvailableMoneySheet`, `PlanReadyScreen`, `HomeScreen`, `AddExpenseScreen`, `AskScreen`, `ScanCheckScreen`, `alerts.ts`, `exportCsv.ts`, `exportWorkbook.ts`):** Added optional onboarding & Home **Update available money** flow with live before → after preview, unpaid bill checkboxes & one-tap settlement, stale/pending-SMS uncertainty banners (never claiming live bank verification), and unified `effectiveSpendLeft` / `daily` consumption across Home, Add Spend preview, Ask, Scan & Pay, Goal Check (`firstMonthPool`), Goal Roadmap, CSV/XLSX exports, and `low_funded` cycle alerts.
- **Testing note:** Fixed a cycle memory retention bug discovered while unit-testing `low_funded` (`alerts.ts` previously filtered `memory.sent` solely by `limitPrefix`, which would have dropped `low_funded:<cycle>` across syncs) and preserved FR-39 two-part salary `"Wait for the rest"` semantics in `SalaryConfirmSheet` (`onClose` leaves the active cycle untouched without prematurely starting a new cycle row).

---

## 2026-12-17 — Cross-feature financial calculation audit & unification (Task 07)

Audited every financial calculation path across Go (`engine/{insights,afford,replan,rollover,goalcheck,funded}.go`) and React Native (`useHome`, `usePlan`, `useGoalCheck`, `useChangePlan`, `useMonthEnd`, `useAsk`, `useInsights`, `useScanPay`, `alertsSync`, `AppRoot`, and export hooks) and eliminated every remaining divergence:
- **Home vs Month-End Review (`resolveCyclePlan`):** `useMonthEnd` previously resolved past cycles using today's `math.summary(base.toPlan, ...)` and ignored `actualIncomePaise`, `bonusChoice`, and `coverShortfallFromSavings`. Extracting `resolveCyclePlan` into `domain/cycleAccounting.ts` gives Home and Month End a single path (also adding `'ledger'` subscription in `useMonthEnd`).
- **Goal Check & Change Plan (`firstMonthPoolForCycle`, `useChangePlan`):** Unified `GoalCheckScreen` with `HomeScreen` via `firstMonthPoolForCycle`; updated `useChangePlan` to fail safely when `base === null` instead of staying loading, and aligned `goalsBefore`/`goalsAfter` Month 0 schedules with Funded/variable current cycles while keeping hypothetical previews separate from saved versions.
- **Ask & Insights (`useAsk`, `answer.ts`, `more.ts`, `useInsights`, `AppRoot`):** Passed current-cycle `goalSchedule` cleanly into `Ask` ("Save for it", `goalTopUp`, `whatIfRate`) and allowed `Ask` to answer during confirmed shortfall recovery (`coverShortfallFromSavings`); unified `ForecastRoute`, `SubscriptionsRoute`, and `InsightsRoute` with `insightsPlanContext` (`actualIncomePaise` + `ready` guard so `Insights` waits for `plan` and `home` before fetching).
- **Exports (`domain/exportSnapshot.ts`, `useLocalData`, `useToolsData`):** Extracted `collectExportSnapshot` / `shareExportSnapshot` so Mint Reports exports match Settings exports byte-for-byte (including `goal_contributions` and `balance_snapshots`).
- **Verification note:** `parity.test.tsx` also caught `PlanMath.simulateGoals` returning `undefined` instead of `null` on a malformed `{}` mock response; guarded with `?? null`.

---

## 2026-12-17 — Month-end, plan previews, Ask, goal checks & Insights alignment (Task 08)

Aligned remaining cross-surface assumptions, labels, async race guards, and widget privacy protections:
- **Insights (`engine/insights.go`, `useInsights.ts`, `InsightsScreen.tsx`, `ForecastScreen.tsx`, `AppRoot.tsx`):** Excluded `OutsideSpend` from `CurrentTotal`/`PreviousTotal`/`Categories` so Spend comparisons match Home/Month-End/Ask; extended `InsightsInput` additively with `FutureGoalsPerMonth`, `GoalSchedule`, `PreviousSpendBudget`, and `PreviousGoalsPerMonth` without changing approved `start.AddMonths(1)` forecast bars or `SimulateGoals` (`start`) dates; avoided fake 30-day lookbacks before a prior cycle exists; guarded `useInsights` against out-of-order async responses; fixed `ForecastScreen` falling back to 1-month savings as a 6-month total when unloaded; labelled partial cycles and forecast vs goal timelines cleanly in EN/ML.
- **Month-End, Ask & async state (`useMonthEnd.ts`, `MonthEndScreen.tsx`, `useAsk.ts`, `more.ts`, `usePlan.tsx`, `useHome.ts`, `GoalsOverviewScreen.tsx`):** Added cycle-recorded goal contribution & missed-amount readouts (`currentCycleGoalSaved`) and explicit historical input qualifiers on `MonthEndScreen`; added duplicate-tap locking on `useMonthEnd.close`; passed `firstMonthPool` into Ask's `whatIfDate` (`Q18`) and synced `GoalsOverviewScreen`'s monthly pool with `firstMonthPoolForCycle`; added monotonic sequence guards in `usePlan` and `useHome`.
- **Widget protection (`AppRoot.tsx:WidgetRoute`, `WidgetPreviewScreen.tsx`, `useWidgetPreview.ts`, `useLocalData.ts`):** Replaced static `WidgetRoute` placeholder values with live `PlanProvider` + `useHome` state, clearing the OS widget and hiding amounts (`—`) on App Lock, failed/unready plan state, or local data erase.

---

## 2026-12-17 — Home layout & navigation refinement (Task 10)

Refined the existing local Mint Home and navigation shell without rebuilding it or touching financial math:
- **Home hierarchy & safe failure recovery (`HomeScreen.tsx`):** Placed `VoiceEntry` right beneath `HomeActions` and elevated `GoalDates` / `GoalCheckCard` above the recent-spends list; kept `anchors.current.activity` measured when empty; added `MintHeader` + `home-retry` on `home.failed` so users can retry or open Settings with zero stale numbers displayed; enlarged `home-ask-name` touch target to `minHeight: 44`.
- **Bill due date vs payment status & logging streak clarity (`HomeCalendar.tsx`, `CalendarScreen.tsx`, `en.ts`, `ml.ts`):** Added a next upcoming bill/payday preview (`home-next-event`) to `HomeCalendar`, added explicit EN/ML notices that `"Bill due"` indicates scheduled due dates only (never automatic payment confirmation), and clarified that `logging streak` counts expense-logged days rather than budget adherence.
- **Footer/touch accessibility & verification (`MintKit.tsx`, `HomeActions.tsx`, `homeNav.test.tsx`):** Added `accessibilityLabel` and `adjustsFontSizeToFit` on `MintBottomNav` tabs and `HomeActions` tiles for small viewports and large Malayalam text; verified zero-goals, overspend, Malayalam locale, failure state, calendar, and LockScreen privacy in `homeNav.test.tsx`.
