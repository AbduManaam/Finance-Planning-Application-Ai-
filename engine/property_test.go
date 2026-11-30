package engine

import (
	"math/rand/v2"
	"testing"
	"testing/quick"
)

// randomRule builds a valid Spend · Invest · Save rule from three seeds.
func randomRule(a, b uint16) Rule {
	spend := BasisPoints(a) % (FullSplit + 1)
	invest := BasisPoints(b) % (FullSplit - spend + 1)
	return Custom(spend, invest, FullSplit-spend-invest)
}

// spendLeftFor keeps Spend left realistic: between −(old Spend) and +(old
// Spend), where old Spend is the old rule's Spend share of to plan.
func spendLeftFor(toPlan Paise, old Rule, v int64) Paise {
	spendBP, _, _ := old.KindBP()
	oldSpend, err := mulDivFloor(toPlan, int64(spendBP), int64(FullSplit))
	if err != nil || oldSpend == 0 {
		return 0
	}
	return Paise(v) % (oldSpend + 1)
}

func inRange(v int64) Paise {
	p := Paise(v) % (MaxAmount + 1)
	if p < 0 {
		p = -p
	}
	return p
}

// Split: no rupee lost, nothing negative, buckets whole rupees except Save,
// and each bucket within ₹1 of its exact share (FR-24, NFR-5).
func TestPropertySplit(t *testing.T) {
	prop := func(v int64, a, b uint16) bool {
		toPlan, r := inRange(v), randomRule(a, b)
		allocs, err := Split(toPlan, r)
		if err != nil {
			return false
		}
		var sum Paise
		for i, al := range allocs {
			if al.Amount < 0 {
				return false
			}
			sum += al.Amount
			exact, err := mulDivFloor(toPlan, int64(r.Buckets[i].BP), int64(FullSplit))
			if err != nil {
				return false
			}
			if al.Kind != KindSave && (al.Amount%PaisePerRupee != 0 || exact-al.Amount >= PaisePerRupee) {
				return false
			}
		}
		return sum == toPlan
	}
	if err := quick.Check(prop, &quick.Config{MaxCount: 5000}); err != nil {
		t.Fatal(err)
	}
}

// Replan: moves always sum to zero and are whole rupees; spend left after
// equals before plus the Spend move.
func TestPropertyReplanConserves(t *testing.T) {
	prop := func(v int64, a, b, c, d uint16, left int64, days, cycle uint8) bool {
		dc := int(cycle%31) + 1
		dl := int(days)%dc + 1
		toPlan := inRange(v)
		in := ReplanInput{
			ToPlan: toPlan, Old: randomRule(a, b), New: randomRule(c, d),
			DaysLeft: dl, DaysInCycle: dc,
		}
		in.SpendLeft = spendLeftFor(toPlan, in.Old, left)
		r, err := Replan(in)
		if err != nil {
			return false
		}
		return r.Moves.Sum() == 0 && r.Moves.Spend%PaisePerRupee == 0 &&
			r.Moves.Invest%PaisePerRupee == 0 && r.SpendLeftAfter == in.SpendLeft+r.Moves.Spend
	}
	if err := quick.Check(prop, &quick.Config{MaxCount: 5000}); err != nil {
		t.Fatal(err)
	}
}

// Saving more each month never makes a goal later.
func TestPropertyMoreSavingsNeverLater(t *testing.T) {
	rng := rand.New(rand.NewPCG(1, 2)) //nolint:gosec // G404: fixed-seed test data, not security
	for range 2000 {
		goals := []Goal{
			{Name: "a", Target: Rupees(rng.Int64N(200_000))},
			{Name: "b", Target: Rupees(rng.Int64N(200_000))},
		}
		base := Rupees(rng.Int64N(20_000) + 1)
		more := base + Rupees(rng.Int64N(5_000))
		d1, err := SimulateGoals(nov26, []Segment{{From: nov26, Amount: base}}, goals)
		must(t, err)
		d2, err := SimulateGoals(nov26, []Segment{{From: nov26, Amount: more}}, goals)
		must(t, err)
		for i := range goals {
			if d1[i].Reachable && (!d2[i].Reachable || d1[i].ReadyBy.Before(d2[i].ReadyBy)) {
				t.Fatalf("goal %d: %s with %d but %s with %d", i, d1[i].ReadyBy, base, d2[i].ReadyBy, more)
			}
		}
	}
}

func FuzzSplit(f *testing.F) {
	f.Add(int64(2_700_000), uint16(7500), uint16(1500))
	f.Add(int64(100_099), uint16(3300), uint16(3300))
	f.Add(int64(MaxAmount), uint16(10000), uint16(0))
	f.Fuzz(func(t *testing.T, v int64, a, b uint16) {
		toPlan, r := inRange(v), randomRule(a, b)
		allocs, err := Split(toPlan, r)
		if err != nil {
			t.Fatalf("Split(%d, %+v): %v", toPlan, r, err)
		}
		var sum Paise
		for _, al := range allocs {
			if al.Amount < 0 {
				t.Fatalf("negative bucket %+v", al)
			}
			sum += al.Amount
		}
		if sum != toPlan {
			t.Fatalf("sum %d != to plan %d", sum, toPlan)
		}
	})
}

func FuzzReplan(f *testing.F) {
	f.Add(int64(2_700_000), uint16(7500), uint16(1500), uint16(7000), uint16(1500), int64(1_370_000), uint8(21), uint8(30))
	f.Fuzz(func(t *testing.T, v int64, a, b, c, d uint16, left int64, days, cycle uint8) {
		dc := int(cycle%31) + 1
		toPlan := inRange(v)
		in := ReplanInput{
			ToPlan: toPlan, Old: randomRule(a, b), New: randomRule(c, d),
			DaysLeft: int(days)%dc + 1, DaysInCycle: dc,
		}
		in.SpendLeft = spendLeftFor(toPlan, in.Old, left)
		r, err := Replan(in)
		if err != nil {
			t.Fatalf("Replan(%+v): %v", in, err)
		}
		if r.Moves.Sum() != 0 {
			t.Fatalf("moves sum to %d", r.Moves.Sum())
		}
	})
}

// Re-planning from an exact-amount rule (a goal-check custom split) also
// conserves every rupee.
func TestPropertyReplanFromAmountRule(t *testing.T) {
	prop := func(v int64, inv, sav uint32, c, d uint16, days, cycle uint8) bool {
		toPlan := inRange(v)
		if toPlan == 0 {
			return true
		}
		invest := Paise(inv) % (toPlan + 1)
		save := Paise(sav) % (toPlan - invest + 1)
		dc := int(cycle%31) + 1
		r, err := Replan(ReplanInput{
			ToPlan: toPlan, Old: CustomAmounts(invest, save), New: randomRule(c, d),
			DaysLeft: int(days)%dc + 1, DaysInCycle: dc,
		})
		return err == nil && r.Moves.Sum() == 0
	}
	if err := quick.Check(prop, &quick.Config{MaxCount: 3000}); err != nil {
		t.Fatal(err)
	}
}
