package engine

import "errors"

// ErrFundTooBig means a purchase fund needs more each month than goals get.
var ErrFundTooBig = errors.New("engine: the fund needs more than goals get each month")

// MaxFundMonths is the longest a purchase fund may run.
const MaxFundMonths = 24

// PurchaseFund is saving for one purchase over a few months, taken from what
// goals get each month (FR-54 "Not now" option: the phone fund).
type PurchaseFund struct {
	// PerMonth is the price shared by the months, rounded up to ₹10
	// (ADR-0003 §2) so the fund always reaches the price.
	PerMonth Paise `json:"perMonth"`
	// Schedule is the money per month for goals while the fund runs and
	// after it, for SimulateGoals.
	Schedule []Segment `json:"schedule"`
}

// FundPurchase saves price over months starting at start, out of goalsPerMonth.
func FundPurchase(price Paise, months int, goalsPerMonth Paise, start YearMonth) (PurchaseFund, error) {
	if err := checkAmount(goalsPerMonth); err != nil {
		return PurchaseFund{}, err
	}
	if err := checkAmount(price); err != nil {
		return PurchaseFund{}, err
	}
	if price == 0 || months < 1 || months > MaxFundMonths || start.IsZero() {
		return PurchaseFund{}, ErrOutOfRange
	}
	per := ceilToTenRupees(ceilDiv(price, int64(months)))
	if per > goalsPerMonth {
		return PurchaseFund{}, ErrFundTooBig
	}
	return PurchaseFund{
		PerMonth: per,
		Schedule: []Segment{
			{From: start, Amount: goalsPerMonth - per},
			{From: start.AddMonths(months), Amount: goalsPerMonth},
		},
	}, nil
}
