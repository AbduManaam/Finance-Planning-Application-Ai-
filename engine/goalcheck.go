package engine

import (
	"errors"
	"fmt"
)

// DefaultDailyFloor is the default minimum daily spend a suggestion may leave
// (FR-18, D-5: ₹200, user-editable).
const DefaultDailyFloor Paise = 200 * PaisePerRupee

// GoalCheckInput asks whether goal GoalIndex can be ready before Target.
type GoalCheckInput struct {
	Start     YearMonth `json:"start"`     // first month that contributes
	Target    YearMonth `json:"target"`    // money must be ready before this month starts (Q-E)
	GoalIndex int       `json:"goalIndex"` // index into Goals (priority order)
	Goals     []Goal    `json:"goals"`

	ToPlan         Paise  `json:"toPlan"`                   // income − fixed for the plan being checked
	Current        Rule   `json:"current"`                  // the plan's rule today
	ExtraMonthly   Paise  `json:"extraMonthly"`             // other money to goals each month (e.g. freelance jobs)
	FirstMonthPool *Paise `json:"firstMonthPool,omitempty"` // optional funded/partial Month 0 remaining pool
	InvestCounts   bool   `json:"investCounts"`             // D-3
	DaysInCycle    int    `json:"daysInCycle"`              // for the daily figure of a suggestion
	Floor          Paise  `json:"floor"`                    // minimum daily spend (FR-18)
	// Candidates are the standard rules to try, in display order.
	Candidates []Rule `json:"candidates"`
}

// GoalOutcome is the first fix that works, in the order of spec §4 Case B.
type GoalOutcome string

// Goal check outcomes.
const (
	OnTrack       GoalOutcome = "on_track"
	UseRule       GoalOutcome = "standard_rule" // a standard rule reaches the date
	UseCustom     GoalOutcome = "custom_split"  // move only the gap from Spend to Save
	NeedLaterDate GoalOutcome = "later_date"    // no safe split; offer a later date / smaller target
)

// GoalCheckResult is the suggestion and the numbers behind it.
type GoalCheckResult struct {
	Outcome         GoalOutcome `json:"outcome"`
	MonthsLeft      int         `json:"monthsLeft"`
	NeededPerMonth  Paise       `json:"neededPerMonth"`
	CurrentPerMonth Paise       `json:"currentPerMonth"`
	// Rule is the rule to apply: the standard rule for UseRule, or an
	// exact-amount rule (CustomAmounts) for UseCustom.
	Rule *Rule `json:"rule,omitempty"`
	// Split is the kind totals of the suggestion (UseRule or UseCustom),
	// stored as exact amounts (ADR-0003 §4).
	Split *KindTotals `json:"split,omitempty"`
	// ApproxPercent is Split as whole percents for display ("≈ 58·15·27").
	ApproxPercent []int64 `json:"approxPercent,omitempty"`
	DailySpend    Paise   `json:"dailySpend,omitempty"`
	// ReadyByNow is when the goal is ready on the current plan (the "or keep
	// my plan" option).
	ReadyByNow GoalDate `json:"readyByNow"`
}

