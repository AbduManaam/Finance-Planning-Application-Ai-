package engine

import (
	"errors"
	"fmt"
	"math/big"
)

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

	oldShares, err := kindShares(in.Old, in.ToPlan)
	if err != nil {
		return ReplanResult{}, fmt.Errorf("old rule: %w", err)
	}
	newShares, err := kindShares(in.New, in.ToPlan)
	if err != nil {
		return ReplanResult{}, fmt.Errorf("new rule: %w", err)
	}
	den := new(big.Int).Mul(big.NewInt(int64(in.DaysInCycle)), big.NewInt(int64(FullSplit)))
	move := func(k int) (Paise, error) {
		v := new(big.Int).Sub(newShares[k], oldShares[k])
		v.Mul(v, big.NewInt(int64(in.DaysLeft)))
		v.Quo(v, den) // truncates toward zero
		if !v.IsInt64() {
			return 0, ErrOverflow
		}
		p := Paise(v.Int64())
		return p - p%PaisePerRupee, nil // whole rupees, toward zero
	}
	var m KindTotals
	if m.Spend, err = move(0); err != nil {
		return ReplanResult{}, err
	}
	if m.Invest, err = move(1); err != nil {
		return ReplanResult{}, err
	}
	if m.Save, err = move(2); err != nil {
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

// kindShares returns each kind's monthly share of toPlan (Spend, Invest,
// Save) scaled by FullSplit, so basis-point and exact-amount rules compare
// exactly: a bp rule gives bp × toPlan, an amount rule gives amount × 10,000.
func kindShares(r Rule, toPlan Paise) ([3]*big.Int, error) {
	scale := big.NewInt(int64(FullSplit))
	if r.Amounts != nil {
		alloc, err := Split(toPlan, r)
		if err != nil {
			return [3]*big.Int{}, err
		}
		t := Totals(alloc)
		return [3]*big.Int{
			new(big.Int).Mul(big.NewInt(int64(t.Spend)), scale),
			new(big.Int).Mul(big.NewInt(int64(t.Invest)), scale),
			new(big.Int).Mul(big.NewInt(int64(t.Save)), scale),
		}, nil
	}
	s, i, v := r.KindBP()
	tp := big.NewInt(int64(toPlan))
	return [3]*big.Int{
		new(big.Int).Mul(big.NewInt(int64(s)), tp),
		new(big.Int).Mul(big.NewInt(int64(i)), tp),
		new(big.Int).Mul(big.NewInt(int64(v)), tp),
	}, nil
}
