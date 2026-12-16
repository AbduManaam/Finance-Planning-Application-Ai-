package engine

import (
	"errors"
	"testing"
	"time"
)

func TestSimulateGoalsBreakdownAcceptance(t *testing.T) {
	dec26 := YearMonth{2026, time.December}
	jan27 := YearMonth{2027, time.January}
	goals := []Goal{
		{ID: 101, Name: "Emergency", Target: Rupees(7_500), Saved: 0},
		{ID: 102, Name: "Trip", Target: Rupees(5_000), Saved: 0},
	}

	sim, err := SimulateGoalsBreakdown(GoalSimulationInput{
		Start:    dec26,
		Schedule: []Segment{{From: dec26, Amount: Rupees(9_500)}},
		Goals:    goals,
	})
	must(t, err)

	if sim.Version != GoalBreakdownVersion || sim.HorizonReached {
		t.Fatalf("unexpected simulation metadata: %+v", sim)
	}
	// Actual saved balances remain untouched.
	if goals[0].Saved != 0 || goals[1].Saved != 0 {
		t.Fatalf("input goals mutated: %+v", goals)
	}
	if len(sim.Months) != 2 {
		t.Fatalf("months = %d, want 2: %+v", len(sim.Months), sim.Months)
	}

	m0 := sim.Months[0]
	if m0.Month != dec26 || m0.Allocated != Rupees(9_500) || m0.UnallocatedPool != 0 {
		t.Fatalf("month 0 = %+v", m0)
	}
	if m0.Allocations[0].GoalID != 101 || m0.Allocations[0].PlannedContribution != Rupees(7_500) || m0.Allocations[0].ProjectedClosing != Rupees(7_500) || m0.Allocations[0].Remaining != 0 {
		t.Fatalf("dec emergency = %+v", m0.Allocations[0])
	}
	if m0.Allocations[1].GoalID != 102 || m0.Allocations[1].PlannedContribution != Rupees(2_000) || m0.Allocations[1].ProjectedClosing != Rupees(2_000) || m0.Allocations[1].Remaining != Rupees(3_000) {
		t.Fatalf("dec trip = %+v", m0.Allocations[1])
	}

	m1 := sim.Months[1]
	if m1.Month != jan27 || m1.Allocated != Rupees(3_000) || m1.UnallocatedPool != Rupees(6_500) {
		t.Fatalf("month 1 = %+v", m1)
	}
	if m1.Allocations[0].PlannedContribution != 0 || m1.Allocations[0].OpeningSaved != Rupees(7_500) || m1.Allocations[0].ProjectedClosing != Rupees(7_500) {
		t.Fatalf("jan emergency = %+v", m1.Allocations[0])
	}
	if m1.Allocations[1].OpeningSaved != Rupees(2_000) || m1.Allocations[1].PlannedContribution != Rupees(3_000) || m1.Allocations[1].ProjectedClosing != Rupees(5_000) || m1.Allocations[1].Remaining != 0 {
		t.Fatalf("jan trip = %+v", m1.Allocations[1])
	}

	dates, err := SimulateGoals(dec26, []Segment{{From: dec26, Amount: Rupees(9_500)}}, goals)
	must(t, err)
	if dates[0] != sim.Goals[0] || dates[1] != sim.Goals[1] {
		t.Fatalf("dates mismatch: SimulateGoals=%+v breakdown=%+v", dates, sim.Goals)
	}
	assertAllocationConservation(t, sim)
}

func TestSimulateGoalsBreakdownDuplicateNamesAndIDs(t *testing.T) {
	dec26 := YearMonth{2026, time.December}
	dupGoals := []Goal{
		{Name: "Trip", Target: Rupees(4_000), Saved: Rupees(1_000)},
		{Name: "Trip", Target: Rupees(6_000), Saved: 0},
	}
	sim, err := SimulateGoalsBreakdown(GoalSimulationInput{
		Start:    dec26,
		Schedule: []Segment{{From: dec26, Amount: Rupees(5_000)}},
		Goals:    dupGoals,
	})
	must(t, err)
	if len(sim.Months) != 2 {
		t.Fatalf("months = %d, want 2", len(sim.Months))
	}
	if sim.Months[0].Allocations[0].GoalIndex != 0 || sim.Months[0].Allocations[0].PlannedContribution != Rupees(3_000) {
		t.Fatalf("first duplicate alloc = %+v", sim.Months[0].Allocations[0])
	}
	if sim.Months[0].Allocations[1].GoalIndex != 1 || sim.Months[0].Allocations[1].PlannedContribution != Rupees(2_000) {
		t.Fatalf("second duplicate alloc = %+v", sim.Months[0].Allocations[1])
	}
	assertAllocationConservation(t, sim)

	for name, bad := range map[string][]Goal{
		"negative id": {{ID: -1, Name: "A", Target: Rupees(100)}},
		"partial ids": {{ID: 1, Name: "A", Target: Rupees(100)}, {Name: "B", Target: Rupees(100)}},
		"dup ids":     {{ID: 1, Name: "A", Target: Rupees(100)}, {ID: 1, Name: "B", Target: Rupees(100)}},
	} {
		if _, err := SimulateGoalsBreakdown(GoalSimulationInput{
			Start:    dec26,
			Schedule: []Segment{{From: dec26, Amount: Rupees(100)}},
			Goals:    bad,
		}); err == nil {
			t.Errorf("%s accepted unexpectedly", name)
		}
	}
}

