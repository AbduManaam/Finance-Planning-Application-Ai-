package engine

import (
	"encoding/json"
	"errors"
	"testing"
	"time"
)

func TestDateBasics(t *testing.T) {
	if _, err := NewDate(2027, time.February, 29); err == nil {
		t.Error("29 Feb 2027 accepted")
	}
	if _, err := NewDate(2028, time.February, 29); err != nil {
		t.Errorf("29 Feb 2028 rejected: %v", err)
	}
	if got := DaysInclusive(MustDate(2026, time.December, 10), MustDate(2026, time.December, 31)); got != 22 {
		t.Errorf("10–31 Dec = %d days, want 22", got)
	}
	if got := DaysInclusive(MustDate(2026, time.December, 31), MustDate(2026, time.December, 10)); got != 0 {
		t.Errorf("reversed range = %d, want 0", got)
	}
	if got := (YearMonth{2026, time.November}).MonthsUntil(YearMonth{2027, time.June}); got != 7 {
		t.Errorf("Nov 2026 → Jun 2027 = %d months, want 7", got)
	}
	if s := (YearMonth{2027, time.May}).String(); s != "May 2027" {
		t.Errorf("String = %q", s)
	}
}

func TestDateJSONRoundTrip(t *testing.T) {
	in := struct {
		D Date      `json:"d"`
		M YearMonth `json:"m"`
	}{MustDate(2026, time.December, 10), YearMonth{2027, time.October}}
	b, err := json.Marshal(in)
	must(t, err)
	if string(b) != `{"d":"2026-12-10","m":"2027-10"}` {
		t.Fatalf("json = %s", b)
	}
	var out struct {
		D Date      `json:"d"`
		M YearMonth `json:"m"`
	}
	must(t, json.Unmarshal(b, &out))
	if out != in {
		t.Fatalf("round trip = %+v", out)
	}
	if err := json.Unmarshal([]byte(`{"d":"2027-02-30"}`), &out); err == nil {
		t.Error("30 Feb accepted")
	}
}

func TestPayDay31AndShortMonths(t *testing.T) {
	feb, err := PayDate(2027, time.February, 31)
	must(t, err)
	if feb != MustDate(2027, time.February, 28) {
		t.Fatalf("pay day 31 in Feb 2027 = %s", feb)
	}
	jan, err := NewCycle(MustDate(2027, time.January, 31), MustDate(2027, time.January, 31), 31)
	must(t, err)
	if jan.End != MustDate(2027, time.February, 27) {
		t.Fatalf("31 Jan cycle ends %s, want 2027-02-27", jan.End)
	}
	if _, err := PayDate(2027, time.January, 0); err == nil {
		t.Error("pay day 0 accepted")
	}
	if _, err := NewCycle(MustDate(2027, time.January, 30), MustDate(2027, time.January, 30), 31); err == nil {
		t.Error("30 Jan accepted as the pay date for pay day 31")
	}
}

func TestEarlyAndLateSalary(t *testing.T) {
	dec1 := MustDate(2026, time.December, 1)
	early, err := NewCycle(dec1, MustDate(2026, time.November, 28), 1)
	must(t, err)
	if early.End != MustDate(2026, time.December, 31) || early.Days() != 34 {
		t.Fatalf("early cycle = %+v (%d days)", early, early.Days())
	}
	late, err := NewCycle(dec1, MustDate(2026, time.December, 3), 1)
	must(t, err)
	if late.Days() != 29 {
		t.Fatalf("late cycle has %d days, want 29", late.Days())
	}
	if _, err := NewCycle(dec1, MustDate(2026, time.November, 25), 1); err == nil {
		t.Error("salary 6 days early accepted")
	}
	if _, err := NewCycle(dec1, MustDate(2027, time.January, 1), 1); err == nil {
		t.Error("salary after the cycle end accepted")
	}

	for _, tc := range []struct {
		day  int
		want CreditTiming
	}{{25, CreditTooEarly}, {26, CreditEarly}, {30, CreditEarly}} {
		if got := ClassifySalaryCredit(dec1, MustDate(2026, time.November, tc.day)); got != tc.want {
			t.Errorf("credit on %d Nov = %s, want %s", tc.day, got, tc.want)
		}
	}
	if got := ClassifySalaryCredit(dec1, MustDate(2026, time.December, 2)); got != CreditDue {
		t.Errorf("credit on 2 Dec = %s, want due", got)
	}
	if _, err := late.DaysLeft(MustDate(2026, time.December, 2)); !errors.Is(err, ErrOutsideCycle) {
		t.Errorf("day before a late start: err = %v", err)
	}
}

