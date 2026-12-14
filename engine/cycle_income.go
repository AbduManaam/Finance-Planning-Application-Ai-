package engine

import (
	"fmt"
)

// BonusChoice decides where extra salary above the expected amount goes (FR-39).
type BonusChoice string

// Extra salary choices per app-spec §6A.
const (
	BonusGoals  BonusChoice = "goals"
	BonusSpend  BonusChoice = "spend"
	BonusIgnore BonusChoice = "ignore"
)

// CycleIncomeKind describes how the received salary compares to expectations.
type CycleIncomeKind string

// Cycle income outcomes for FR-39 and FR-40.
const (
	CycleIncomeExact     CycleIncomeKind = "exact"
	CycleIncomeLower     CycleIncomeKind = "lower"
	CycleIncomeExtra     CycleIncomeKind = "extra"
	CycleIncomeShortfall CycleIncomeKind = "shortfall"
)

// CycleIncomeInput holds the inputs needed to resolve one cycle's actual
// salary without changing the user's usual salary (FR-39, FR-40).
type CycleIncomeInput struct {
	ExpectedIncome Paise       `json:"expectedIncome"`
	ActualIncome   Paise       `json:"actualIncome"`
	Costs          []FixedCost `json:"costs"`
	Rule           Rule        `json:"rule"`
	DaysInCycle    int         `json:"daysInCycle"`
	BonusChoice    BonusChoice `json:"bonusChoice,omitempty"`
	InvestCounts   bool        `json:"investCounts"`
}

// CycleIncomeResult is the Go-calculated allocation for a cycle's actual salary.
type CycleIncomeResult struct {
	Kind          CycleIncomeKind `json:"kind"`
	Expected      Paise           `json:"expected"`
	Actual        Paise           `json:"actual"`
	MonthlyFixed  Paise           `json:"monthlyFixed"`
	ToPlan        Paise           `json:"toPlan"`
	Shortfall     Paise           `json:"shortfall"`
	ShortBy       Paise           `json:"shortBy"`
	Extra         Paise           `json:"extra"`
	Buckets       []Allocation    `json:"buckets"`
	Totals        KindTotals      `json:"totals"`
	Spend         Period          `json:"spend"`
	GoalsPerMonth Paise           `json:"goalsPerMonth"`
}