func TestSimulateGoalsBreakdownEdgeCases(t *testing.T) {
	dec26 := YearMonth{2026, time.December}
	jan27 := YearMonth{2027, time.January}

	// Priority reorder reverses December/January allocation.
	reordered, err := SimulateGoalsBreakdown(GoalSimulationInput{
		Start:    dec26,
		Schedule: []Segment{{From: dec26, Amount: Rupees(9_500)}},
		Goals: []Goal{
			{Name: "Trip", Target: Rupees(5_000)},
			{Name: "Emergency", Target: Rupees(7_500)},
		},
	})
	must(t, err)
	if reordered.Months[0].Allocations[0].PlannedContribution != Rupees(5_000) ||
		reordered.Months[0].Allocations[1].PlannedContribution != Rupees(4_500) ||
		reordered.Months[1].Allocations[1].PlannedContribution != Rupees(3_000) {
		t.Fatalf("reordered months = %+v", reordered.Months)
	}
	assertAllocationConservation(t, reordered)

	// Completed goals: all reached emits no open months; mixed routes pool past completed.
	doneAll, err := SimulateGoalsBreakdown(GoalSimulationInput{
		Start:    dec26,
		Schedule: []Segment{{From: dec26, Amount: Rupees(5_000)}},
		Goals:    []Goal{{Name: "Done", Target: Rupees(1_000), Saved: Rupees(1_500)}},
	})
	must(t, err)
	if !doneAll.Goals[0].AlreadyReached || len(doneAll.Months) != 0 || doneAll.HorizonReached {
		t.Fatalf("doneAll = %+v", doneAll)
	}

	mixedDone, err := SimulateGoalsBreakdown(GoalSimulationInput{
		Start:    dec26,
		Schedule: []Segment{{From: dec26, Amount: Rupees(5_000)}},
		Goals: []Goal{
			{Name: "Done", Target: Rupees(1_000), Saved: Rupees(1_500)},
			{Name: "Next", Target: Rupees(4_000), Saved: 0},
		},
	})
	must(t, err)
	if len(mixedDone.Months) != 1 || mixedDone.Months[0].Allocations[0].OpeningSaved != Rupees(1_500) || mixedDone.Months[0].Allocations[0].PlannedContribution != 0 || mixedDone.Months[0].Allocations[1].PlannedContribution != Rupees(4_000) || mixedDone.Months[0].UnallocatedPool != Rupees(1_000) {
		t.Fatalf("mixedDone = %+v", mixedDone.Months)
	}
	assertAllocationConservation(t, mixedDone)

	// No savings + horizon limit.
	zeroSim, err := SimulateGoalsBreakdown(GoalSimulationInput{
		Start:         dec26,
		Schedule:      []Segment{{From: dec26, Amount: 0}},
		Goals:         []Goal{{Name: "Goal", Target: Rupees(10_000)}},
		HorizonMonths: 6,
	})
	must(t, err)
	if !zeroSim.HorizonReached || zeroSim.Goals[0].Reachable || len(zeroSim.Months) != 6 || zeroSim.Months[5].Allocations[0].Remaining != Rupees(10_000) {
		t.Fatalf("zeroSim = %+v", zeroSim)
	}
	assertAllocationConservation(t, zeroSim)

	// Schedule changes across months.
	schedSim, err := SimulateGoalsBreakdown(GoalSimulationInput{
		Start: dec26,
		Schedule: []Segment{
			{From: dec26, Amount: Rupees(2_000)},
			{From: jan27, Amount: Rupees(6_000)},
		},
		Goals: []Goal{{Name: "Trip", Target: Rupees(10_000)}},
	})
	must(t, err)
	if len(schedSim.Months) != 3 || schedSim.Months[0].Planned() != Rupees(2_000) || schedSim.Months[1].Planned() != Rupees(6_000) || schedSim.Months[2].Planned() != Rupees(2_000) || schedSim.Months[2].UnallocatedPool != Rupees(4_000) {
		t.Fatalf("schedSim = %+v", schedSim.Months)
	}
	assertAllocationConservation(t, schedSim)

	// Target month boundary (Q-E) + D-3 Invest counting with Arjun's 13,430/month for Jun 2027.
	sumOut, err := SummarizeRule(RuleSummaryInput{
		ToPlan:       Rupees(27_000),
		Rule:         CustomAmounts(Rupees(4_050), Rupees(7_380)), // Invest 4,050 + Save 7,380 + 2,000 freelance? Here verify D-3: 4,050+7,380 = 11,430 vs 13,430 schedule
		DaysInCycle:  30,
		InvestCounts: true,
		Start:        nov26,
		Goals:        arjunGoals(),
	})
	must(t, err)
	if sumOut.GoalsPerMonth != Rupees(11_430) {
		t.Fatalf("D-3 GoalsPerMonth = %d, want %d", sumOut.GoalsPerMonth, Rupees(11_430))
	}
	qeSim, err := SimulateGoalsBreakdown(GoalSimulationInput{
		Start:    nov26,
		Schedule: []Segment{{From: nov26, Amount: Rupees(13_430)}},
		Goals:    arjunGoals(),
	})
	must(t, err)
	may27 := YearMonth{2027, time.May}
	if qeSim.Goals[1].ReadyBy != may27 || !may27.Before(YearMonth{2027, time.June}) {
		t.Fatalf("Q-E Manali ReadyBy = %s, want May 2027", qeSim.Goals[1].ReadyBy)
	}
	lastMonth := qeSim.Months[len(qeSim.Months)-1]
	if lastMonth.Month != may27 || lastMonth.UnallocatedPool != Rupees(10) {
		t.Fatalf("Q-E final month = %+v", lastMonth)
	}

	// Overflow / range / horizon validation.
	for name, in := range map[string]GoalSimulationInput{
		"zero start":       {Schedule: []Segment{{From: dec26, Amount: 1}}, Goals: []Goal{{Name: "G", Target: 1}}},
		"negative horizon": {Start: dec26, Schedule: []Segment{{From: dec26, Amount: 1}}, Goals: []Goal{{Name: "G", Target: 1}}, HorizonMonths: -1},
		"huge horizon":     {Start: dec26, Schedule: []Segment{{From: dec26, Amount: 1}}, Goals: []Goal{{Name: "G", Target: 1}}, HorizonMonths: MaxSimMonths + 1},
		"target overflow":  {Start: dec26, Schedule: []Segment{{From: dec26, Amount: 1}}, Goals: []Goal{{Name: "G", Target: MaxAmount + 1}}},
		"saved overflow":   {Start: dec26, Schedule: []Segment{{From: dec26, Amount: 1}}, Goals: []Goal{{Name: "G", Target: 100, Saved: MaxAmount + 1}}},
	} {
		if _, err := SimulateGoalsBreakdown(in); !errors.Is(err, ErrOutOfRange) {
			t.Errorf("%s error = %v, want ErrOutOfRange", name, err)
		}
	}
}

