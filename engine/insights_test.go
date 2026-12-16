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