func TestSplitLeftoverGoesToSave(t *testing.T) {
	// ₹1,000.99 by 75·15·10: buckets floor to ₹750 / ₹150 / ₹100 and the
	// remaining 99 paise go to Save.
	a, err := Split(100_099, Rule751510())
	must(t, err)
	if a[0].Amount != 75_000 || a[1].Amount != 15_000 || a[2].Amount != 10_099 {
		t.Fatalf("split = %+v", a)
	}
	// ₹10 by 33·33·34: Spend and Invest floor to ₹3, Save gets ₹4.
	b, err := Split(1_000, Custom(3300, 3300, 3400))
	must(t, err)
	if b[0].Amount != 300 || b[1].Amount != 300 || b[2].Amount != 400 {
		t.Fatalf("split = %+v", b)
	}
}

func TestSplitRejectsBadInput(t *testing.T) {
	if _, err := Split(-1, Rule751510()); !errors.Is(err, ErrNegativeAmount) {
		t.Errorf("negative: %v", err)
	}
	if _, err := Split(MaxAmount+1, Rule751510()); !errors.Is(err, ErrOutOfRange) {
		t.Errorf("too large: %v", err)
	}
	noSave := Rule{ID: RuleCus, Buckets: []BucketSpec{{Name: "A", Kind: KindSpend, BP: 3333}, {Name: "B", Kind: KindSpend, BP: 6667}}}
	if _, err := Split(100, noSave); !errors.Is(err, ErrNoSaveBucket) {
		t.Errorf("leftover with no save bucket: %v", err)
	}
	if _, err := Split(100, Rule{ID: RuleZB}); err == nil {
		t.Error("zero-based rule accepted by Split")
	}
	bad := Custom(-100, 5100, 5000)
	if _, err := Split(100, bad); err == nil {
		t.Error("negative share accepted")
	}
}

func TestFixedCostRepeats(t *testing.T) {
	for _, tc := range []struct {
		amount Paise
		months int
		want   Paise
	}{
		{Rupees(10_000), 3, Rupees(3_333)},
		{Rupees(9_000), 6, Rupees(1_500)},
		{Rupees(1_500), 1, Rupees(1_500)},
		{Rupees(4_001), 2, Rupees(2_000)},
	} {
		got, err := FixedCost{Name: "x", Amount: tc.amount, RepeatMonths: tc.months}.MonthlySetAside()
		must(t, err)
		eq(t, "set aside", got, tc.want)
	}
	if _, err := (FixedCost{Name: "x", Amount: 100, RepeatMonths: 4}).MonthlySetAside(); err == nil {
		t.Error("4-month repeat accepted")
	}
}

func TestDailyAndPeriods(t *testing.T) {
	if _, err := DailySafe(100, 0); !errors.Is(err, ErrNoDaysLeft) {
		t.Errorf("0 days: %v", err)
	}
	if d, _ := DailySafe(-Rupees(500), 5); d != 0 {
		t.Errorf("overdrawn daily = %d, want 0", d)
	}
}

func TestReplanEdgeCases(t *testing.T) {
	base := ReplanInput{ToPlan: Rupees(27_000), Old: Rule751510(), New: Rule751510(), DaysLeft: 10, DaysInCycle: 30, SpendLeft: Rupees(5_000)}
	r, err := Replan(base)
	must(t, err)
	if r.Moves != (KindTotals{}) || r.DailyAfter != r.DailyBefore {
		t.Fatalf("same rule moved money: %+v", r)
	}

	// Moving to 50% Spend with only ₹1,000 left overdraws Spend.
	over := base
	over.New, over.SpendLeft = Custom(5000, 1500, 3500), Rupees(1_000)
	r, err = Replan(over)
	must(t, err)
	if r.OverLimit <= 0 || r.DailyAfter != 0 {
		t.Fatalf("expected over limit: %+v", r)
	}

	// Three-way change: moves still sum to zero.
	three := base
	three.Old, three.New, three.DaysLeft, three.DaysInCycle = Custom(7000, 2000, 1000), Custom(6000, 1500, 2500), 7, 31
	r, err = Replan(three)
	must(t, err)
	if r.Moves.Sum() != 0 {
		t.Fatalf("moves sum to %d", r.Moves.Sum())
	}

	bad := base
	bad.DaysLeft = 31
	if _, err := Replan(bad); err == nil {
		t.Error("days left > days in cycle accepted")
	}
}

