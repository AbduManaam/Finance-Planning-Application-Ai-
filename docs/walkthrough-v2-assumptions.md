# PayPlan walkthrough v2: assumptions

1. **Month and dates.** The story runs in November 2026 (30 days). Salary arrives on the 1st. Rent is due on the 5th, the EMI on the 10th and bills on the 15th.
2. **Fixed costs come first.** ₹45,000 − ₹18,000 = ₹27,000 to plan.
3. **Salary plan is 75·15·10.** Spend ₹20,250, Invest ₹4,050, Save ₹2,700. That gives ₹675 a day to spend and ₹225 a day set aside.
4. **Freelance plan is zero-based on the ₹5,000 minimum**, not the ₹8,000 estimate:
   - Course ₹2,000 (Spend)
   - Emergency ₹2,000 (Save)
   - Eating out ₹1,000 (Spend)

   Freelance is assumed to arrive every month at ₹5,000 or more.
5. **Invest counts toward the goals.** It fills the emergency fund (3 × fixed costs = ₹54,000) first, then Manali.
   - Total savings: ₹8,750 a month.
   - Emergency fund ready May 2027; Manali Sep 2027.
   - With salary only: Jun 2027 and Dec 2027.
   - **Founder decision (D-3, 2026-11-30):** Invest counts toward goals, behind a config flag.
6. **"Shopping" maps to the Spend bucket** under 75·15·10. The ₹2,000 bills are added as a **custom fixed cost** ("Power & phone bills", due 15th, monthly), so totals stay ₹18,000.
7. **Phone question.**
   - The ₹18,000 phone is paid by a phone fund: ₹6,000 a month from Savings, Dec–Feb, bought on 1 Feb 2027.
   - This moves Manali to Nov 2027 (+2 months).
   - The month-end suggestion (halve food delivery, saving ₹1,050 a month) would bring Manali back to Oct 2027.
8. **Month-end figures are illustrative.**
   - Saved ₹9,060 against the ₹8,750 plan; the ₹310 unspent goes to savings.
   - Category totals: Food ₹7,800, Shopping ₹4,650, Travel ₹3,100, Others ₹4,390.
   - December safe-to-spend: ₹20,250 / 31 days = ₹653.
9. **Quick Ask bubble and Scan & Pay are v2** and are labelled "Coming in v2".
   - The app never holds or moves money. "Deducting" only updates the Spend bucket.
   - The real payment happens in the user's own generic "UPI app" (no real brand) with their own PIN.
   - The payment is then matched to the bank SMS.
10. **The QR code carries no amount**, so the user types ₹540.
11. **Demo values:**
    - Login number 98765 43210, OTP 482913 (auto-filled from SMS).
    - Bank sender "VM-BANKIN"; account XX21.
    - Shops Zudio and Fresh Mart.
12. **No investment advice anywhere.** "Invest" is only a bucket name.
13. **Length is about 7.5 minutes**, over the 4–6 minute target, because v2 adds the custom cost, custom goal, goal-date check and two change-plan flows.
14. **New design (v2):** warm cream background, deep green, DM Sans font, pill buttons, dark floating nav bar. Still flat: no 3D, no decorative animation.
15. **Goal date check:** Arjun sets Manali for Jun 2027 (custom goal). Both goals (₹94,000) by Jun 2027 need ₹13,430 a month vs ₹8,750 saved. No standard rule reaches it (best is 60·20·20 at ₹12,800; bucket kinds per rule in `srs.md` §4.5), so the app offers a custom split 58·15·27 (₹519 a day). Arjun keeps 75·15·10 and accepts Sep 2027, so the rest of the story keeps its numbers.
16. **Change now (10 Dec):** ₹6,550 already spent in December stays. 70·15·15 is applied to the 22 days left: 5% of ₹27,000 × 22/31 = ₹958 moves from Spend to Save. Spend left ₹13,700 → ₹12,742; ₹622 → ₹579 a day. Manali Nov 2027 → Oct 2027.
17. **Change from a future month:** custom 65·15·20 from 1 Mar 2027, after the phone fund ends in Feb. Spend ₹18,900 → ₹17,550 (₹609 → ₹566 a day in a 31-day month); Save ₹4,050 → ₹5,400. Manali Oct 2027 → Sep 2027. December to February stay on 70·15·15.
18. **Goal dates** are from a month-by-month simulation: November actual ₹9,060, phone fund ₹6,000 a month for Dec–Feb, freelance ₹2,000 a month to savings.
