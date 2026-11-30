package engine

import (
	"fmt"
)

// FixedCost is a payment due every RepeatMonths months (FR-10, FR-11).
type FixedCost struct {
	Name         string `json:"name"`
	Amount       Paise  `json:"amount"`
	RepeatMonths int    `json:"repeatMonths"`
}

// MonthlySetAside returns the amount to set aside each month: amount ÷ months
// between payments, floored to the rupee (FR-12, ADR-0003 §2).
func (c FixedCost) MonthlySetAside() (Paise, error) {
	switch c.RepeatMonths {
	case 1, 2, 3, 6, 12:
	default:
		return 0, fmt.Errorf("engine: cost %q repeats every %d months; want 1, 2, 3, 6 or 12", c.Name, c.RepeatMonths)
	}
	if err := checkAmount(c.Amount); err != nil {
		return 0, fmt.Errorf("cost %q: %w", c.Name, err)
	}
	return FloorRupee(c.Amount / Paise(c.RepeatMonths)), nil
}

// PaymentMonthTopUp is what flooring leaves short when the cost falls due:
// amount − set-aside × months. The payment month sets aside this much extra
// (ADR-0003 §2), e.g. ₹10,000 every 3 months → ₹3,333 a month + ₹1.
func (c FixedCost) PaymentMonthTopUp() (Paise, error) {
	m, err := c.MonthlySetAside()
	if err != nil {
		return 0, err
	}
	return c.Amount - m*Paise(c.RepeatMonths), nil
}

// MonthlyFixed sums the monthly set-aside of every cost.
func MonthlyFixed(costs []FixedCost) (Paise, error) {
	var total Paise
	for _, c := range costs {
		m, err := c.MonthlySetAside()
		if err != nil {
			return 0, err
		}
		total += m
		if total > MaxAmount {
			return 0, ErrOutOfRange
		}
	}
	return total, nil
}

// ShortfallError reports income below fixed costs (FR-40): no rule can split
// a negative amount, so the app warns and offers to cut a cost or use savings.
type ShortfallError struct{ Shortfall Paise }

func (e *ShortfallError) Error() string {
	return fmt.Sprintf("engine: income is %d paise below fixed costs", e.Shortfall)
}

// ToPlan returns income minus monthly fixed costs: the amount a rule splits
// (FR-24). It returns *ShortfallError instead of a negative amount (FR-40).
func ToPlan(income Paise, costs []FixedCost) (Paise, error) {
	if err := checkAmount(income); err != nil {
		return 0, err
	}
	fixed, err := MonthlyFixed(costs)
	if err != nil {
		return 0, err
	}
	if income < fixed {
		return 0, &ShortfallError{Shortfall: fixed - income}
	}
	return income - fixed, nil
}

// EmergencyFundTarget is the suggested first goal: 3 × monthly fixed costs
// (FR-15).
func EmergencyFundTarget(monthlyFixed Paise) (Paise, error) {
	if err := checkAmount(monthlyFixed); err != nil {
		return 0, err
	}
	if monthlyFixed > MaxAmount/3 {
		return 0, ErrOutOfRange
	}
	return 3 * monthlyFixed, nil
}