// CheckGoalDate implements FR-17 and FR-18. Needed per month = what this goal
// and every higher-priority goal still need ÷ months left, rounded up to ₹10;
// months left count from Start up to but not including Target (Q-E). It then
// suggests, in order: keep (on track), the standard rule that reaches the date
// keeping the most Spend, a custom split that moves only the gap from Spend to
// Save, or a later date when every option leaves less than Floor a day.
func CheckGoalDate(in GoalCheckInput) (GoalCheckResult, error) {
	if in.GoalIndex < 0 || in.GoalIndex >= len(in.Goals) {
		return GoalCheckResult{}, errors.New("engine: goal index out of range")
	}
	if in.DaysInCycle < 1 {
		return GoalCheckResult{}, ErrNoDaysLeft
	}
	if err := checkAmount(in.ExtraMonthly); err != nil {
		return GoalCheckResult{}, err
	}
	if err := checkAmount(in.Floor); err != nil {
		return GoalCheckResult{}, err
	}
	curAlloc, err := Split(in.ToPlan, in.Current)
	if err != nil {
		return GoalCheckResult{}, err
	}
	cur := Totals(curAlloc)

	res := GoalCheckResult{CurrentPerMonth: cur.GoalSavings(in.InvestCounts) + in.ExtraMonthly}
	schedule := []Segment{{From: in.Start, Amount: res.CurrentPerMonth}}
	if in.FirstMonthPool != nil {
		if err := checkAmount(*in.FirstMonthPool); err != nil {
			return GoalCheckResult{}, fmt.Errorf("first month pool: %w", err)
		}
		schedule = []Segment{
			{From: in.Start, Amount: *in.FirstMonthPool},
			{From: in.Start.AddMonths(1), Amount: res.CurrentPerMonth},
		}
	}
	dates, err := SimulateGoals(in.Start, schedule, in.Goals)
	if err != nil {
		return GoalCheckResult{}, err
	}
	res.ReadyByNow = dates[in.GoalIndex]

	var remaining Paise
	for _, g := range in.Goals[:in.GoalIndex+1] {
		if err := checkAmount(g.Target); err != nil {
			return GoalCheckResult{}, fmt.Errorf("goal %q: %w", g.Name, err)
		}
		remaining += g.remaining()
		if remaining > MaxAmount {
			return GoalCheckResult{}, ErrOutOfRange
		}
	}
	res.MonthsLeft = in.Start.MonthsUntil(in.Target)
	if remaining == 0 {
		res.Outcome = OnTrack
		return res, nil
	}
	if res.MonthsLeft < 1 {
		res.Outcome = NeedLaterDate
		return res, nil
	}
	if in.FirstMonthPool != nil {
		if *in.FirstMonthPool >= remaining {
			res.Outcome = OnTrack
			return res, nil
		}
		afterMonth0 := remaining - *in.FirstMonthPool
		if res.MonthsLeft <= 1 {
			res.NeededPerMonth = ceilToTenRupees(afterMonth0)
			res.Outcome = NeedLaterDate
			return res, nil
		}
		res.NeededPerMonth = ceilToTenRupees(ceilDiv(afterMonth0, int64(res.MonthsLeft-1)))
	} else {
		res.NeededPerMonth = ceilToTenRupees(ceilDiv(remaining, int64(res.MonthsLeft)))
	}
	if res.CurrentPerMonth >= res.NeededPerMonth {
		res.Outcome = OnTrack
		return res, nil
	}

	if err := res.tryStandardRules(in); err != nil {
		return GoalCheckResult{}, err
	}
	if res.Outcome == UseRule {
		return res, nil
	}
	return res, res.tryCustom(in, cur)
}

func (res *GoalCheckResult) tryStandardRules(in GoalCheckInput) error {
	var best *KindTotals
	for _, r := range in.Candidates {
		alloc, err := Split(in.ToPlan, r)
		if err != nil {
			return fmt.Errorf("candidate rule %q: %w", r.ID, err)
		}
		t := Totals(alloc)
		if t.GoalSavings(in.InvestCounts)+in.ExtraMonthly < res.NeededPerMonth {
			continue
		}
		daily, err := DailySafe(t.Spend, in.DaysInCycle)
		if err != nil {
			return err
		}
		if daily < in.Floor || (best != nil && t.Spend <= best.Spend) {
			continue
		}
		rule := r
		best, res.Rule, res.DailySpend = &t, &rule, daily
	}
	if best != nil {
		res.Outcome, res.Split = UseRule, best
		return res.setPercents(in.ToPlan)
	}
	return nil
}

func (res *GoalCheckResult) tryCustom(in GoalCheckInput, cur KindTotals) error {
	gap := res.NeededPerMonth - res.CurrentPerMonth
	custom := KindTotals{Spend: cur.Spend - gap, Invest: cur.Invest, Save: cur.Save + gap}
	if custom.Spend < 0 {
		res.Outcome = NeedLaterDate
		return nil
	}
	daily, err := DailySafe(custom.Spend, in.DaysInCycle)
	if err != nil {
		return err
	}
	if daily < in.Floor {
		res.Outcome = NeedLaterDate
		return nil
	}
	rule := CustomAmounts(custom.Invest, custom.Save)
	res.Outcome, res.Rule, res.Split, res.DailySpend = UseCustom, &rule, &custom, daily
	return res.setPercents(in.ToPlan)
}

func (res *GoalCheckResult) setPercents(toPlan Paise) error {
	s, i, v, err := ApproxPercents(*res.Split, toPlan)
	if err != nil {
		return err
	}
	res.ApproxPercent = []int64{s, i, v}
	return nil
}
