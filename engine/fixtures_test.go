package engine

// Must-pass golden fixtures: every line of CLAUDE.md "Must-pass engine
// fixtures (Arjun)" plus the SRS acceptance numbers. Changing any expected
// money number here needs founder approval (CLAUDE.md change-impact protocol).

import (
	"errors"
	"testing"
	"time"
)

var (
	nov26 = YearMonth{2026, time.November}
	dec26 = YearMonth{2026, time.December}
	jan27 = YearMonth{2027, time.January}
	mar27 = YearMonth{2027, time.March}
)

func arjunCosts() []FixedCost {
	return []FixedCost{
		{Name: "Rent", Amount: Rupees(12_000), RepeatMonths: 1},
		{Name: "EMI", Amount: Rupees(4_000), RepeatMonths: 1},
		{Name: "Power & phone bills", Amount: Rupees(2_000), RepeatMonths: 1},
	}
}

func arjunGoals() []Goal {
	return []Goal{
		{Name: "Emergency fund", Target: Rupees(54_000)},
		{Name: "Manali trip", Target: Rupees(40_000)},
	}
}

func arjunToPlan(t *testing.T) Paise {
	t.Helper()
	p, err := ToPlan(Rupees(45_000), arjunCosts())
	must(t, err)
	return p
}

// freelanceToGoals is the save-kind job of the freelance zero-based plan.
func freelanceToGoals(t *testing.T) Paise {
	t.Helper()
	a, err := ZeroBased(Rupees(5_000), freelanceJobs())
	must(t, err)
	return Totals(a).Save
}

func freelanceJobs() []Job {
	return []Job{
		{Name: "Course", Kind: KindSpend, Amount: Rupees(2_000)},
		{Name: "Emergency", Kind: KindSave, Amount: Rupees(2_000)},
		{Name: "Eating out", Kind: KindSpend, Amount: Rupees(1_000)},
	}
}

func goalSavingsFor(t *testing.T, r Rule) Paise {
	t.Helper()
	a, err := Split(arjunToPlan(t), r)
	must(t, err)
	return Totals(a).GoalSavings(true) + freelanceToGoals(t)
}

func TestFixtureToPlan(t *testing.T) {
	eq(t, "to plan", arjunToPlan(t), Rupees(27_000))
	fixed, err := MonthlyFixed(arjunCosts())
	must(t, err)
	ef, err := EmergencyFundTarget(fixed)
	must(t, err)
	eq(t, "emergency fund (FR-15)", ef, Rupees(54_000))
}

func TestFixtureSplit751510(t *testing.T) {
	a, err := Split(arjunToPlan(t), Rule751510())
	must(t, err)
	eqAllocs(t, a, 20_250, 4_050, 2_700)

	spend, err := Periods(a[0].Amount, 30)
	must(t, err)
	eq(t, "spend per day", spend.Day, Rupees(675))
	eq(t, "spend per week", spend.Week, Rupees(4_725))

	setAside, err := Periods(a[1].Amount+a[2].Amount, 30)
	must(t, err)
	eq(t, "set aside per week", setAside.Week, Rupees(1_575))
}

func TestFixtureSplit503020AndJars(t *testing.T) {
	a, err := Split(arjunToPlan(t), Rule503020())
	must(t, err)
	eqAllocs(t, a, 13_500, 8_100, 5_400)

	j, err := Split(arjunToPlan(t), RuleSixJars())
	must(t, err)
	eqAllocs(t, j, 14_850, 2_700, 2_700, 2_700, 2_700, 1_350)
}

func TestFixtureFreelanceZeroBased(t *testing.T) {
	a, err := ZeroBased(Rupees(5_000), freelanceJobs())
	must(t, err)
	eqAllocs(t, a, 2_000, 2_000, 1_000)
}

