package engine

import (
	"errors"
	"testing"
)

// Arjun on 10 December: Spend ₹20,250, ₹6,550 spent, 22 days left → ₹13,700
// left, ₹622 a day (CLAUDE.md fixtures).
func TestStatusArjunTenthDecember(t *testing.T) {
	got, err := Status(Rupees(20250), []Paise{Rupees(4000), Rupees(2000), Rupees(550)}, 22)
	if err != nil {
		t.Fatal(err)
	}
	want := SpendStatus{Spent: Rupees(6550), SpendLeft: Rupees(13700), Daily: Rupees(622)}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestStatusNoSpends(t *testing.T) {
	got, err := Status(Rupees(20250), nil, 30)
	if err != nil {
		t.Fatal(err)
	}
	if got != (SpendStatus{Spent: 0, SpendLeft: Rupees(20250), Daily: Rupees(675)}) {
		t.Fatalf("got %+v", got)
	}
}

func TestStatusOverspentIsZeroADay(t *testing.T) {
	got, err := Status(Rupees(1000), []Paise{Rupees(1200)}, 5)
	if err != nil {
		t.Fatal(err)
	}
	if got.SpendLeft != Rupees(-200) || got.Daily != 0 {
		t.Fatalf("got %+v", got)
	}
}

func TestStatusRejectsBadInput(t *testing.T) {
	cases := []struct {
		name   string
		budget Paise
		spends []Paise
		days   int
		want   error
	}{
		{"negative budget", -1, nil, 1, ErrNegativeAmount},
		{"negative spend", 100, []Paise{-5}, 1, ErrNegativeAmount},
		{"zero spend", 100, []Paise{0}, 1, ErrZeroSpend},
		{"huge spend", 100, []Paise{MaxAmount + 1}, 1, ErrOutOfRange},
		{"too many", 100, make([]Paise, MaxSpends+1), 1, ErrTooManySpends},
		{"no days", 100, nil, 0, ErrNoDaysLeft},
	}
	for _, c := range cases {
		if _, err := Status(c.budget, c.spends, c.days); !errors.Is(err, c.want) {
			t.Errorf("%s: got %v, want %v", c.name, err, c.want)
		}
	}
}

func TestStatusSumOfMaxSpendsDoesNotOverflow(t *testing.T) {
	spends := make([]Paise, MaxSpends)
	for i := range spends {
		spends[i] = MaxAmount
	}
	if _, err := Status(0, spends, 1); !errors.Is(err, ErrOutOfRange) {
		t.Fatalf("got %v, want ErrOutOfRange", err)
	}
}

// Arjun chooses 75·15·10 on 15 November with pay day 1: 16 of 30 days left.
func TestFirstCycleBudgetKeepsTheDailyAmount(t *testing.T) {
	got, err := FirstCycleBudget(Rupees(20250), 16, 30)
	if err != nil {
		t.Fatal(err)
	}
	if got != Rupees(10800) {
		t.Fatalf("got %d, want ₹10,800", got)
	}
	daily, _ := DailySafe(got, 16)
	if daily != Rupees(675) {
		t.Fatalf("daily %d, want ₹675", daily)
	}
	full, _ := FirstCycleBudget(Rupees(20250), 30, 30)
	if full != Rupees(20250) {
		t.Fatalf("full month %d", full)
	}
	odd, _ := FirstCycleBudget(Rupees(20250)+33, 7, 31) // ₹4,572.65… → ₹4,572
	if odd != Rupees(4572) {
		t.Fatalf("odd %d", odd)
	}
}

func TestFirstCycleBudgetRejectsBadDays(t *testing.T) {
	for _, c := range [][2]int{{0, 30}, {31, 30}, {1, 0}, {1, 32}} {
		if _, err := FirstCycleBudget(100, c[0], c[1]); !errors.Is(err, ErrNoDaysLeft) {
			t.Errorf("%v: got %v", c, err)
		}
	}
	if _, err := FirstCycleBudget(-1, 1, 30); !errors.Is(err, ErrNegativeAmount) {
		t.Errorf("negative: got %v", err)
	}
}

// 10 December change to 70·15·15: ₹6,750 a month to goals plus the ₹958 moved to Save.
func TestSumAddsSignedAmounts(t *testing.T) {
	got, err := Sum([]Paise{Rupees(4050), Rupees(2700), Rupees(958)})
	if err != nil || got != Rupees(7708) {
		t.Fatalf("got %d, %v", got, err)
	}
	if got, _ := Sum([]Paise{Rupees(100), -Rupees(958)}); got != -Rupees(858) {
		t.Fatalf("signed: %d", got)
	}
	if _, err := Sum([]Paise{MaxAmount, MaxAmount}); !errors.Is(err, ErrOutOfRange) {
		t.Fatalf("overflow: %v", err)
	}
	if _, err := Sum(make([]Paise, MaxSpends+1)); !errors.Is(err, ErrTooManySpends) {
		t.Fatalf("too many: %v", err)
	}
}

func TestByCategoryBiggestFirstThenByName(t *testing.T) {
	got, err := ByCategory([]Tagged{
		{Key: "food", Amount: Rupees(1_200)},
		{Key: "travel", Amount: Rupees(800)},
		{Key: "food", Amount: Rupees(450)},
		{Key: "bills", Amount: Rupees(800)},
	})
	must(t, err)
	want := []CategoryTotal{
		{Key: "food", Total: Rupees(1_650)},
		{Key: "bills", Total: Rupees(800)},
		{Key: "travel", Total: Rupees(800)},
	}
	if len(got) != len(want) {
		t.Fatalf("got %+v", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("row %d = %+v, want %+v", i, got[i], want[i])
		}
	}
	if _, err := ByCategory([]Tagged{{Key: "x", Amount: 0}}); !errors.Is(err, ErrZeroSpend) {
		t.Fatalf("zero spend: %v", err)
	}
	empty, err := ByCategory(nil)
	must(t, err)
	if len(empty) != 0 {
		t.Fatalf("empty = %+v", empty)
	}
}

func TestPercentOfRoundsDown(t *testing.T) {
	for _, c := range []struct {
		part, whole Paise
		want        int
	}{
		{Rupees(19_940), Rupees(20_250), 98},
		{Rupees(20_250), Rupees(20_250), 100},
		{Rupees(22_000), Rupees(20_250), 108},
		{-Rupees(50), Rupees(20_250), -1},
		{Rupees(10), 0, 0},
	} {
		got, err := PercentOf(c.part, c.whole)
		must(t, err)
		if got != c.want {
			t.Errorf("PercentOf(%d, %d) = %d, want %d", c.part, c.whole, got, c.want)
		}
	}
}
