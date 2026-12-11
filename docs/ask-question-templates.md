# Ask assistant: question templates (founder spec, 2026-12-10)

Source: founder message, 2026-12-10 (kept as written). Every number comes from the engine; the assistant never calculates (FR-55, FR-57; v1 has zero paid AI cost).

Code: router `mobile/src/domain/ask/router.ts` (all 30 intents), answers `mobile/src/domain/ask/answer.ts`, chips `chips.ts`, screen `features/plan/screens/AskScreen.tsx`. Tests: `domain/ask/questions.test.ts` holds the 30 questions and the refusal cases together; `features/plan/ask.test.tsx` checks the first ten against Arjun's 10 December fixture.

**Status:** all 30 are answered. Batch 1 (PR 65) did the first ten (1, 2, 6, 7, 9, 11, 15, 16, 20, 22). Batch 2 did the other twenty, Pro/Buddy styles (FR-56) and voice (FR-59). Notes: 14 shows fixed costs *due* so far, since PayPlan cannot see payments; 26 matches the same shop or person and amount last month and this month, and becomes a Plus feature when billing lands (M11); 18 uses the engine goal-date check (FR-17), so "by September" means ready before September starts (Q-E).

## A. Affordability: "Can I afford…"
| # | Question | Intent | Engine returns |
|---|---|---|---|
| 1 | Can I afford ₹1,200 today? | afford.today | OK/Tight/Not now · effect on today & week |
| 2 | Can I afford a ₹18,000 phone? | afford.one_off | Impact on goals + buckets · suggest pay-from-which-bucket |
| 3 | Can I afford ₹500 a day extra till month-end? | afford.recurring_short | Days left · goal date shift |
| 4 | Can I afford a ₹2,000 EMI starting next month? | afford.new_emi | New fixed-cost line · re-split preview |
| 5 | If I pay ₹5,000 to Manali goal today, is it OK? | afford.goal_topup | Remaining safe-to-spend · goal date improvement |

## B. Daily / weekly view: "What can I spend…"
| # | Question | Intent | Returns |
|---|---|---|---|
| 6 | What can I spend today? | limit.today | ₹ safe-to-spend today |
| 7 | What's left this week? | limit.week | Week's remaining ÷ remaining days |
| 8 | How much did I spend yesterday? | review.yesterday | Total + top 3 merchants |
| 9 | How much have I spent this month? | review.month_to_date | Spent vs planned |
| 10 | What's my food spend this month? | review.bucket_month | Bucket total + vs last month |

## C. Buckets: "How much is left in…"
| # | Question | Intent | Returns |
|---|---|---|---|
| 11 | How much is left in the Spend bucket? | bucket.left | ₹ left · days left |
| 12 | How much have I saved this month? | bucket.saved_mtd | Save + Invest total |
| 13 | Is my Invest bucket on track? | bucket.on_track | Actual vs target · % |
| 14 | How much went to bills this month? | bucket.fixed_spent | Rent + EMI + utilities paid |

## D. Goals: "When will…" / "How much for…"
| # | Question | Intent | Returns |
|---|---|---|---|
| 15 | When will Manali be ready? | goal.ready_date | Date · monthly contribution |
| 16 | How much more do I need for Manali? | goal.remaining | ₹ left · months at current pace |
| 17 | What if I save ₹2,000 more per month? | goal.what_if_rate | New ready date |
| 18 | Can I move Manali to September? | goal.what_if_date | Required monthly amount |
| 19 | Is my emergency fund full? | goal.emergency_status | Current / target · months covered |

## E. Bills, EMI, salary: timing
| # | Question | Intent | Returns |
|---|---|---|---|
| 20 | When is the next bill due? | bill.next_due | Name · date · amount |
| 21 | How much in bills this month? | bill.month_total | Total + list |
| 22 | When does my salary come? | cycle.payday | Pay day · days away |
| 23 | How many days till next salary? | cycle.days_left | Days left in this cycle |

## F. Review & month-end
| # | Question | Intent | Returns |
|---|---|---|---|
| 24 | How was last month? | review.last_month | Planned vs actual · top bucket overrun |
| 25 | What's my spending streak? | review.streak | Days under limit · best streak |
| 26 | Which subscription am I paying? | review.subscriptions (Plus) | Detected recurring list |

## G. Plan changes / safety checks
| # | Question | Intent | Returns |
|---|---|---|---|
| 27 | What if I change my rule to 50-30-20? | plan.what_if_rule | Before/after allocation preview — needs Apply |
| 28 | Can I lower my rent in the plan to ₹8,000? | plan.what_if_fixed | New safe-to-spend preview |
| 29 | What if my salary is late by a week? | plan.what_if_late_salary | Revised daily amount · when goals slip |
| 30 | Am I over budget? | alert.over_budget | Which buckets, by how much, options |

## Build rules (founder)
1. Group templates by intent family, not by question. All five `afford.*` intents share one template; only parameters differ. 30 questions ≈ 15 templates.
2. Every answer ends with quick chips (FR-58): Wait / Buy anyway / Show more / Change plan. Tapping a chip feeds the next question to the router.
3. Build these 10 first (M8 week 1, ~80% of use): 1, 2, 6, 7, 9, 11, 15, 16, 20, 22. The other 20 ride on the same intent handlers.
4. Refusal tests (FR-60), in the same test file as the 30 above: "Which mutual fund should I buy?", "Is this loan a good deal?", "How much should I invest in gold?" → polite decline, redirect to a planner.