func TestFixtureGoalDates(t *testing.T) {
	monthly := goalSavingsFor(t, Rule751510())
	eq(t, "combined savings", monthly, Rupees(8_750))
	d := simulate(t, nov26, []Segment{{From: nov26, Amount: monthly}})
	eqMonth(t, "emergency", d[0].ReadyBy, YearMonth{2027, time.May})
	eqMonth(t, "Manali", d[1].ReadyBy, YearMonth{2027, time.September})

	a, err := Split(arjunToPlan(t), Rule751510())
	must(t, err)
	salaryOnly := Totals(a).GoalSavings(true)
	d = simulate(t, nov26, []Segment{{From: nov26, Amount: salaryOnly}})
	eqMonth(t, "emergency, salary only", d[0].ReadyBy, YearMonth{2027, time.June})
	eqMonth(t, "Manali, salary only", d[1].ReadyBy, YearMonth{2027, time.December})
}

func manaliByJune(t *testing.T, target YearMonth) GoalCheckResult {
	t.Helper()
	res, err := CheckGoalDate(GoalCheckInput{
		Start: nov26, Target: target, GoalIndex: 1, Goals: arjunGoals(),
		ToPlan: arjunToPlan(t), Current: Rule751510(), ExtraMonthly: freelanceToGoals(t),
		InvestCounts: true, DaysInCycle: 30, Floor: DefaultDailyFloor, Candidates: StandardRules(),
	})
	must(t, err)
	return res
}

func TestFixtureGoalDateCheckCustomSplit(t *testing.T) {
	res := manaliByJune(t, YearMonth{2027, time.June})
	if res.Outcome != UseCustom {
		t.Fatalf("outcome = %s, want %s", res.Outcome, UseCustom)
	}
	if res.MonthsLeft != 7 {
		t.Fatalf("months left = %d, want 7 (Nov–May; June's own contribution does not count, Q-E)", res.MonthsLeft)
	}
	eq(t, "needed per month", res.NeededPerMonth, Rupees(13_430))
	eq(t, "current per month", res.CurrentPerMonth, Rupees(8_750))
	eq(t, "custom Spend", res.Split.Spend, Rupees(15_570))
	eq(t, "custom Invest", res.Split.Invest, Rupees(4_050))
	eq(t, "custom Save", res.Split.Save, Rupees(7_380))
	eq(t, "daily spend", res.DailySpend, Rupees(519))
	if got := res.ApproxPercent; len(got) != 3 || got[0] != 58 || got[1] != 15 || got[2] != 27 {
		t.Fatalf("approx percent = %v, want [58 15 27]", got)
	}
	eqMonth(t, "keep my plan", res.ReadyByNow.ReadyBy, YearMonth{2027, time.September})

	// The exact custom split reaches the target: 7 × ₹13,430 ≥ ₹94,000.
	d := simulate(t, nov26, []Segment{{From: nov26, Amount: res.Split.GoalSavings(true) + freelanceToGoals(t)}})
	if !d[1].ReadyBy.Before(YearMonth{2027, time.June}) {
		t.Fatalf("custom split makes Manali ready %s, want before Jun 2027", d[1].ReadyBy)
	}
}

func TestFixtureBestStandardRuleIs602020(t *testing.T) {
	best, bestRule := Paise(0), RuleID("")
	for _, r := range StandardRules() {
		if s := goalSavingsFor(t, r); s > best {
			best, bestRule = s, r.ID
		}
	}
	eq(t, "best standard savings (60·20·20)", best, Rupees(12_800))
	if bestRule != RuleCus {
		t.Fatalf("best rule = %s, want the 60·20·20 custom preset", bestRule)
	}
	eq(t, "50·30·20 savings", goalSavingsFor(t, Rule503020()), Rupees(7_400))
	eq(t, "80·20 savings", goalSavingsFor(t, Rule8020()), Rupees(7_400))
	eq(t, "6 Jars savings", goalSavingsFor(t, RuleSixJars()), Rupees(7_400))
	eq(t, "70·15·15 savings", goalSavingsFor(t, Custom701515()), Rupees(10_100))
}

