package engine

import "fmt"

// RuleSummaryInput asks what one rule does with this month's money (FR-20).
type RuleSummaryInput struct {
	ToPlan       Paise     `json:"toPlan"`
	Rule         Rule      `json:"rule"`
	DaysInCycle  int       `json:"daysInCycle"`
	InvestCounts bool      `json:"investCounts"` // D-3
	Start        YearMonth `json:"start"`
	Goals        []Goal    `json:"goals"` // priority order
}

// RuleSummary is everything a rule screen shows, so the app never adds,
// divides or rounds an amount itself (CLAUDE.md, ADR-0007).
type RuleSummary struct {
	Buckets []Allocation `json:"buckets"`
	Totals  KindTotals   `json:"totals"`
	// Spend per month, week and day.
	Spend Period `json:"spend"`
	// Invest plus Save per month, week and day ("you'll set aside").
	SetAside Period `json:"setAside"`
	// What fills goals each month: Save, plus Invest when it counts.
	GoalsPerMonth Paise      `json:"goalsPerMonth"`
	Goals         []GoalDate `json:"goals"`
}

// SummarizeRule splits toPlan by the rule and reports the periods and the
// goal dates the split gives, if this rule is kept from Start onward.
func SummarizeRule(in RuleSummaryInput) (RuleSummary, error) {
	allocs, err := Split(in.ToPlan, in.Rule)
	if err != nil {
		return RuleSummary{}, err
	}
	totals := Totals(allocs)
	spend, err := Periods(totals.Spend, in.DaysInCycle)
	if err != nil {
		return RuleSummary{}, fmt.Errorf("spend: %w", err)
	}
	aside, err := Periods(totals.Invest+totals.Save, in.DaysInCycle)
	if err != nil {
		return RuleSummary{}, fmt.Errorf("set aside: %w", err)
	}
	perMonth := totals.GoalSavings(in.InvestCounts)
	goals := []GoalDate{}
	if len(in.Goals) > 0 {
		goals, err = SimulateGoals(in.Start, []Segment{{From: in.Start, Amount: perMonth}}, in.Goals)
		if err != nil {
			return RuleSummary{}, err
		}
	}
	return RuleSummary{
		Buckets:       allocs,
		Totals:        totals,
		Spend:         spend,
		SetAside:      aside,
		GoalsPerMonth: perMonth,
		Goals:         goals,
	}, nil
}
