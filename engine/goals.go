package engine

import (
	"errors"
	"fmt"
)

// MaxSimMonths bounds the goal simulation (50 years).
const MaxSimMonths = 600

// Goal is a target amount; slice order is priority order (FR-14).
type Goal struct {
	Name   string `json:"name"`
	Target Paise  `json:"target"`
	Saved  Paise  `json:"saved"`
}

func (g Goal) remaining() Paise { return max(g.Target-g.Saved, 0) }

// Segment says that from month From onward, Amount goes to goals each month,
// until the next segment starts.
type Segment struct {
	From   YearMonth `json:"from"`
	Amount Paise     `json:"amount"`
}

// GoalDate is when a goal becomes ready.
type GoalDate struct {
	Name           string    `json:"name"`
	ReadyBy        YearMonth `json:"readyBy"`        // month whose contribution completes it
	AlreadyReached bool      `json:"alreadyReached"` // saved ≥ target at the start
	Reachable      bool      `json:"reachable"`      // false if not ready within MaxSimMonths
}

// SimulateGoals runs the plan month by month from start and fills goals in
// priority order (FR-16). schedule must be sorted by From, with its first
// segment starting on or before start.
func SimulateGoals(start YearMonth, schedule []Segment, goals []Goal) ([]GoalDate, error) {
	if err := validateSchedule(start, schedule); err != nil {
		return nil, err
	}
	need := make([]Paise, len(goals))
	out := make([]GoalDate, len(goals))
	open := 0
	for i, g := range goals {
		if g.Name == "" {
			return nil, errors.New("engine: goal needs a name")
		}
		if err := checkAmount(g.Target); err != nil {
			return nil, fmt.Errorf("goal %q target: %w", g.Name, err)
		}
		if err := checkAmount(g.Saved); err != nil {
			return nil, fmt.Errorf("goal %q saved: %w", g.Name, err)
		}
		out[i].Name = g.Name
		need[i] = g.remaining()
		if need[i] == 0 {
			out[i].AlreadyReached, out[i].Reachable = true, true
		} else {
			open++
		}
	}

	seg, goal := 0, 0
	for m := 0; m < MaxSimMonths && open > 0; m++ {
		month := start.AddMonths(m)
		for seg+1 < len(schedule) && !month.Before(schedule[seg+1].From) {
			seg++
		}
		pool := schedule[seg].Amount
		for pool > 0 && goal < len(goals) {
			if need[goal] == 0 {
				goal++
				continue
			}
			put := min(pool, need[goal])
			need[goal] -= put
			pool -= put
			if need[goal] == 0 {
				out[goal].ReadyBy, out[goal].Reachable = month, true
				open--
				goal++
			}
		}
	}
	return out, nil
}

func validateSchedule(start YearMonth, schedule []Segment) error {
	if len(schedule) == 0 {
		return errors.New("engine: savings schedule is empty")
	}
	if start.Before(schedule[0].From) {
		return errors.New("engine: savings schedule must start on or before the simulation start")
	}
	for i, s := range schedule {
		if err := checkAmount(s.Amount); err != nil {
			return fmt.Errorf("schedule segment %d: %w", i, err)
		}
		if i > 0 && !schedule[i-1].From.Before(s.From) {
			return errors.New("engine: savings schedule must be sorted by month with no repeats")
		}
	}
	return nil
}