// ResolveCycleIncome works out how a cycle's actual salary affects the plan
// (FR-39, FR-40):
//   - actual < fixed costs: Shortfall (₹0 buckets + exact shortfall amount).
//   - actual < expected: re-splits actual − fixed costs by the rule.
//   - actual > expected: splits expected − fixed costs, then routes extra by BonusChoice.
//   - actual == expected: splits expected − fixed costs normally.
func ResolveCycleIncome(in CycleIncomeInput) (CycleIncomeResult, error) {
	if err := checkAmount(in.ExpectedIncome); err != nil {
		return CycleIncomeResult{}, fmt.Errorf("expected income: %w", err)
	}
	if err := checkAmount(in.ActualIncome); err != nil {
		return CycleIncomeResult{}, fmt.Errorf("actual income: %w", err)
	}
	if in.DaysInCycle < 1 {
		return CycleIncomeResult{}, ErrNoDaysLeft
	}
	if err := in.Rule.Validate(); err != nil {
		return CycleIncomeResult{}, err
	}
	choice := in.BonusChoice
	if choice == "" {
		choice = BonusIgnore
	}
	switch choice {
	case BonusGoals, BonusSpend, BonusIgnore:
	default:
		return CycleIncomeResult{}, fmt.Errorf("engine: unknown bonus choice %q", choice)
	}

	fixed, err := MonthlyFixed(in.Costs)
	if err != nil {
		return CycleIncomeResult{}, err
	}

	var shortBy, extra Paise
	if in.ActualIncome < in.ExpectedIncome {
		shortBy = in.ExpectedIncome - in.ActualIncome
	} else if in.ActualIncome > in.ExpectedIncome {
		extra = in.ActualIncome - in.ExpectedIncome
	}

	if in.ActualIncome < fixed {
		return CycleIncomeResult{
			Kind:         CycleIncomeShortfall,
			Expected:     in.ExpectedIncome,
			Actual:       in.ActualIncome,
			MonthlyFixed: fixed,
			Shortfall:    fixed - in.ActualIncome,
			ShortBy:      shortBy,
			Extra:        extra,
			Buckets:      zeroBuckets(in.Rule),
		}, nil
	}

	var kind CycleIncomeKind
	var toPlan Paise
	var buckets []Allocation

	switch {
	case in.ActualIncome < in.ExpectedIncome:
		kind = CycleIncomeLower
		toPlan = in.ActualIncome - fixed
		buckets, err = Split(toPlan, in.Rule)
		if err != nil {
			return CycleIncomeResult{}, err
		}
	case in.ActualIncome > in.ExpectedIncome:
		kind = CycleIncomeExtra
		if in.ExpectedIncome < fixed {
			toPlan = in.ActualIncome - fixed
			buckets, err = Split(toPlan, in.Rule)
			if err != nil {
				return CycleIncomeResult{}, err
			}
			break
		}
		baseToPlan := in.ExpectedIncome - fixed
		buckets, err = Split(baseToPlan, in.Rule)
		if err != nil {
			return CycleIncomeResult{}, err
		}
		toPlan, err = applyBonus(buckets, baseToPlan, extra, choice)
		if err != nil {
			return CycleIncomeResult{}, err
		}
	default:
		kind = CycleIncomeExact
		toPlan = in.ActualIncome - fixed
		buckets, err = Split(toPlan, in.Rule)
		if err != nil {
			return CycleIncomeResult{}, err
		}
	}

	totals := Totals(buckets)
	spend, err := Periods(totals.Spend, in.DaysInCycle)
	if err != nil {
		return CycleIncomeResult{}, err
	}
	return CycleIncomeResult{
		Kind:          kind,
		Expected:      in.ExpectedIncome,
		Actual:        in.ActualIncome,
		MonthlyFixed:  fixed,
		ToPlan:        toPlan,
		ShortBy:       shortBy,
		Extra:         extra,
		Buckets:       buckets,
		Totals:        totals,
		Spend:         spend,
		GoalsPerMonth: totals.GoalSavings(in.InvestCounts),
	}, nil
}

func zeroBuckets(r Rule) []Allocation {
	if r.Amounts != nil {
		return []Allocation{
			{Name: "Spend", Kind: KindSpend, Amount: 0},
			{Name: "Invest", Kind: KindInvest, Amount: 0},
			{Name: "Save", Kind: KindSave, Amount: 0},
		}
	}
	out := make([]Allocation, len(r.Buckets))
	for i, b := range r.Buckets {
		out[i] = Allocation{Name: b.Name, Kind: b.Kind, Amount: 0}
	}
	return out
}

func applyBonus(buckets []Allocation, baseToPlan, extra Paise, choice BonusChoice) (Paise, error) {
	if choice == BonusIgnore {
		return baseToPlan, nil
	}
	want := KindSave
	if choice == BonusSpend {
		want = KindSpend
	}
	idx := -1
	for i, b := range buckets {
		if b.Kind == want {
			idx = i
			break
		}
	}
	if idx < 0 && choice == BonusGoals {
		for i, b := range buckets {
			if b.Kind == KindInvest {
				idx = i
				break
			}
		}
	}
	if idx < 0 {
		if want == KindSave {
			return 0, ErrNoSaveBucket
		}
		return 0, fmt.Errorf("engine: rule has no spend bucket for extra salary")
	}
	if baseToPlan > MaxAmount-extra {
		return 0, ErrOutOfRange
	}
	buckets[idx].Amount += extra
	return baseToPlan + extra, nil
}