func TestSimulateGoalsEdgeCases(t *testing.T) {
	goals := []Goal{{Name: "Done", Target: Rupees(100), Saved: Rupees(200)}, {Name: "Big", Target: Rupees(1_000)}}
	d, err := SimulateGoals(nov26, []Segment{{From: nov26, Amount: Rupees(500)}}, goals)
	must(t, err)
	if !d[0].AlreadyReached || d[1].ReadyBy != dec26 {
		t.Fatalf("dates = %+v", d)
	}

	d, err = SimulateGoals(nov26, []Segment{{From: nov26, Amount: 0}}, goals)
	must(t, err)
	if d[1].Reachable {
		t.Fatal("goal reachable with no savings")
	}

	for name, s := range map[string][]Segment{
		"empty":    nil,
		"late":     {{From: dec26, Amount: 1}},
		"unsorted": {{From: nov26, Amount: 1}, {From: nov26, Amount: 2}},
		"negative": {{From: nov26, Amount: -1}},
	} {
		if _, err := SimulateGoals(nov26, s, goals); err == nil {
			t.Errorf("%s schedule accepted", name)
		}
	}
}

func TestGoalCheckOnTrackAndLaterDate(t *testing.T) {
	in := GoalCheckInput{
		Start: nov26, Target: YearMonth{2028, time.January}, GoalIndex: 1, Goals: arjunGoals(),
		ToPlan: Rupees(27_000), Current: Rule751510(), ExtraMonthly: Rupees(2_000),
		InvestCounts: true, DaysInCycle: 30, Floor: DefaultDailyFloor, Candidates: StandardRules(),
	}
	res, err := CheckGoalDate(in)
	must(t, err)
	if res.Outcome != OnTrack {
		t.Fatalf("Jan 2028 outcome = %s, want on_track", res.Outcome)
	}

	in.Target = YearMonth{2027, time.January} // 2 months for ₹94,000
	res, err = CheckGoalDate(in)
	must(t, err)
	if res.Outcome != NeedLaterDate {
		t.Fatalf("Jan 2027 outcome = %s, want later_date", res.Outcome)
	}

	in.Target = nov26 // target already here
	res, err = CheckGoalDate(in)
	must(t, err)
	if res.Outcome != NeedLaterDate {
		t.Fatalf("past target outcome = %s, want later_date", res.Outcome)
	}

	in.GoalIndex = 5
	if _, err := CheckGoalDate(in); err == nil {
		t.Error("bad goal index accepted")
	}
}

func TestGoalCheckRespectsFloor(t *testing.T) {
	// A custom split that would leave ₹519 a day is refused when the floor is
	// ₹600 (FR-18): offer a later date instead.
	res, err := CheckGoalDate(GoalCheckInput{
		Start: nov26, Target: YearMonth{2027, time.June}, GoalIndex: 1, Goals: arjunGoals(),
		ToPlan: Rupees(27_000), Current: Rule751510(), ExtraMonthly: Rupees(2_000),
		InvestCounts: true, DaysInCycle: 30, Floor: Rupees(600), Candidates: StandardRules(),
	})
	must(t, err)
	if res.Outcome != NeedLaterDate {
		t.Fatalf("outcome = %s, want later_date", res.Outcome)
	}
}

func TestInvestFlagOff(t *testing.T) {
	a, err := Split(Rupees(27_000), Rule751510())
	must(t, err)
	if got := Totals(a).GoalSavings(false); got != Rupees(2_700) {
		t.Fatalf("goal savings without Invest = %d", got)
	}
	if KindInvest.CountsTowardGoals(false) || !KindInvest.CountsTowardGoals(true) || KindSpend.CountsTowardGoals(true) {
		t.Fatal("CountsTowardGoals is wrong")
	}
}

