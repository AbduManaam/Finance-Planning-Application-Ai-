package engine

import "fmt"

// RolloverTarget is where unspent Spend goes at cycle end (FR-52).
type RolloverTarget string

// Rollover targets.
const (
	RolloverToSave      RolloverTarget = "save"       // default
	RolloverToNextSpend RolloverTarget = "next_spend" // user choice
)

// Rollover is the month-end move of unspent Spend.
type Rollover struct {
	ToSave      Paise `json:"toSave"`
	ToNextSpend Paise `json:"toNextSpend"`
}

// MonthEndRollover moves unspent Spend to Save by default, or to next cycle's
// Spend when the user chose that (FR-52). Overspent cycles roll nothing; the
// amount is counted once, in the cycle it was left over (ADR-0003 §5).
func MonthEndRollover(unspent Paise, to RolloverTarget) (Rollover, error) {
	if !InRange(unspent) {
		return Rollover{}, ErrOutOfRange
	}
	if to != RolloverToSave && to != RolloverToNextSpend {
		return Rollover{}, fmt.Errorf("engine: unknown rollover target %q", to)
	}
	if unspent <= 0 {
		return Rollover{}, nil
	}
	if to == RolloverToNextSpend {
		return Rollover{ToNextSpend: unspent}, nil
	}
	return Rollover{ToSave: unspent}, nil
}