func (m GoalSimMonth) Planned() Paise { return m.Allocated }

func assertAllocationConservation(t *testing.T, sim GoalSimulation) {
	t.Helper()
	var prev []Paise
	for _, m := range sim.Months {
		if m.Allocated+m.UnallocatedPool != m.Pool {
			t.Fatalf("%s: allocated (%d) + unallocated (%d) != pool (%d)", m.Month, m.Allocated, m.UnallocatedPool, m.Pool)
		}
		var sumContrib Paise
		cur := make([]Paise, len(m.Allocations))
		for i, a := range m.Allocations {
			if a.GoalIndex != i {
				t.Fatalf("%s: goal index %d out of order at %d", m.Month, a.GoalIndex, i)
			}
			if a.OpeningSaved+a.PlannedContribution != a.ProjectedClosing {
				t.Fatalf("%s goal %d: %d + %d != %d", m.Month, i, a.OpeningSaved, a.PlannedContribution, a.ProjectedClosing)
			}
			if prev != nil && a.OpeningSaved != prev[i] {
				t.Fatalf("%s goal %d: opening %d != prev closing %d", m.Month, i, a.OpeningSaved, prev[i])
			}
			cur[i] = a.ProjectedClosing
			sumContrib += a.PlannedContribution
		}
		if sumContrib != m.Allocated {
			t.Fatalf("%s: sum contributions %d != allocated %d", m.Month, sumContrib, m.Allocated)
		}
		prev = cur
	}
}
