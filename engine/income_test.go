package engine

import (
	"errors"
	"testing"
)

func TestPlannableIncome(t *testing.T) {
	five := Rupees(5_000)
	got, err := PlannableIncome([]Income{
		{Frequency: Monthly, Amount: Rupees(45_000)},
		{Frequency: Irregular, Amount: Rupees(8_000), Minimum: &five},
	})
	if err != nil || got != Rupees(50_000) {
		t.Fatalf("salary + freelance minimum = %d, %v; want ₹50,000", got, err)
	}

	got, err = PlannableIncome([]Income{{Frequency: Irregular, Amount: Rupees(8_000)}})
	if err != nil || got != 0 {
		t.Fatalf("irregular without a minimum = %d, %v; want 0", got, err)
	}

	got, err = PlannableIncome(nil)
	if err != nil || got != 0 {
		t.Fatalf("no income = %d, %v; want 0", got, err)
	}
}

func TestPlannableIncomeRejectsBadInput(t *testing.T) {
	if _, err := PlannableIncome([]Income{{Frequency: Monthly, Amount: -1}}); !errors.Is(err, ErrNegativeAmount) {
		t.Fatalf("negative amount: %v", err)
	}
	if _, err := PlannableIncome([]Income{{Frequency: "weekly", Amount: 1}}); err == nil {
		t.Fatal("unknown frequency accepted")
	}
	many := make([]Income, maxIncomes+1)
	for i := range many {
		many[i] = Income{Frequency: Monthly, Amount: 1}
	}
	if _, err := PlannableIncome(many); !errors.Is(err, ErrTooManyIncomes) {
		t.Fatalf("too many incomes: %v", err)
	}
}