func TestAffordTight(t *testing.T) {
	r, err := AffordCheck(Rupees(3_000), Rupees(3_600), 7, DefaultDailyFloor)
	must(t, err)
	if r.Verdict != VerdictTight {
		t.Fatalf("verdict = %s, want tight", r.Verdict)
	}
}

func TestRolloverTargets(t *testing.T) {
	r, err := MonthEndRollover(Rupees(310), RolloverToNextSpend)
	must(t, err)
	if r.ToNextSpend != Rupees(310) || r.ToSave != 0 {
		t.Fatalf("rollover = %+v", r)
	}
	r, err = MonthEndRollover(-Rupees(50), RolloverToSave)
	must(t, err)
	if r != (Rollover{}) {
		t.Fatalf("overspent rollover = %+v", r)
	}
	if _, err := MonthEndRollover(1, "elsewhere"); err == nil {
		t.Error("unknown target accepted")
	}
}

func TestRecommend(t *testing.T) {
	for _, tc := range []struct {
		occ       Occupation
		irregular bool
		want      RuleID
	}{
		{OccFirstJob, false, Rule75},
		{OccFreelancer, true, RuleZB},
		{OccStudent, false, Rule80},
		{OccFamily, false, Rule50},
		{OccRetired, false, Rule80},
	} {
		if got := Recommend(tc.occ, tc.irregular); got != tc.want {
			t.Errorf("Recommend(%s, %v) = %s, want %s", tc.occ, tc.irregular, got, tc.want)
		}
	}
}

func TestStandardRulesAreValidAndIndependent(t *testing.T) {
	rules := StandardRules()
	for _, r := range rules {
		if err := r.Validate(); err != nil {
			t.Errorf("%s: %v", r.ID, err)
		}
	}
	rules[0].Buckets[0].BP = 1
	if Rule503020().Buckets[0].BP != 5000 {
		t.Fatal("changing a returned rule changed the preset")
	}
}

func TestAmountRules(t *testing.T) {
	if _, err := Split(Rupees(10_000), CustomAmounts(Rupees(6_000), Rupees(5_000))); !errors.Is(err, ErrAmountsExceedToPlan) {
		t.Errorf("amounts over to plan: %v", err)
	}
	both := CustomAmounts(1, 1)
	both.Buckets = Custom701515().Buckets
	if err := both.Validate(); err == nil {
		t.Error("rule with buckets and amounts accepted")
	}
	if err := CustomAmounts(-1, 0).Validate(); err == nil {
		t.Error("negative invest accepted")
	}
}

func TestEarlySalaryClosesPreviousCycle(t *testing.T) {
	c, err := NewCycle(MustDate(2026, time.December, 1), MustDate(2026, time.November, 28), 1)
	must(t, err)
	if c.PreviousEnd != MustDate(2026, time.November, 27) {
		t.Fatalf("previous cycle ends %s, want 2026-11-27", c.PreviousEnd)
	}
	onTime := december(t)
	if onTime.PreviousEnd != MustDate(2026, time.November, 30) {
		t.Fatalf("on-time previous end %s, want 2026-11-30", onTime.PreviousEnd)
	}
}

func TestPaymentMonthTopUp(t *testing.T) {
	q := FixedCost{Name: "School fees", Amount: Rupees(10_000), RepeatMonths: 3}
	top, err := q.PaymentMonthTopUp()
	must(t, err)
	eq(t, "quarterly top-up", top, Rupees(1))
	m, err := q.MonthlySetAside()
	must(t, err)
	eq(t, "covered when due", m*3+top, q.Amount)

	y := FixedCost{Name: "Insurance", Amount: Rupees(12_000), RepeatMonths: 12}
	top, err = y.PaymentMonthTopUp()
	must(t, err)
	eq(t, "yearly top-up", top, 0)
}

func TestEmergencyFundRange(t *testing.T) {
	if _, err := EmergencyFundTarget(MaxAmount/3 + 1); !errors.Is(err, ErrOutOfRange) {
		t.Errorf("err = %v, want ErrOutOfRange", err)
	}
}
