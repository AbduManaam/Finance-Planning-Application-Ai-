package engine

import (
	"errors"
	"testing"
	"time"
)

// Arjun on 75·15·10, salary only (CLAUDE.md must-pass fixtures).
func TestSummarizeRuleArjun(t *testing.T) {
	got, err := SummarizeRule(RuleSummaryInput{
		ToPlan:       Rupees(27_000),
		Rule:         Rule751510(),
		DaysInCycle:  30,
		InvestCounts: true,
		Start:        YearMonth{Year: 2026, Month: time.November},
		Goals: []Goal{
			{Name: "Emergency fund", Target: Rupees(54_000)},
			{Name: "Manali trip", Target: Rupees(40_000)},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if got.Totals != (KindTotals{Spend: Rupees(20_250), Invest: Rupees(4_050), Save: Rupees(2_700)}) {
		t.Errorf("totals = %+v", got.Totals)
	}
	if got.Spend != (Period{Month: Rupees(20_250), Week: Rupees(4_725), Day: Rupees(675)}) {
		t.Errorf("spend = %+v", got.Spend)
	}
	if got.SetAside != (Period{Month: Rupees(6_750), Week: Rupees(1_575), Day: Rupees(225)}) {
		t.Errorf("set aside = %+v", got.SetAside)
	}
	if got.GoalsPerMonth != Rupees(6_750) {
		t.Errorf("goals per month = %d", got.GoalsPerMonth)
	}
	want := []YearMonth{{Year: 2027, Month: time.June}, {Year: 2027, Month: time.December}}
	for i, g := range got.Goals {
		if g.ReadyBy != want[i] || !g.Reachable {
			t.Errorf("goal %q ready %v, want %v", g.Name, g.ReadyBy, want[i])
		}
	}
}

func TestSummarizeRuleWithoutGoalsOrInvest(t *testing.T) {
	got, err := SummarizeRule(RuleSummaryInput{
		ToPlan: Rupees(27_000), Rule: Rule751510(), DaysInCycle: 30, InvestCounts: false,
		Start: YearMonth{Year: 2026, Month: time.November},
	})
	if err != nil {
		t.Fatal(err)
	}
	if got.GoalsPerMonth != Rupees(2_700) || got.Goals == nil || len(got.Goals) != 0 {
		t.Errorf("goals per month %d, goals %v", got.GoalsPerMonth, got.Goals)
	}
}

func TestSummarizeRuleRejectsBadRule(t *testing.T) {
	_, err := SummarizeRule(RuleSummaryInput{
		ToPlan: Rupees(27_000), Rule: Custom(7500, 1500, 1500), DaysInCycle: 30,
		Start: YearMonth{Year: 2026, Month: time.November},
	})
	if !errors.Is(err, ErrSplitTotal) {
		t.Fatalf("err = %v", err)
	}
	_, err = SummarizeRule(RuleSummaryInput{
		ToPlan: Rupees(27_000), Rule: Rule751510(), DaysInCycle: 0,
		Start: YearMonth{Year: 2026, Month: time.November},
	})
	if err == nil {
		t.Fatal("zero-day cycle accepted")
	}
}
