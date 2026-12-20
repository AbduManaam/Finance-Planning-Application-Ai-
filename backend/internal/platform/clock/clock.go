// Package clock provides an injectable source of UTC wall-clock time.
package clock

import "time"

// Clock returns the current instant in time.
type Clock interface {
	Now() time.Time
}

// System reads the host clock normalised to UTC.
type System struct{}

// Now returns the current system time in UTC.
func (System) Now() time.Time {
	return time.Now().UTC()
}