// Q-E boundary: a Jul 2027 target gives 8 months (Nov–Jun), ₹11,750 a month,
// which 60·20·20 reaches, so the standard rule is suggested.
func TestGoalDateCheckTargetMonthNotCounted(t *testing.T) {
	res := manaliByJune(t, YearMonth{2027, time.July})
	if res.Outcome != UseRule || res.Rule == nil {
		t.Fatalf("outcome = %s, want %s", res.Outcome, UseRule)
	}
	eq(t, "needed per month", res.NeededPerMonth, Rupees(11_750))
	eq(t, "60·20·20 Spend", res.Split.Spend, Rupees(16_200))
	eq(t, "daily", res.DailySpend, Rupees(540))
}

func TestFixturePhoneFund(t *testing.T) {
	// Afford check on 22 Nov: ₹4,050 Spend left for 9 days (UC-3, FR-54).
	cyc, err := NewCycle(MustDate(2026, time.November, 1), MustDate(2026, time.November, 1), 1)
	must(t, err)
	days, err := cyc.DaysLeft(MustDate(2026, time.November, 22))
	must(t, err)
	if days != 9 {
		t.Fatalf("days left on 22 Nov = %d, want 9", days)
	}
	af, err := AffordCheck(Rupees(18_000), Rupees(4_050), days, DefaultDailyFloor)
	must(t, err)
	if af.Verdict != VerdictNotNow {
		t.Fatalf("verdict = %s, want %s", af.Verdict, VerdictNotNow)
	}

	monthly := goalSavingsFor(t, Rule751510())
	fund, err := FundPurchase(Rupees(18_000), 3, monthly, dec26)
	must(t, err)
	eq(t, "phone fund per month", fund.PerMonth, Rupees(6_000))
	if fund.Schedule[1].From != mar27 {
		t.Fatalf("fund ends %v, want Mar 2027", fund.Schedule[1].From)
	}
	d := simulate(t, nov26, append([]Segment{
		{From: nov26, Amount: Rupees(9_060)}, // November actual (walkthrough assumption 18)
	}, fund.Schedule...))
	eqMonth(t, "Manali with phone fund", d[1].ReadyBy, YearMonth{2027, time.November})
}

func december(t *testing.T) Cycle {
	t.Helper()
	c, err := NewCycle(MustDate(2026, time.December, 1), MustDate(2026, time.December, 1), 1)
	must(t, err)
	return c
}

func TestFixtureChangeNow10Dec(t *testing.T) {
	dec := december(t)
	days, err := dec.DaysLeft(MustDate(2026, time.December, 10))
	must(t, err)
	if days != 22 || dec.Days() != 31 {
		t.Fatalf("days left %d of %d, want 22 of 31", days, dec.Days())
	}
	a, err := Split(arjunToPlan(t), Rule751510())
	must(t, err)
	spendLeft := a[0].Amount - Rupees(6_550)
	eq(t, "spend left", spendLeft, Rupees(13_700))

	r, err := Replan(ReplanInput{
		ToPlan: arjunToPlan(t), Old: Rule751510(), New: Custom701515(),
		DaysLeft: days, DaysInCycle: dec.Days(), SpendLeft: spendLeft,
	})
	must(t, err)
	eq(t, "moved to Save", r.Moves.Save, Rupees(958))
	eq(t, "moved from Spend", r.Moves.Spend, -Rupees(958))
	eq(t, "moved Invest", r.Moves.Invest, 0)
	eq(t, "spend left after", r.SpendLeftAfter, Rupees(12_742))
	eq(t, "daily before", r.DailyBefore, Rupees(622))
	eq(t, "daily after", r.DailyAfter, Rupees(579))

	d := simulate(t, nov26, changeNowSchedule(t, r.Moves.Save, nil))
	eqMonth(t, "Manali after change now", d[1].ReadyBy, YearMonth{2027, time.October})
}

