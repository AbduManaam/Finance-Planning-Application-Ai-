package engine

import (
	"errors"
	"fmt"
	"time"
)

// MaxSimMonths bounds the goal simulation (50 years).
const MaxSimMonths = 600

// GoalBreakdownVersion versions the additive SimulateGoalsBreakdown response.
const GoalBreakdownVersion = 1

// Goal is a target amount; slice order is priority order (FR-14).
type Goal struct {
	ID     int64  `json:"id,omitempty"`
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

// GoalMonthAllocation describes one goal's projected allocation in a single month.
type GoalMonthAllocation struct {
	GoalIndex           int    `json:"goalIndex"`
	GoalID              int64  `json:"goalId,omitempty"`
	GoalName            string `json:"goalName"`
	OpeningSaved        Paise  `json:"openingSaved"`
	PlannedContribution Paise  `json:"plannedContribution"`
	ProjectedClosing    Paise  `json:"projectedClosing"`
	Remaining           Paise  `json:"remaining"`
	Completed           bool   `json:"completed"`
}

// GoalSimMonth records one month of priority-ordered goal contributions.
type GoalSimMonth struct {
	Month           YearMonth             `json:"month"`
	Pool            Paise                 `json:"pool"`
	Allocated       Paise                 `json:"allocated"`
	UnallocatedPool Paise                 `json:"unallocatedPool"`
	Allocations     []GoalMonthAllocation `json:"allocations"`
}

// GoalSimulationInput configures a deterministic goal allocation simulation.
type GoalSimulationInput struct {
	Start         YearMonth `json:"start"`
	Schedule      []Segment `json:"schedule"`
	Goals         []Goal    `json:"goals"`
	HorizonMonths int       `json:"horizonMonths,omitempty"`
}

// GoalSimulation returns ready dates and per-month allocations without mutating inputs.
type GoalSimulation struct {
	Version        int            `json:"version"`
	Start          YearMonth      `json:"start"`
	HorizonMonths  int            `json:"horizonMonths"`
	HorizonReached bool           `json:"horizonReached"`
	Goals          []GoalDate     `json:"goals"`
	Months         []GoalSimMonth `json:"months"`
}

// SimulateGoals runs the plan month by month from start and fills goals in
// priority order (FR-16). schedule must be sorted by From, with its first
// segment starting on or before start.
func SimulateGoals(start YearMonth, schedule []Segment, goals []Goal) ([]GoalDate, error) {
	sim, err := SimulateGoalsBreakdown(GoalSimulationInput{
		Start:    start,
		Schedule: schedule,
		Goals:    goals,
	})
	if err != nil {
		return nil, err
	}
	return sim.Goals, nil
}

// SimulateGoalsBreakdown runs the shared deterministic priority-ordered simulation
// and returns both goal completion dates and monthly per-goal allocations.
func SimulateGoalsBreakdown(in GoalSimulationInput) (GoalSimulation, error) {
	horizon := in.HorizonMonths
	if horizon == 0 {
		horizon = MaxSimMonths
	}
	if horizon < 0 || horizon > MaxSimMonths {
		return GoalSimulation{}, fmt.Errorf("%w: horizonMonths %d", ErrOutOfRange, in.HorizonMonths)
	}
	if err := validateSchedule(in.Start, in.Schedule); err != nil {
		return GoalSimulation{}, err
	}
	need, opening, outGoals, open, err := prepareGoals(in.Goals)
	if err != nil {
		return GoalSimulation{}, err
	}

	months := []GoalSimMonth{}
	seg := 0
	for m := 0; m < horizon && open > 0; m++ {
		month := in.Start.AddMonths(m)
		if err := validateYearMonth(month); err != nil {
			return GoalSimulation{}, err
		}
		for seg+1 < len(in.Schedule) && !month.Before(in.Schedule[seg+1].From) {
			seg++
		}
		poolStart := in.Schedule[seg].Amount
		pool := poolStart
		var allocated Paise
		allocs := make([]GoalMonthAllocation, len(in.Goals))
		for i, g := range in.Goals {
			openSaved := opening[i]
			var put Paise
			if pool > 0 && need[i] > 0 {
				put = min(pool, need[i])
				closing := openSaved + put
				if closing < openSaved || !InRange(closing) {
					return GoalSimulation{}, ErrOutOfRange
				}
				need[i] -= put
				pool -= put
				allocated += put
				if !InRange(allocated) {
					return GoalSimulation{}, ErrOutOfRange
				}
				if need[i] == 0 {
					outGoals[i].ReadyBy, outGoals[i].Reachable = month, true
					open--
				}
			}
			closing := openSaved + put
			opening[i] = closing
			allocs[i] = GoalMonthAllocation{
				GoalIndex:           i,
				GoalID:              g.ID,
				GoalName:            g.Name,
				OpeningSaved:        openSaved,
				PlannedContribution: put,
				ProjectedClosing:    closing,
				Remaining:           need[i],
				Completed:           need[i] == 0,
			}
		}
		months = append(months, GoalSimMonth{
			Month:           month,
			Pool:            poolStart,
			Allocated:       allocated,
			UnallocatedPool: poolStart - allocated,
			Allocations:     allocs,
		})
	}

	return GoalSimulation{
		Version:        GoalBreakdownVersion,
		Start:          in.Start,
		HorizonMonths:  horizon,
		HorizonReached: open > 0,
		Goals:          outGoals,
		Months:         months,
	}, nil
}

func prepareGoals(goals []Goal) (need []Paise, opening []Paise, out []GoalDate, open int, err error) {
	need = make([]Paise, len(goals))
	opening = make([]Paise, len(goals))
	out = make([]GoalDate, len(goals))

	hasIDs := false
	for _, g := range goals {
		if g.ID != 0 {
			hasIDs = true
			break
		}
	}
	seenIDs := make(map[int64]struct{}, len(goals))

	for i, g := range goals {
		if g.ID < 0 {
			return nil, nil, nil, 0, fmt.Errorf("goal %d id: %w", i, ErrNegativeAmount)
		}
		if hasIDs {
			if g.ID <= 0 {
				return nil, nil, nil, 0, fmt.Errorf("engine: goal %d requires positive id when ids are set", i)
			}
			if _, dup := seenIDs[g.ID]; dup {
				return nil, nil, nil, 0, fmt.Errorf("engine: duplicate goal id %d", g.ID)
			}
			seenIDs[g.ID] = struct{}{}
		}
		if g.Name == "" {
			return nil, nil, nil, 0, errors.New("engine: goal needs a name")
		}
		if err := checkAmount(g.Target); err != nil {
			return nil, nil, nil, 0, fmt.Errorf("goal %q target: %w", g.Name, err)
		}
		if err := checkAmount(g.Saved); err != nil {
			return nil, nil, nil, 0, fmt.Errorf("goal %q saved: %w", g.Name, err)
		}
		out[i].Name = g.Name
		opening[i] = g.Saved
		need[i] = g.remaining()
		if need[i] == 0 {
			out[i].AlreadyReached, out[i].Reachable = true, true
		} else {
			open++
		}
	}
	return need, opening, out, open, nil
}

func validateYearMonth(ym YearMonth) error {
	if ym.Year < 1900 || ym.Year > 9999 || ym.Month < time.January || ym.Month > time.December {
		return fmt.Errorf("%w: invalid year-month %04d-%02d", ErrOutOfRange, ym.Year, int(ym.Month))
	}
	return nil
}

func validateSchedule(start YearMonth, schedule []Segment) error {
	if err := validateYearMonth(start); err != nil {
		return err
	}
	if len(schedule) == 0 {
		return errors.New("engine: savings schedule is empty")
	}
	if err := validateYearMonth(schedule[0].From); err != nil {
		return err
	}
	if start.Before(schedule[0].From) {
		return errors.New("engine: savings schedule must start on or before the simulation start")
	}
	for i, s := range schedule {
		if err := validateYearMonth(s.From); err != nil {
			return err
		}
		if err := checkAmount(s.Amount); err != nil {
			return fmt.Errorf("schedule segment %d: %w", i, err)
		}
		if i > 0 && !schedule[i-1].From.Before(s.From) {
			return errors.New("engine: savings schedule must be sorted by month with no repeats")
		}
	}
	return nil
}
