package engine

import "errors"

// SpendStatus is where the Spend bucket stands after the cycle's spends
// (FR-25, FR-52): what was spent, what is left and safe to spend today.
type SpendStatus struct {
	Spent     Paise `json:"spent"`
	SpendLeft Paise `json:"spendLeft"`
	Daily     Paise `json:"daily"`
}

// MaxSpends is the most spends one status may add up. It keeps the sum
// inside int64 (5000 × MaxAmount) and is far above any real cycle.
const MaxSpends = 5000

// Errors returned by Status.
var (
	ErrTooManySpends = errors.New("engine: too many spends")
	ErrZeroSpend     = errors.New("engine: a spend must be more than zero")
)

// Status adds up the cycle's spends and takes them from the Spend budget.
// Spend left can go below zero (overspent); safe to spend today is then ₹0
// (DailySafe). Each spend must be a positive amount.
func Status(budget Paise, spends []Paise, daysLeft int) (SpendStatus, error) {
	if err := checkAmount(budget); err != nil {
		return SpendStatus{}, err
	}
	if len(spends) > MaxSpends {
		return SpendStatus{}, ErrTooManySpends
	}
	var spent Paise
	for _, s := range spends {
		if err := checkAmount(s); err != nil {
			return SpendStatus{}, err
		}
		if s == 0 {
			return SpendStatus{}, ErrZeroSpend
		}
		spent += s
	}
	if !InRange(spent) {
		return SpendStatus{}, ErrOutOfRange
	}
	left := budget - spent
	daily, err := DailySafe(left, daysLeft)
	if err != nil {
		return SpendStatus{}, err
	}
	return SpendStatus{Spent: spent, SpendLeft: left, Daily: daily}, nil
}
