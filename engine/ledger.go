package engine

import (
	"errors"
	"sort"
)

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

// FirstCycleBudget is the share of a month's amount for a first cycle the
// user joined part-way through: amount × daysLeft ÷ daysInCycle, floored to
// the rupee, so the daily amount matches a full month (founder decision
// 2026-12-10, M5). daysLeft equal to daysInCycle gives the full amount.
func FirstCycleBudget(amount Paise, daysLeft, daysInCycle int) (Paise, error) {
	if err := checkAmount(amount); err != nil {
		return 0, err
	}
	if daysInCycle < 1 || daysLeft < 1 || daysLeft > daysInCycle || daysInCycle > 31 {
		return 0, ErrNoDaysLeft
	}
	return FloorRupee(amount * Paise(daysLeft) / Paise(daysInCycle)), nil
}

// Sum adds amounts for the app, which never adds money itself (CLAUDE.md):
// for example this month's goal money after a change now (FR-47). Signed
// amounts are allowed; the result must stay within ±MaxAmount.
func Sum(amounts []Paise) (Paise, error) {
	if len(amounts) > MaxSpends {
		return 0, ErrTooManySpends
	}
	var total Paise
	for _, a := range amounts {
		if !InRange(a) {
			return 0, ErrOutOfRange
		}
		total += a
	}
	if !InRange(total) {
		return 0, ErrOutOfRange
	}
	return total, nil
}

// Tagged is an amount with a label, such as a spend's category.
type Tagged struct {
	Key    string `json:"key"`
	Amount Paise  `json:"amount"`
}

// CategoryTotal is what was spent under one label in a month (FR-51).
type CategoryTotal struct {
	Key   string `json:"key"`
	Total Paise  `json:"total"`
}

// ByCategory adds up spends per label for the month-end review (FR-51):
// biggest first, ties in label order, so the output never depends on map
// order. Each amount must be more than zero.
func ByCategory(items []Tagged) ([]CategoryTotal, error) {
	if len(items) > MaxSpends {
		return nil, ErrTooManySpends
	}
	index := make(map[string]int, len(items))
	out := []CategoryTotal{}
	for _, it := range items {
		if err := checkAmount(it.Amount); err != nil {
			return nil, err
		}
		if it.Amount == 0 {
			return nil, ErrZeroSpend
		}
		i, ok := index[it.Key]
		if !ok {
			i = len(out)
			index[it.Key] = i
			out = append(out, CategoryTotal{Key: it.Key})
		}
		out[i].Total += it.Amount
	}
	sort.SliceStable(out, func(a, b int) bool {
		if out[a].Total != out[b].Total {
			return out[a].Total > out[b].Total
		}
		return out[a].Key < out[b].Key
	})
	return out, nil
}

// PercentOf is part as a whole percent of whole, rounded down: the share
// card shows percentages only, never rupees (FR-53). A whole of zero or
// less gives 0.
func PercentOf(part, whole Paise) (int, error) {
	if !InRange(part) || !InRange(whole) {
		return 0, ErrOutOfRange
	}
	if whole <= 0 {
		return 0, nil
	}
	p := part * 100 / whole
	if part < 0 && (part*100)%whole != 0 {
		p--
	}
	return int(p), nil
}
