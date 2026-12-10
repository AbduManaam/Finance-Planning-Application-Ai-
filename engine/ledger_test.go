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
