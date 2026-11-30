package engine

import "errors"

// ReplanInput describes a "change now" while a cycle is running (FR-48).
type ReplanInput struct {
	ToPlan      Paise `json:"toPlan"`
	Old         Rule  `json:"old"`
	New         Rule  `json:"new"`
	DaysLeft    int   `json:"daysLeft"`    // including today
	DaysInCycle int   `json:"daysInCycle"` // whole cycle
	SpendLeft   Paise `json:"spendLeft"`   // Spend bucket(s) left before the change
}

// ReplanResult is the before → after the app shows before Apply (FR-47).
type ReplanResult struct {
	// Moves is the signed change per kind; it always sums to zero.
	Moves          KindTotals `json:"moves"`
	SpendLeftAfter Paise      `json:"spendLeftAfter"`
	DailyBefore    Paise      `json:"dailyBefore"`
	DailyAfter     Paise      `json:"dailyAfter"`
	// OverLimit is how far Spend is already over its new limit (spec §5B
	// step 4); the app offers to take it from Save or carry it over.
	OverLimit Paise `json:"overLimit"`
}

// Replan applies a new rule to the rest of the cycle only. Money already spent
// stays; each kind moves by (new − old) × to plan × days left ÷ days in cycle,
// truncated to the whole rupee, and any rupee left by truncation goes to Save
// so no rupee is lost (ADR-0003 §3).
func Replan(in ReplanInput) (ReplanResult, error) {
	if err := checkAmount(in.ToPlan); err != nil {
		return ReplanResult{}, err
	}
	if !InRange(in.SpendLeft) {
		return ReplanResult{}, ErrOutOfRange
	}
	if in.DaysLeft < 1 || in.DaysInCycle < in.DaysLeft {
		return ReplanResult{}, errors.New("engine: need 1 <= days left <= days in cycle")
	}
	if err := in.Old.Validate(); err != nil {
		return ReplanResult{}, err
	}
	if err := in.New.Validate(); err != nil {
		return ReplanResult{}, err
	}

	os, oi, ov := in.Old.KindBP()
	ns, ni, nv := in.New.KindBP()
	move := func(delta BasisPoints) (Paise, error) {
		mag := delta
		if mag < 0 {
			mag = -mag
		}
		p, err := mulDivFloor(in.ToPlan, int64(mag)*int64(in.DaysLeft), int64(in.DaysInCycle)*int64(FullSplit))
		if err != nil {
			return 0, err
		}
		p = FloorRupee(p)
		if delta < 0 {
			p = -p
		}
		return p, nil
	}
	var m KindTotals
	var err error
	if m.Spend, err = move(ns - os); err != nil {
		return ReplanResult{}, err
	}
	if m.Invest, err = move(ni - oi); err != nil {
		return ReplanResult{}, err
	}
	if m.Save, err = move(nv - ov); err != nil {
		return ReplanResult{}, err
	}
	m.Save -= m.Sum() // truncation remainder goes to Save; moves now sum to 0

	res := ReplanResult{Moves: m, SpendLeftAfter: in.SpendLeft + m.Spend}
	if res.DailyBefore, err = DailySafe(in.SpendLeft, in.DaysLeft); err != nil {
		return ReplanResult{}, err
	}
	if res.DailyAfter, err = DailySafe(res.SpendLeftAfter, in.DaysLeft); err != nil {
		return ReplanResult{}, err
	}
	if res.SpendLeftAfter < 0 {
		res.OverLimit = -res.SpendLeftAfter
	}
	return res, nil
}
