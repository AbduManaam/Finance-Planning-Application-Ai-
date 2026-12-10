package engine

import (
	"errors"
	"fmt"
)

// Frequency says how often an income arrives (FR-8).
type Frequency string

// Income frequencies.
const (
	Monthly   Frequency = "monthly"
	Irregular Frequency = "irregular"
)

// Income is one source as the plan sees it. Minimum is the lowest normal
// month of an irregular income; it is ignored for monthly income.
type Income struct {
	Frequency Frequency `json:"frequency"`
	Amount    Paise     `json:"amount"`
	Minimum   *Paise    `json:"minimum,omitempty"`
}

// ErrTooManyIncomes keeps the sum far inside MaxAmount.
var ErrTooManyIncomes = errors.New("engine: too many incomes")

// maxIncomes bounds the number of sources one plan adds up.
const maxIncomes = 100

// PlannableIncome is the monthly income one combined plan is built on (FR-9,
// Q-O): monthly income at its amount, irregular income at its minimum (zero
// when none is given), never money that may not come (Q-J, FR-8).
func PlannableIncome(incomes []Income) (Paise, error) {
	if len(incomes) > maxIncomes {
		return 0, ErrTooManyIncomes
	}
	var total Paise
	for i, in := range incomes {
		var part Paise
		switch in.Frequency {
		case Monthly:
			part = in.Amount
		case Irregular:
			if in.Minimum != nil {
				part = *in.Minimum
			}
		default:
			return 0, fmt.Errorf("engine: income %d has unknown frequency %q", i, in.Frequency)
		}
		if err := checkAmount(part); err != nil {
			return 0, fmt.Errorf("income %d: %w", i, err)
		}
		total += part
	}
	if !InRange(total) {
		return 0, ErrOutOfRange
	}
	return total, nil
}