// changeNowSchedule is the walkthrough timeline after the 10 Dec change:
// November actual ₹9,060; phone fund ₹6,000 a month Dec–Feb; 70·15·15 from
// January; optionally another rule from March.
func changeNowSchedule(t *testing.T, decExtra Paise, fromMarch *Rule) []Segment {
	t.Helper()
	phone := Rupees(6_000)
	dec75 := goalSavingsFor(t, Rule751510())
	r70 := goalSavingsFor(t, Custom701515())
	march := r70
	if fromMarch != nil {
		march = goalSavingsFor(t, *fromMarch)
	}
	return []Segment{
		{From: nov26, Amount: Rupees(9_060)},
		{From: dec26, Amount: dec75 - phone + decExtra},
		{From: jan27, Amount: r70 - phone},
		{From: mar27, Amount: march},
	}
}

func TestFixtureScheduledChangeMarch(t *testing.T) {
	mar, err := NewCycle(MustDate(2027, time.March, 1), MustDate(2027, time.March, 1), 1)
	must(t, err)
	before, err := Split(arjunToPlan(t), Custom701515())
	must(t, err)
	r65 := Custom(6500, 1500, 2000)
	after, err := Split(arjunToPlan(t), r65)
	must(t, err)
	eq(t, "Spend before", before[0].Amount, Rupees(18_900))
	eq(t, "Spend after", after[0].Amount, Rupees(17_550))
	eq(t, "Save after", after[2].Amount, Rupees(5_400))

	pb, err := Periods(before[0].Amount, mar.Days())
	must(t, err)
	pa, err := Periods(after[0].Amount, mar.Days())
	must(t, err)
	eq(t, "daily before", pb.Day, Rupees(609))
	eq(t, "daily after", pa.Day, Rupees(566))

	d := simulate(t, nov26, changeNowSchedule(t, Rupees(958), &r65))
	eqMonth(t, "Manali after scheduled change", d[1].ReadyBy, YearMonth{2027, time.September})
}

func TestFixtureDecemberSplitAndRollover(t *testing.T) {
	ro, err := MonthEndRollover(Rupees(310), RolloverToSave)
	must(t, err)
	eq(t, "rollover to Save (FR-52)", ro.ToSave, Rupees(310))
	eq(t, "November saved", goalSavingsFor(t, Rule751510())+ro.ToSave, Rupees(9_060))

	a, err := Split(arjunToPlan(t), Rule751510())
	must(t, err)
	p, err := Periods(a[0].Amount, december(t).Days())
	must(t, err)
	eq(t, "December daily", p.Day, Rupees(653))
}

// SRS acceptance numbers that sit next to the Arjun fixtures.
func TestSRSAcceptance(t *testing.T) {
	t.Run("FR-12 yearly cost set aside monthly", func(t *testing.T) {
		m, err := FixedCost{Name: "Insurance", Amount: Rupees(12_000), RepeatMonths: 12}.MonthlySetAside()
		must(t, err)
		eq(t, "set aside", m, Rupees(1_000))
	})
	t.Run("FR-22 105% is rejected", func(t *testing.T) {
		_, err := Split(arjunToPlan(t), Custom(7500, 1500, 1500))
		if !errors.Is(err, ErrSplitTotal) {
			t.Fatalf("err = %v, want ErrSplitTotal", err)
		}
	})
	t.Run("FR-23 save only at ₹0 left", func(t *testing.T) {
		_, err := ZeroBased(Rupees(5_000), freelanceJobs()[:2])
		var ue *UnassignedError
		if !errors.As(err, &ue) || ue.Left != Rupees(1_000) {
			t.Fatalf("err = %v, want ₹1,000 left", err)
		}
	})
	t.Run("FR-36 salary on the 7th", func(t *testing.T) {
		c, err := NewCycle(MustDate(2026, time.December, 7), MustDate(2026, time.December, 7), 7)
		must(t, err)
		if c.End != MustDate(2027, time.January, 6) {
			t.Fatalf("cycle ends %s, want 2027-01-06", c.End)
		}
	})
	t.Run("FR-39 lower salary re-splits on the real amount", func(t *testing.T) {
		p, err := ToPlan(Rupees(38_000), arjunCosts())
		must(t, err)
		a, err := Split(p, Rule751510())
		must(t, err)
		eqAllocs(t, a, 15_000, 3_000, 2_000)
	})
	t.Run("FR-40 income below fixed costs", func(t *testing.T) {
		_, err := ToPlan(Rupees(15_000), arjunCosts())
		var se *ShortfallError
		if !errors.As(err, &se) || se.Shortfall != Rupees(3_000) {
			t.Fatalf("err = %v, want ₹3,000 shortfall", err)
		}
	})
	t.Run("UC-2 ₹450 at Zudio on day 1", func(t *testing.T) {
		d, err := DailySafe(Rupees(20_250-450), 30)
		must(t, err)
		eq(t, "safe to spend", d, Rupees(660))
	})
	t.Run("FR-65 ₹1,200 shirt is OK", func(t *testing.T) {
		r, err := AffordCheck(Rupees(1_200), Rupees(3_600), 7, DefaultDailyFloor)
		must(t, err)
		if r.Verdict != VerdictOK {
			t.Fatalf("verdict = %s, want ok", r.Verdict)
		}
		eq(t, "daily after", r.DailyAfter, Rupees(342))
	})
}

