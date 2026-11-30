package engine

import (
	"errors"
	"fmt"
)

// Allocation is the money given to one bucket for a cycle.
type Allocation struct {
	Name   string `json:"name"`
	Kind   Kind   `json:"kind"`
	Amount Paise  `json:"amount"`
}

// KindTotals sums money per bucket kind.
type KindTotals struct {
	Spend  Paise `json:"spend"`
	Invest Paise `json:"invest"`
	Save   Paise `json:"save"`
}

// Sum returns Spend + Invest + Save.
func (t KindTotals) Sum() Paise { return t.Spend + t.Invest + t.Save }

// GoalSavings returns the money that fills goals each month (D-3).
func (t KindTotals) GoalSavings(investCounts bool) Paise {
	s := t.Save
	if investCounts {
		s += t.Invest
	}
	return s
}

// Totals sums allocations per kind.
func Totals(allocs []Allocation) KindTotals {
	var t KindTotals
	for _, a := range allocs {
		switch a.Kind {
		case KindSpend:
			t.Spend += a.Amount
		case KindInvest:
			t.Invest += a.Amount
		case KindSave:
			t.Save += a.Amount
		}
	}
	return t
}

// Errors returned by input validation.
var (
	ErrNegativeAmount = errors.New("engine: amount must not be negative")
	ErrOutOfRange     = errors.New("engine: amount is outside the supported range")
	ErrNoSaveBucket   = errors.New("engine: rule has no save bucket for leftover rupees")
)

func checkAmount(p Paise) error {
	if p < 0 {
		return ErrNegativeAmount
	}
	if !InRange(p) {
		return ErrOutOfRange
	}
	return nil
}

// Split divides toPlan by the rule (FR-24): each bucket is floored to the
// rupee and every leftover paisa goes to the first save bucket, so the
// allocations always add up to toPlan exactly.
func Split(toPlan Paise, r Rule) ([]Allocation, error) {
	if err := checkAmount(toPlan); err != nil {
		return nil, err
	}
	if err := r.Validate(); err != nil {
		return nil, err
	}
	if r.Amounts != nil {
		return splitAmounts(toPlan, *r.Amounts)
	}
	allocs := make([]Allocation, len(r.Buckets))
	saveIdx := -1
	var used Paise
	for i, b := range r.Buckets {
		share, err := mulDivFloor(toPlan, int64(b.BP), int64(FullSplit))
		if err != nil {
			return nil, err
		}
		amt := FloorRupee(share)
		allocs[i] = Allocation{Name: b.Name, Kind: b.Kind, Amount: amt}
		used += amt
		if saveIdx < 0 && b.Kind == KindSave {
			saveIdx = i
		}
	}
	if left := toPlan - used; left > 0 {
		if saveIdx < 0 {
			return nil, fmt.Errorf("%w (%d paise left)", ErrNoSaveBucket, left)
		}
		allocs[saveIdx].Amount += left
	}
	return allocs, nil
}

// ErrAmountsExceedToPlan means an exact-amount rule's Invest and Save are
// more than "to plan", so Spend would be negative.
var ErrAmountsExceedToPlan = errors.New("engine: invest and save amounts exceed to plan")

func splitAmounts(toPlan Paise, a AmountSplit) ([]Allocation, error) {
	spend := toPlan - a.Invest - a.Save
	if spend < 0 {
		return nil, fmt.Errorf("%w by %d paise", ErrAmountsExceedToPlan, -spend)
	}
	return []Allocation{
		{Name: "Spend", Kind: KindSpend, Amount: spend},
		{Name: "Invest", Kind: KindInvest, Amount: a.Invest},
		{Name: "Save", Kind: KindSave, Amount: a.Save},
	}, nil
}

// Job is one named line of a zero-based plan (FR-23).
type Job struct {
	Name   string `json:"name"`
	Kind   Kind   `json:"kind"`
	Amount Paise  `json:"amount"`
}

// UnassignedError reports money not yet given a job in a zero-based plan.
// Left is negative when jobs assign more than the amount.
type UnassignedError struct{ Left Paise }

func (e *UnassignedError) Error() string {
	return fmt.Sprintf("engine: zero-based plan must reach ₹0 left (left %d paise)", e.Left)
}

// ZeroBased checks that every rupee of amount has a job (FR-23) and returns
// the jobs as allocations. It fails with *UnassignedError until exactly ₹0 is
// left, which is when the app enables Save.
func ZeroBased(amount Paise, jobs []Job) ([]Allocation, error) {
	if err := checkAmount(amount); err != nil {
		return nil, err
	}
	allocs := make([]Allocation, 0, len(jobs))
	var used Paise
	for _, j := range jobs {
		if j.Name == "" || !j.Kind.Valid() {
			return nil, fmt.Errorf("engine: job %q has an invalid name or kind %q", j.Name, j.Kind)
		}
		if err := checkAmount(j.Amount); err != nil {
			return nil, fmt.Errorf("job %q: %w", j.Name, err)
		}
		used += j.Amount
		if used > MaxAmount {
			return nil, ErrOutOfRange
		}
		allocs = append(allocs, Allocation(j))
	}
	if left := amount - used; left != 0 {
		return nil, &UnassignedError{Left: left}
	}
	return allocs, nil
}

// ApproxPercents returns each kind's share of toPlan as a whole percent,
// rounded half up, for display only ("≈ 58·15·27"). Never use it to compute
// money (ADR-0003 §4).
func ApproxPercents(t KindTotals, toPlan Paise) (spend, invest, save int64, err error) {
	if toPlan <= 0 {
		return 0, 0, 0, ErrNegativeAmount
	}
	pct := func(p Paise) (int64, error) {
		// round(p × 100 ÷ toPlan) = floor((p × 200 + toPlan) ÷ (2 × toPlan))
		v, err := mulDivFloor(p, 200, 1)
		if err != nil {
			return 0, err
		}
		r, err := mulDivFloor(v+toPlan, 1, 2*int64(toPlan))
		return int64(r), err
	}
	if spend, err = pct(t.Spend); err != nil {
		return 0, 0, 0, err
	}
	if invest, err = pct(t.Invest); err != nil {
		return 0, 0, 0, err
	}
	save, err = pct(t.Save)
	return spend, invest, save, err
}
