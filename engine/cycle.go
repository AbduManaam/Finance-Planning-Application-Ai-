package engine

import (
	"errors"
	"fmt"
	"time"
)

// EarlySalaryDays is how many days before the pay day a salary-like credit
// prompts "Start the new month?" (FR-38).
const EarlySalaryDays = 5

// PayDate returns the pay date in the given month: payDay, or the month's last
// day when the month is shorter (31 = last day of short months, FR-7).
func PayDate(year int, month time.Month, payDay int) (Date, error) {
	if payDay < 1 || payDay > 31 {
		return Date{}, fmt.Errorf("engine: pay day %d must be 1-31", payDay)
	}
	day := min(payDay, DaysInMonth(year, month))
	return NewDate(year, month, day)
}

// Cycle is one plan month: from the day the salary started it to the day
// before the next scheduled pay day (FR-36).
type Cycle struct {
	Scheduled Date `json:"scheduled"` // the pay date this cycle belongs to
	Start     Date `json:"start"`     // when salary was seen or confirmed (FR-37)
	End       Date `json:"end"`
	// PreviousEnd is the day the previous cycle must now end (the day before
	// Start). For an early salary it is earlier than that cycle's planned
	// end, so the caller closes it there and no day belongs to two cycles.
	PreviousEnd Date `json:"previousEnd"`
}

// NewCycle builds the cycle for the pay date scheduled (which must be a real
// pay date for payDay) when the salary was seen or confirmed on start. start
// may be up to EarlySalaryDays early (FR-38) or late (FR-37), but not after
// the cycle's last day.
func NewCycle(scheduled, start Date, payDay int) (Cycle, error) {
	want, err := PayDate(scheduled.Year, scheduled.Month, payDay)
	if err != nil {
		return Cycle{}, err
	}
	if want != scheduled {
		return Cycle{}, fmt.Errorf("engine: %s is not a pay date for pay day %d", scheduled, payDay)
	}
	if err := start.Validate(); err != nil {
		return Cycle{}, err
	}
	nextMonth := scheduled.YearMonth().AddMonths(1)
	next, err := PayDate(nextMonth.Year, nextMonth.Month, payDay)
	if err != nil {
		return Cycle{}, err
	}
	end := next.AddDays(-1)
	if start.Before(scheduled.AddDays(-EarlySalaryDays)) {
		return Cycle{}, fmt.Errorf("engine: salary on %s is more than %d days before pay day %s", start, EarlySalaryDays, scheduled)
	}
	if start.After(end) {
		return Cycle{}, fmt.Errorf("engine: salary on %s is after the cycle ends on %s", start, end)
	}
	return Cycle{Scheduled: scheduled, Start: start, End: end, PreviousEnd: start.AddDays(-1)}, nil
}

// Days returns the number of days in the cycle.
func (c Cycle) Days() int { return DaysInclusive(c.Start, c.End) }

// ErrOutsideCycle is returned when a date is not inside the cycle.
var ErrOutsideCycle = errors.New("engine: date is outside the cycle")

// DaysLeft returns the days left in the cycle, counting today (ADR-0003 §2).
func (c Cycle) DaysLeft(today Date) (int, error) {
	if today.Before(c.Start) || today.After(c.End) {
		return 0, ErrOutsideCycle
	}
	return DaysInclusive(today, c.End), nil
}

// CreditTiming classifies a salary-like credit against the expected pay date.
type CreditTiming string

// Credit timings.
const (
	CreditTooEarly CreditTiming = "too_early" // treat as an ordinary credit
	CreditEarly    CreditTiming = "early"     // ask "Start the new month?" (FR-38)
	CreditDue      CreditTiming = "due"       // on or after the pay date
)

// ClassifySalaryCredit says how a credit on date relates to the scheduled pay
// date.
func ClassifySalaryCredit(scheduled, date Date) CreditTiming {
	switch {
	case !date.Before(scheduled):
		return CreditDue
	case date.Before(scheduled.AddDays(-EarlySalaryDays)):
		return CreditTooEarly
	default:
		return CreditEarly
	}
}