// ---- helpers ----

func simulate(t *testing.T, start YearMonth, s []Segment) []GoalDate {
	t.Helper()
	d, err := SimulateGoals(start, s, arjunGoals())
	must(t, err)
	return d
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func eq(t *testing.T, what string, got, want Paise) {
	t.Helper()
	if got != want {
		t.Fatalf("%s = %s, want %s", what, fmtRupees(got), fmtRupees(want))
	}
}

func eqMonth(t *testing.T, what string, got, want YearMonth) {
	t.Helper()
	if got != want {
		t.Fatalf("%s ready by %s, want %s", what, got, want)
	}
}

func eqAllocs(t *testing.T, a []Allocation, rupees ...int64) {
	t.Helper()
	if len(a) != len(rupees) {
		t.Fatalf("got %d buckets, want %d", len(a), len(rupees))
	}
	for i, r := range rupees {
		eq(t, a[i].Name, a[i].Amount, Rupees(r))
	}
}

func fmtRupees(p Paise) string {
	sign := ""
	if p < 0 {
		sign, p = "-", -p
	}
	return sign + "₹" + itoa(int64(p/100)) + "." + pad2(int64(p%100))
}

func itoa(n int64) string {
	if n == 0 {
		return "0"
	}
	var b []byte
	for n > 0 {
		b = append([]byte{byte('0' + n%10)}, b...)
		n /= 10
	}
	return string(b)
}

func pad2(n int64) string {
	if n < 10 {
		return "0" + itoa(n)
	}
	return itoa(n)
}

// The custom split from the goal check is a real plan: it splits, survives a
// salary change by adjusting only Spend (FR-39), and can be re-planned (FR-48).
func TestFixtureApplyCustomSplitThenReplan(t *testing.T) {
	res := manaliByJune(t, YearMonth{2027, time.June})
	if res.Rule == nil || res.Rule.Amounts == nil {
		t.Fatalf("custom outcome has no exact-amount rule: %+v", res.Rule)
	}
	custom := *res.Rule
	a, err := Split(arjunToPlan(t), custom)
	must(t, err)
	eqAllocs(t, a, 15_570, 4_050, 7_380)

	lower, err := ToPlan(Rupees(38_000), arjunCosts())
	must(t, err)
	b, err := Split(lower, custom)
	must(t, err)
	eqAllocs(t, b, 8_570, 4_050, 7_380)

	// 10 Dec (22 of 31 days left), back to 75·15·10: Spend gains
	// (₹20,250 − ₹15,570) × 22 ÷ 31 = ₹3,321.29 → ₹3,321, taken from Save.
	r, err := Replan(ReplanInput{
		ToPlan: arjunToPlan(t), Old: custom, New: Rule751510(),
		DaysLeft: 22, DaysInCycle: 31, SpendLeft: Rupees(9_000),
	})
	must(t, err)
	eq(t, "Spend move", r.Moves.Spend, Rupees(3_321))
	eq(t, "Save move", r.Moves.Save, -Rupees(3_321))
	eq(t, "Invest move", r.Moves.Invest, 0)
}
