package engine

import (
	"fmt"
	"time"
)

// Date is a civil calendar date (no time, no zone). The engine never reads the
// clock; callers pass dates in (ADR-0003 §1).
type Date struct {
	Year  int
	Month time.Month
	Day   int
}

// NewDate returns a validated Date.
func NewDate(year int, month time.Month, day int) (Date, error) {
	d := Date{Year: year, Month: month, Day: day}
	if err := d.Validate(); err != nil {
		return Date{}, err
	}
	return d, nil
}

// MustDate is NewDate for constants in tests and fixtures; it panics on an
// invalid date.
func MustDate(year int, month time.Month, day int) Date {
	d, err := NewDate(year, month, day)
	if err != nil {
		panic(err)
	}
	return d
}

// Validate reports whether d is a real calendar date in years 1900–9999.
func (d Date) Validate() error {
	if d.Year < 1900 || d.Year > 9999 || d.Month < time.January || d.Month > time.December {
		return fmt.Errorf("engine: invalid date %04d-%02d-%02d", d.Year, int(d.Month), d.Day)
	}
	if d.Day < 1 || d.Day > DaysInMonth(d.Year, d.Month) {
		return fmt.Errorf("engine: invalid date %04d-%02d-%02d", d.Year, int(d.Month), d.Day)
	}
	return nil
}

func (d Date) time() time.Time {
	return time.Date(d.Year, d.Month, d.Day, 0, 0, 0, 0, time.UTC)
}

func dateOf(t time.Time) Date {
	return Date{Year: t.Year(), Month: t.Month(), Day: t.Day()}
}

// AddDays returns d moved by n days (n may be negative).
func (d Date) AddDays(n int) Date {
	return dateOf(d.time().AddDate(0, 0, n))
}

// Before reports whether d is earlier than o.
func (d Date) Before(o Date) bool { return d.time().Before(o.time()) }

// After reports whether d is later than o.
func (d Date) After(o Date) bool { return d.time().After(o.time()) }

// YearMonth returns the month d falls in.
func (d Date) YearMonth() YearMonth { return YearMonth{Year: d.Year, Month: d.Month} }

// String formats d as YYYY-MM-DD.
func (d Date) String() string {
	return fmt.Sprintf("%04d-%02d-%02d", d.Year, int(d.Month), d.Day)
}

// MarshalText implements encoding.TextMarshaler (YYYY-MM-DD).
func (d Date) MarshalText() ([]byte, error) { return []byte(d.String()), nil }

// UnmarshalText implements encoding.TextUnmarshaler (YYYY-MM-DD).
func (d *Date) UnmarshalText(b []byte) error {
	t, err := time.Parse(time.DateOnly, string(b))
	if err != nil {
		return fmt.Errorf("engine: date %q: want YYYY-MM-DD", string(b))
	}
	parsed := dateOf(t)
	if err := parsed.Validate(); err != nil {
		return err
	}
	*d = parsed
	return nil
}

// DaysInclusive returns the number of days from a to b, counting both ends.
// It is 0 when b is before a.
func DaysInclusive(a, b Date) int {
	if b.Before(a) {
		return 0
	}
	return int(b.time().Sub(a.time())/(24*time.Hour)) + 1
}

// DaysInMonth returns the number of days in the given month.
func DaysInMonth(year int, month time.Month) int {
	return time.Date(year, month+1, 0, 0, 0, 0, 0, time.UTC).Day()
}

// YearMonth is a calendar month, used for goal "ready by" dates.
type YearMonth struct {
	Year  int
	Month time.Month
}

// AddMonths returns ym moved by n months.
func (ym YearMonth) AddMonths(n int) YearMonth {
	t := time.Date(ym.Year, ym.Month, 1, 0, 0, 0, 0, time.UTC).AddDate(0, n, 0)
	return YearMonth{Year: t.Year(), Month: t.Month()}
}

// MonthsUntil returns the number of whole months from ym to o (o − ym).
func (ym YearMonth) MonthsUntil(o YearMonth) int {
	return (o.Year-ym.Year)*12 + int(o.Month) - int(ym.Month)
}

// Before reports whether ym is earlier than o.
func (ym YearMonth) Before(o YearMonth) bool { return ym.MonthsUntil(o) > 0 }

// IsZero reports whether ym is unset.
func (ym YearMonth) IsZero() bool { return ym.Year == 0 && ym.Month == 0 }

// String formats ym as "May 2027".
func (ym YearMonth) String() string {
	if ym.IsZero() {
		return ""
	}
	return fmt.Sprintf("%s %d", ym.Month.String()[:3], ym.Year)
}

// MarshalText implements encoding.TextMarshaler (YYYY-MM; empty when unset).
func (ym YearMonth) MarshalText() ([]byte, error) {
	if ym.IsZero() {
		return []byte{}, nil
	}
	return []byte(fmt.Sprintf("%04d-%02d", ym.Year, int(ym.Month))), nil
}

// UnmarshalText implements encoding.TextUnmarshaler (YYYY-MM).
func (ym *YearMonth) UnmarshalText(b []byte) error {
	if len(b) == 0 {
		*ym = YearMonth{}
		return nil
	}
	t, err := time.Parse("2006-01", string(b))
	if err != nil {
		return fmt.Errorf("engine: month %q: want YYYY-MM", string(b))
	}
	*ym = YearMonth{Year: t.Year(), Month: t.Month()}
	return nil
}
