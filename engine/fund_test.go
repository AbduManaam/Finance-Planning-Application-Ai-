package engine

import (
	"errors"
	"testing"
	"time"
)

func TestFundPurchaseRoundsUpToTenRupees(t *testing.T) {
	start := YearMonth{2026, time.December}
	f, err := FundPurchase(Rupees(10_000), 3, Rupees(8_750), start)
	must(t, err)
	// ₹3,333.34 a month rounds up to ₹3,340, so three months cover the price.
	eq(t, "per month", f.PerMonth, Rupees(3_340))
	eq(t, "goals while saving", f.Schedule[0].Amount, Rupees(5_410))
	eq(t, "goals after", f.Schedule[1].Amount, Rupees(8_750))
	if f.Schedule[1].From != (YearMonth{2027, time.March}) {
		t.Fatalf("fund ends %v, want Mar 2027", f.Schedule[1].From)
	}
}

func TestFundPurchaseRefusesWhatGoalsCannotCover(t *testing.T) {
	start := YearMonth{2026, time.December}
	if _, err := FundPurchase(Rupees(30_000), 3, Rupees(8_750), start); !errors.Is(err, ErrFundTooBig) {
		t.Fatalf("err = %v, want ErrFundTooBig", err)
	}
	for _, months := range []int{0, MaxFundMonths + 1} {
		if _, err := FundPurchase(Rupees(6_000), months, Rupees(8_750), start); !errors.Is(err, ErrOutOfRange) {
			t.Fatalf("months %d: err = %v, want ErrOutOfRange", months, err)
		}
	}
	if _, err := FundPurchase(0, 3, Rupees(8_750), start); !errors.Is(err, ErrOutOfRange) {
		t.Fatalf("zero price: err = %v, want ErrOutOfRange", err)
	}
	if _, err := FundPurchase(Rupees(6_000), 3, Rupees(8_750), YearMonth{}); !errors.Is(err, ErrOutOfRange) {
		t.Fatalf("no start: err = %v, want ErrOutOfRange", err)
	}
}
