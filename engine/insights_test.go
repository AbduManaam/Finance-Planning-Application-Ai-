package engine

import (
	"testing"
	"time"
)

func TestComputeInsights(t *testing.T) {
	in := InsightsInput{
		Start:         YearMonth{Year: 2026, Month: time.December},
		MonthlyIncome: 4_500_000, // ₹45,000
		GoalsPerMonth: 675_000,   // ₹6,750 (15%)
		SpendBudget:   2_025_000, // ₹20,250
		PreviousSpends: []InsightsSpend{
			{Amount: 19900, Category: "bills", Merchant: "Netflix", SpentOn: "2026-11-05"},
			{Amount: 300000, Category: "food", Merchant: "Swiggy", SpentOn: "2026-11-12"},
			{Amount: 100000, Category: "travel", Merchant: "Uber", SpentOn: "2026-11-18"},
		},
		CurrentSpends: []InsightsSpend{
			{Amount: 19900, Category: "bills", Merchant: "Netflix", SpentOn: "2026-12-05"},
			{Amount: 450000, Category: "food", Merchant: "Fresh Mart", SpentOn: "2026-12-08"},
			{Amount: 50000, Category: "travel", Merchant: "Uber", SpentOn: "2026-12-10"},
		},
		ForecastMonths: 6,
		Goals: []Goal{
			{Name: "Manali trip", Target: 6_000_000, Saved: 600_000},
		},
	}

	got, err := ComputeInsights(in)
	if err != nil {
		t.Fatalf("ComputeInsights error: %v", err)
	}
	if got.CurrentTotal != 519_900 || got.PreviousTotal != 419_900 {
		t.Fatalf("totals mismatch: got (%d, %d)", got.CurrentTotal, got.PreviousTotal)
	}
	if got.TotalDelta != 100_000 {
		t.Fatalf("delta = %d, want 100000", got.TotalDelta)
	}
	if got.SavingsRatePct != 15 {
		t.Fatalf("savingsRatePct = %d, want 15", got.SavingsRatePct)
	}
	if got.TopCategory != "food" {
		t.Fatalf("topCategory = %q, want food", got.TopCategory)
	}
	if len(got.Recurring) != 1 || got.Recurring[0].Merchant != "Netflix" || got.Recurring[0].Count != 2 {
		t.Fatalf("recurring = %+v, want 1 Netflix charge across 2 dates", got.Recurring)
	}
	if len(got.Forecast) != 6 {
		t.Fatalf("forecast length = %d, want 6", len(got.Forecast))
	}
	if got.Forecast[5].ProjectedSavings != 4_050_000 || got.Forecast[5].ProgressPct != 100 {
		t.Fatalf("month 6 forecast = %+v, want 4050000 / 100%%", got.Forecast[5])
	}
	if len(got.Goals) != 1 || got.Goals[0].ReadyBy.IsZero() {
		t.Fatalf("goals = %+v, expected ready date", got.Goals)
	}
}

func TestPreviousPaceForecast(t *testing.T) {
	in := InsightsInput{
		Start:       YearMonth{Year: 2026, Month: time.December},
		SpendBudget: 10000, GoalsPerMonth: 2500,
		PreviousSpends: []InsightsSpend{{Amount: 9000}, {Amount: 5000, OutsideSpend: true}},
	}
	check := func(want Paise) {
		t.Helper()
		r, err := ComputeInsights(in)
		if err != nil {
			t.Fatal(err)
		}
		got := r.Forecast[5].AtPreviousPace
		if want == -1 {
			if got != nil {
				t.Fatal("missing or partial history must not project")
			}
		} else if got == nil || *got != want {
			t.Fatalf("unexpected six-month projection: %v, want %d", got, want)
		}
	}
	check(-1)
	in.PreviousCycleComplete = true
	check(21000)
	in.PreviousSpends[0].Amount = 14500
	check(0)
	in.PreviousSpends = nil
	check(-1)
}

func TestInsightsUnifiedScheduleAndScope(t *testing.T) {
	dec := YearMonth{Year: 2026, Month: time.December}
	jan := YearMonth{Year: 2027, Month: time.January}

	r, err := ComputeInsights(InsightsInput{
		PreviousCycleComplete: true,
		Start:                 dec,
		MonthlyIncome:         5_000_000, // ₹50,000 actual cycle (includes ₹5k bonus)
		GoalsPerMonth:         1_175_000, // ₹11,750 Month 0 (with bonus to Save)
		FutureGoalsPerMonth:   675_000,   // ₹6,750 ongoing monthly pool
		GoalSchedule: []Segment{
			{From: dec, Amount: 1_175_000},
			{From: jan, Amount: 675_000},
		},
		SpendBudget:           1_500_000, // Current funded/capped spend budget (differs from prior cycle)
		PreviousSpendBudget:   2_025_000, // Prior complete cycle's actual spend plan
		PreviousGoalsPerMonth: 675_000,
		CurrentSpends: []InsightsSpend{
			{Amount: 200_000, Category: "food", Merchant: "Fresh Mart", SpentOn: "2026-12-05"},
			{Amount: 300_000, Category: "save", Merchant: "FD", SpentOn: "2026-12-06", OutsideSpend: true},
		},
		PreviousSpends: []InsightsSpend{
			{Amount: 1_900_000, Category: "food", Merchant: "Grocery", SpentOn: "2026-11-10"},
			{Amount: 500_000, Category: "invest", Merchant: "SIP", SpentOn: "2026-11-11", OutsideSpend: true},
		},
		ForecastMonths: 6,
		Goals: []Goal{
			{Name: "Emergency fund", Target: 5_400_000, Saved: 0},
		},
	})
	if err != nil {
		t.Fatalf("ComputeInsights error: %v", err)
	}
	// Comparable Spend-bucket totals exclude OutsideSpend.
	if r.CurrentTotal != 200_000 || r.PreviousTotal != 1_900_000 {
		t.Fatalf("totals mismatch = (%d, %d), want (200000, 1900000)", r.CurrentTotal, r.PreviousTotal)
	}
	// Current savings rate uses active cycle goalsPerMonth / active monthlyIncome (11750 / 50000 = 23%).
	if r.SavingsRatePct != 23 {
		t.Fatalf("savingsRatePct = %d, want 23", r.SavingsRatePct)
	}
	// Forecast starts at dec.AddMonths(1) = 2027-01 and uses ongoing FutureGoalsPerMonth (₹6,750/mo), not 1-time bonus.
	if r.Forecast[0].Month != jan || r.Forecast[0].ProjectedSavings != 675_000 {
		t.Fatalf("forecast[0] = %+v, want 2027-01 / 675000", r.Forecast[0])
	}
	// Previous pace uses previous cycle's own budget + goals minus Spend-bucket spending: 675000 + 2025000 - 1900000 = 800000/mo.
	if r.Forecast[0].AtPreviousPace == nil || *r.Forecast[0].AtPreviousPace != 800_000 {
		t.Fatalf("atPreviousPace[0] = %v, want 800000", r.Forecast[0].AtPreviousPace)
	}
	// SimulateGoals starts at 2026-12 with GoalSchedule (Month 0 ₹11,750, Month 1+ ₹6,750):
	// 11750 + 6*6750 = 52250 (Jun), 7th future month = Jul 2027 -> readyBy 2027-07 (not 2027-08).
	wantReady := YearMonth{Year: 2027, Month: time.July}
	if len(r.Goals) != 1 || r.Goals[0].ReadyBy != wantReady {
		t.Fatalf("goal ready = %+v, want %v", r.Goals, wantReady)
	}
}
