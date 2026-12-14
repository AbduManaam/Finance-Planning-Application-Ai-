package engine

import "testing"

func TestResolveCycleIncomeApprovedArjunScenarios(t *testing.T) {
	costs := arjunCosts()
	rule := Rule751510()

	t.Run("baseline ₹45,000", func(t *testing.T) {
		res, err := ResolveCycleIncome(CycleIncomeInput{
			ExpectedIncome: Rupees(45_000),
			ActualIncome:   Rupees(45_000),
			Costs:          costs,
			Rule:           rule,
			DaysInCycle:    30,
			InvestCounts:   true,
		})
		must(t, err)
		if res.Kind != CycleIncomeExact {
			t.Fatalf("kind = %s, want exact", res.Kind)
		}
		eq(t, "toPlan", res.ToPlan, Rupees(27_000))
		eqAllocs(t, res.Buckets, 20_250, 4_050, 2_700)
		eq(t, "daily", res.Spend.Day, Rupees(675))
		eq(t, "week", res.Spend.Week, Rupees(4_725))
		eq(t, "goalsPerMonth", res.GoalsPerMonth, Rupees(6_750))
	})

	t.Run("FR-39 lower ₹38,000", func(t *testing.T) {
		res, err := ResolveCycleIncome(CycleIncomeInput{
			ExpectedIncome: Rupees(45_000),
			ActualIncome:   Rupees(38_000),
			Costs:          costs,
			Rule:           rule,
			DaysInCycle:    30,
			InvestCounts:   true,
		})
		must(t, err)
		if res.Kind != CycleIncomeLower {
			t.Fatalf("kind = %s, want lower", res.Kind)
		}
		eq(t, "shortBy", res.ShortBy, Rupees(7_000))
		eq(t, "toPlan", res.ToPlan, Rupees(20_000))
		eqAllocs(t, res.Buckets, 15_000, 3_000, 2_000)
		eq(t, "daily", res.Spend.Day, Rupees(500))
		eq(t, "week", res.Spend.Week, Rupees(3_500))
		eq(t, "goalsPerMonth", res.GoalsPerMonth, Rupees(5_000))
	})

	t.Run("FR-39 extra ₹50,000 -> Goals", func(t *testing.T) {
		res, err := ResolveCycleIncome(CycleIncomeInput{
			ExpectedIncome: Rupees(45_000),
			ActualIncome:   Rupees(50_000),
			Costs:          costs,
			Rule:           rule,
			DaysInCycle:    30,
			BonusChoice:    BonusGoals,
			InvestCounts:   true,
		})
		must(t, err)
		if res.Kind != CycleIncomeExtra {
			t.Fatalf("kind = %s, want extra", res.Kind)
		}
		eq(t, "extra", res.Extra, Rupees(5_000))
		eq(t, "toPlan", res.ToPlan, Rupees(32_000))
		eqAllocs(t, res.Buckets, 20_250, 4_050, 7_700)
		eq(t, "daily", res.Spend.Day, Rupees(675))
		eq(t, "goalsPerMonth", res.GoalsPerMonth, Rupees(11_750))
	})

	t.Run("FR-39 extra ₹50,000 -> Spend", func(t *testing.T) {
		res, err := ResolveCycleIncome(CycleIncomeInput{
			ExpectedIncome: Rupees(45_000),
			ActualIncome:   Rupees(50_000),
			Costs:          costs,
			Rule:           rule,
			DaysInCycle:    30,
			BonusChoice:    BonusSpend,
			InvestCounts:   true,
		})
		must(t, err)
		eq(t, "extra", res.Extra, Rupees(5_000))
		eq(t, "toPlan", res.ToPlan, Rupees(32_000))
		eqAllocs(t, res.Buckets, 25_250, 4_050, 2_700)
		eq(t, "daily", res.Spend.Day, Rupees(841))
		eq(t, "week", res.Spend.Week, Rupees(5_887))
		eq(t, "goalsPerMonth", res.GoalsPerMonth, Rupees(6_750))
	})

	t.Run("FR-39 extra ₹50,000 -> Ignore", func(t *testing.T) {
		res, err := ResolveCycleIncome(CycleIncomeInput{
			ExpectedIncome: Rupees(45_000),
			ActualIncome:   Rupees(50_000),
			Costs:          costs,
			Rule:           rule,
			DaysInCycle:    30,
			BonusChoice:    BonusIgnore,
			InvestCounts:   true,
		})
		must(t, err)
		eq(t, "extra", res.Extra, Rupees(5_000))
		eq(t, "toPlan", res.ToPlan, Rupees(27_000))
		eqAllocs(t, res.Buckets, 20_250, 4_050, 2_700)
		eq(t, "daily", res.Spend.Day, Rupees(675))
		eq(t, "goalsPerMonth", res.GoalsPerMonth, Rupees(6_750))
	})

	t.Run("FR-40 shortfall ₹15,000", func(t *testing.T) {
		res, err := ResolveCycleIncome(CycleIncomeInput{
			ExpectedIncome: Rupees(45_000),
			ActualIncome:   Rupees(15_000),
			Costs:          costs,
			Rule:           rule,
			DaysInCycle:    30,
			InvestCounts:   true,
		})
		must(t, err)
		if res.Kind != CycleIncomeShortfall {
			t.Fatalf("kind = %s, want shortfall", res.Kind)
		}
		eq(t, "shortfall", res.Shortfall, Rupees(3_000))
		eq(t, "shortBy", res.ShortBy, Rupees(30_000))
		eq(t, "toPlan", res.ToPlan, 0)
		eqAllocs(t, res.Buckets, 0, 0, 0)
		eq(t, "daily", res.Spend.Day, 0)
		eq(t, "goalsPerMonth", res.GoalsPerMonth, 0)
	})
}

func TestResolveCycleIncomeValidation(t *testing.T) {
	if _, err := ResolveCycleIncome(CycleIncomeInput{
		ExpectedIncome: Rupees(45_000),
		ActualIncome:   Rupees(50_000),
		Costs:          arjunCosts(),
		Rule:           Rule751510(),
		DaysInCycle:    30,
		BonusChoice:    "unknown",
	}); err == nil {
		t.Fatal("expected error for unknown bonus choice")
	}
}
