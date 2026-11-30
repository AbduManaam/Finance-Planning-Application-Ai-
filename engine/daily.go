package engine

import "errors"

// ErrNoDaysLeft is returned when a per-day amount is asked for with no days.
var ErrNoDaysLeft = errors.New("engine: days left must be at least 1")

// DailySafe is safe to spend today: Spend left ÷ days left, floored to the
// rupee (ADR-0003 §2). It is ₹0 when Spend is used up or overdrawn.
func DailySafe(spendLeft Paise, daysLeft int) (Paise, error) {
	if daysLeft < 1 {
		return 0, ErrNoDaysLeft
	}
	if spendLeft <= 0 {
		return 0, nil
	}
	if !InRange(spendLeft) {
		return 0, ErrOutOfRange
	}
	return FloorRupee(spendLeft / Paise(daysLeft)), nil
}

// Period shows an amount per month, week and day (FR-20).
type Period struct {
	Month Paise `json:"month"`
	Week  Paise `json:"week"`
	Day   Paise `json:"day"`
}

// Periods spreads a cycle amount over its days: Day is floored to the rupee
// and Week is Day × 7 (₹20,250 over 30 days → ₹675 a day, ₹4,725 a week).
func Periods(amount Paise, daysInCycle int) (Period, error) {
	if err := checkAmount(amount); err != nil {
		return Period{}, err
	}
	day, err := DailySafe(amount, daysInCycle)
	if err != nil {
		return Period{}, err
	}
	return Period{Month: amount, Week: day * 7, Day: day}, nil
}
