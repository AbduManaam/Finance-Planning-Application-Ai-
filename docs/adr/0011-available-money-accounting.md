# ADR-0011: Available-money, obligation & partial-cycle accounting

- Status: Accepted (2026-12-16, approved by the founder for Task 05 → Task 06)
- Covers: Task 05–06; FR-14, FR-16–18, FR-25–26, FR-31, FR-35–44, FR-46–54, FR-68–70; ADR-0003, ADR-0007

## 1. Purpose

Separate three distinct concepts cleanly without ever mixing `income_sources` or `CycleEntity.actualIncomePaise` (received salary) with remaining bank/cash balance:

1. **Plan budget (`R_budget`):** What the user's chosen rule allocates for this cycle's Spend bucket (prorated via `FirstCycleBudget` on partial first cycles in Estimated mode, adjusted for `"change now"` moves, `toNextSpendPaise` rollover, bonus `spend`, and all current-cycle Spend outlays).
2. **Funded capacity (`F_cap`):** What real user-reported liquid money can actually cover today after deducting outstanding obligations and protected/remaining goal savings held inside those funds. Expected unreceived salary is **never** included.
3. **Recorded goal reserves (`Goal.savedPaise`, `goal_contributions`):** Externally set-aside or earmarked reserves backed by the Room v17 contribution ledger.

## 2. Modes (Unknown vs Confirmed ₹0)

- **Estimated Mode (default / fallback):** Active when no `balance_snapshots` row is `active` (no snapshot taken, cleared by user, or auto-expired on next cycle start). Preserves `FirstCycleBudget` partial proration and every existing golden fixture unchanged.
- **Funded Mode:** Active when the user records an available-money snapshot (`reportedBalancePaise >= 0`, `status = 'active'`). Confirmed `₹0` (`reportedBalancePaise = 0`) yields `₹0` funded capacity and `₹0/day`; skipping or omitting a snapshot stays in Estimated Mode.

UI always labels user-reported figures clearly (*"Based on your ₹X check on <date>"*, never *"live-verified bank balance"*, and *"Estimated from your plan"* when skipped or expired).

## 3. Core Integer-Paise Formulas

All money math runs in Go (`engine/funded.go`, `int64` paise, whole-rupee flooring per ADR-0003):

- **Adjusted funds:**
  `F_adj = F_0 + Δ_income_post + Δ_refunds_post - Δ_outflow_post - Δ_ccReserve_post + Δ_goalReturn_post`
  (Only events strictly after snapshot timestamp/cut-off and not marked `includedInSnapshot` modify `F_0`.)
- **Once-only deductions included in scoped funds:**
  `D_total = O_unpaid_now + P_periodic + G_protected_inScope + C_goal_remaining`
  - Paying an unpaid bill after the snapshot reduces both `F_adj` and `O_unpaid_now` (`₹0` net change).
  - Recording a goal contribution after the snapshot either reduces `F_adj` and `C_goal_remaining` (`outside_scope` → `₹0` net) or shifts `C_goal_remaining` into `G_protected_inScope` (`in_scope_earmark` → `₹0` net).
  - Pre-snapshot / same-day-prior spends reduce only `R_budget`, never `F_adj`.
  - Own-account transfers are ignored (`Δ = 0`). ATM withdrawals in default `bank_plus_cash` scope are `Δ = 0` (cash spends deduct); in `bank_only` scope ATM withdrawals deduct at withdrawal and cash spends do not double-deduct.
- **Effective Spend Left & Daily Safe:**
  `F_cap = max(0, F_adj - D_total)`
  `S_effective = max(0, min(R_budget, F_cap))` *(clamped at ₹0; signed `R_budget` retains true overspend diagnostics)*
  `DailySafe = engine.DailySafe(S_effective, daysLeft)`
- **Comfort floor (`DefaultDailyFloor`, default ₹200/day):** Suggestion & Afford `"Tight"` threshold only — never a minimum floor on `DailySafe`.

## 4. Founder-Approved Behavioural Defaults (2026-12-16)

1. **Partial first-cycle ceiling in Funded Mode:** Keep prorated `FirstCycleBudget` as the monthly Spend ceiling `R_budget` for regular partial first cycles unless explicitly overridden.
2. **Post-snapshot credit card swipes (`FR-35`):** Reserve post-snapshot `credit_card` debits immediately against `F_adj` (so liquid cash needed to clear the bill isn't double-spent), and ignore same-cycle CC bill repayment transfers.
3. **Non-monthly periodic reserves (`P_periodic`):** Pre-list accrued periodic bill set-asides as an optional confirmable checklist item (`₹0` if excluded/unticked), never deducted silently.
4. **Budget alerts (`FR-42`):** Keep 80%/100% bucket limit alerts on `SpendBudget`, and add a distinct `"Low funded cash"` alert when `F_cap` falls short of upcoming cycle bills or needs.
5. **Goal Check (`FR-17`, `CheckGoalDate`):** Keep steady-state `CheckGoalDate` unchanged in full-cycle Estimated mode, while supporting optional `FirstMonthPool` (`P_0`, affordable current-cycle remaining commitment, without blind proration) so Month 0 capacity updates target dates without double-counting `Goal.savedPaise`.
6. **Scope, staleness & cycle roll:** Default snapshot scope is `bank_plus_cash`; soft-stale warning after **7 days** or unconfirmed post-snapshot bank SMS debits; snapshot auto-expires to **Estimated mode** when the next salary cycle starts; standalone `"No income"` pause-split mode stays deferred to its dedicated PR.

## 5. Worked Verification Fixture

`R_budget = ₹20,838` (`2,083,800`p), `F_0 = ₹15,000` (`1,500,000`p), `O_unpaid = ₹2,500` (`250,000`p), `C_goal_remaining = ₹5,000` (`500,000`p), `daysLeft = 17`:
- Skip / Estimated Mode → `₹20,838`, `₹1,225/day` (`floorRupee(2,083,800 / 17) = 122,500`p).
- Funded Mode → `F_cap = 1,500,000 - 250,000 - 500,000 = 750,000`p (`₹7,500`); `S_effective = min(2,083,800, 750,000) = 750,000`p (`₹7,500`); `DailySafe = 44,100`p (`₹441/day`).
