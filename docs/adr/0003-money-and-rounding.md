# ADR-0003: Money representation, rounding and engine formulas

- Status: Accepted (2026-11-30); §6 decided by the founder the same day (Q-E, option 1)
- Covers: FR-12, FR-16–18, FR-20, FR-24, FR-48, FR-52, FR-54; NFR-5; review items C2–C6, C11, C12

## 1. Representation

- All money is `int64` paise (`Paise` type in Go, `Long` in Kotlin). No floats or decimals anywhere in money paths.
- Split percentages are **basis points** (1% = 100 bp; a split must total 10,000 bp). Goal-fix splits may instead store exact amounts (§4).
- Dates are civil dates (year, month, day) in IST; the engine never reads the clock. "Today" is an input.

## 2. Rounding

| Quantity | Rule |
|---|---|
| Bucket amounts | `floor` to the rupee; leftover rupees and paise go to Save (FR-24) |
| Non-monthly fixed cost set aside | `floor(amount ÷ months between payments)` to the rupee; leftover goes into the payment month |
| Daily safe to spend | `floor(Spend left ÷ days left)` to the rupee (C3: ₹13,700 ÷ 22 = ₹622) |
| Weekly figure | daily × 7 (₹675 × 7 = ₹4,725) |
| Mid-month amount moved | `floor` to the rupee (₹958.06 → ₹958) |
| Needed per month for a goal date | `ceil` to the next ₹10 (₹94,000 ÷ 7 = ₹13,428.57 → ₹13,430) so the suggestion always reaches the date |

**Days left** in a cycle include today (22 Nov in a 1–30 Nov cycle = 9 days; 10 Dec in a 1–31 Dec cycle = 22 days).

## 3. Mid-month change (FR-48, C3, C4)

For each kind (Spend, Invest, Save): `moved = (new bp − old bp) × to_plan × days_left ÷ (days_in_cycle × 10,000)`, **truncated toward zero to the whole rupee** (so a move out of Spend and the matching move into Save have the same size), then any rupee the truncation leaves over goes to Save, so the moves always sum to ₹0 (property-tested). Moves are per kind, so a change between rules with several Spend buckets (e.g. to 6 Jars) is shown per kind. Money already spent stays recorded. Spend left after = Spend left before + the Spend move. Invest/Save already set aside stay.

Fixture: 10 Dec, 75·15·10 → 70·15·15, to plan ₹27,000, 22 of 31 days left: 5% × 27,000 × 22 ÷ 31 = ₹958.06 → **₹958**; Spend left ₹13,700 → ₹12,742; ₹622 → ₹579/day.

## 4. Custom split from a goal check (C2)

When the custom split moves the exact gap from Spend to Save, it is stored as **exact amounts** for that plan version and displayed rounded ("≈ 58·15·27"). In the engine this is `CustomAmounts(invest, save)`: Invest and Save are fixed amounts and Spend gets the rest of to plan, so a different salary (FR-39) changes only Spend and `Replan` (FR-48) works from or to it. Rounding to whole percents would make Spend ₹15,660 and Save ₹7,290, which is ₹90 a month short of the date.

## 5. Signs and rollover (C5, C6)

- Planned amounts are never negative (property test). "Left" may go negative only after the user picks "let it go negative".
- Month-end rollover is counted once: the ₹310 unspent in November is part of November's ₹9,060 saved; December's split does not add it again.
- Zero-based jobs from irregular income are tracked as their own buckets; their Spend jobs do not change the salary plan's daily safe to spend (C12).

## 6. Goal-date counting (Q-E, decided: option 1)

Contributions are set aside at each salary split (Arjun: the 1st). The "ready by" label is the month whose contribution completes the goal (emergency fund: 7 contributions Nov–May → "May 2027").

The Manali fixture ("by Jun 2027 needs ₹13,430/month = ₹94,000 ÷ 7") counts only Nov–May, so it treats a target of Jun 2027 as **"complete before June starts"**. If June's own contribution counted (8 months, Nov–Jun), ₹11,750/month would do, 60·20·20 (₹12,800) would reach the date, and the app would suggest 60·20·20 (₹540/day) instead of the custom split.

| Option | Target "Jun 2027" means | Fixture result |
|---|---|---|
| **1 (decided)** | Money ready before the June cycle starts | ₹13,430/month; custom ≈ 58·15·27; ₹519/day (as in the docs and walkthrough) |
| 2 | June's contribution counts | ₹11,750/month; standard 60·20·20 suggested; ₹540/day; FR-17 acceptance and walkthrough scene 20 change |

**Decision (2026-11-30):** option 1. A target date of month M is met only if the goal is complete with the contribution of the cycle **before** M's first cycle starts; months left = cycles from the current one up to, but not including, M. The UI says "Money ready before Jun 2027", because a plan whose ready-by label is "Jun 2027" does not meet a Jun 2027 target.

## 7. Afford check verdicts (C11)

- **Not now:** price > Spend left.
- **Tight:** price ≤ Spend left, and daily safe to spend after the purchase < floor (₹200 default).

A "drops by more than 25%" clause was considered and rejected: FR-65 expects OK for ₹514 → ₹342/day (−33%).
- **OK:** otherwise.

If the user chooses to fund it from Save, the answer shows each goal's new date.
