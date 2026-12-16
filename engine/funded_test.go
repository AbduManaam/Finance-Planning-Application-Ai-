package engine

import (
	"testing"
	"time"
)

func ptrPaise(v Paise) *Paise { return &v }

func TestFundedSpendStatusSkipVsApprovedFixture(t *testing.T) {
	// Skip path (ReportedBalance == nil -> Estimated mode): ₹20,838 / 17 = ₹1,225/day.
	est, err := FundedSpendStatus(FundedCycleInput{
		DaysLeft:                 17,
		SpendBudget:              Rupees(20_838),
		PlannedGoalPool:          Rupees(5_000),
		CycleGoalIncludedInFunds: true,
		IncomeReceived:           true,
	})
	must(t, err)
	if est.Mode != ModeEstimated {
		t.Fatalf("mode = %q, want %q", est.Mode, ModeEstimated)
	}
	eq(t, "estimated effective spend", est.EffectiveSpendLeft, Rupees(20_838))
	eq(t, "estimated daily", est.Daily, Rupees(1_225))
	eq(t, "estimated goal commitment", est.AffordableGoalCommitment, Rupees(5_000))

	// Approved funded example: ₹15,000 - ₹2,500 unpaid - ₹5,000 goal = ₹7,500 / 17 = ₹441/day.
	funded, err := FundedSpendStatus(FundedCycleInput{
		DaysLeft:                 17,
		SpendBudget:              Rupees(20_838),
		PlannedGoalPool:          Rupees(5_000),
		CycleGoalIncludedInFunds: true,
		ReportedBalance:          ptrPaise(Rupees(15_000)),
		Scope:                    ScopeBankPlusCash,
		IncomeReceived:           true,
		UnpaidBillsRemaining:     Rupees(2_500),
	})
	must(t, err)
	if funded.Mode != ModeFunded || funded.Binding != CapFunded {
		t.Fatalf("got mode=%q binding=%q", funded.Mode, funded.Binding)
	}
	eq(t, "funded capacity", funded.FundedCapacity, Rupees(7_500))
	eq(t, "funded effective spend", funded.EffectiveSpendLeft, Rupees(7_500))
	eq(t, "funded daily", funded.Daily, Rupees(441))
	eq(t, "affordable goal commitment", funded.AffordableGoalCommitment, Rupees(5_000))
}

func TestFundedSpendStatusConfirmedZeroAndLowFloor(t *testing.T) {
	// Confirmed ₹0 yields ₹0 (distinct from unknown nil).
	zero, err := FundedSpendStatus(FundedCycleInput{
		DaysLeft:                 17,
		SpendBudget:              Rupees(20_838),
		PlannedGoalPool:          Rupees(5_000),
		CycleGoalIncludedInFunds: true,
		ReportedBalance:          ptrPaise(0),
		IncomeReceived:           true,
	})
	must(t, err)
	if zero.Mode != ModeFunded {
		t.Fatalf("mode = %q, want funded", zero.Mode)
	}
	eq(t, "confirmed zero effective", zero.EffectiveSpendLeft, 0)
	eq(t, "confirmed zero daily", zero.Daily, 0)
	eq(t, "confirmed zero goal commitment", zero.AffordableGoalCommitment, 0)

	// Comfort floor (₹200/day) is never a minimum payout when funded cash gives < ₹200/day.
	low, err := FundedSpendStatus(FundedCycleInput{
		DaysLeft:             17,
		SpendBudget:          Rupees(20_250),
		ReportedBalance:      ptrPaise(Rupees(4_000)),
		UnpaidBillsRemaining: Rupees(2_000),
		IncomeReceived:       true,
	})
	must(t, err)
	eq(t, "low effective spend", low.EffectiveSpendLeft, Rupees(2_000))
	eq(t, "low daily below floor", low.Daily, Rupees(117))
}

func TestFundedSpendStatusAntiDoubleCountingAndClamping(t *testing.T) {
	// Paying ₹2,500 bill post-snapshot reduces adjusted funds and unpaid bills together -> ₹7,500 unchanged.
	paidBill, err := FundedSpendStatus(FundedCycleInput{
		DaysLeft:                 17,
		SpendBudget:              Rupees(20_838),
		PlannedGoalPool:          Rupees(5_000),
		CycleGoalIncludedInFunds: true,
		ReportedBalance:          ptrPaise(Rupees(15_000)),
		IncomeReceived:           true,
		PostLiquidOutflows:       Rupees(2_500),
		UnpaidBillsRemaining:     0, // settled after snapshot
	})
	must(t, err)
	eq(t, "after bill payment effective spend", paidBill.EffectiveSpendLeft, Rupees(7_500))
	eq(t, "after bill payment daily", paidBill.Daily, Rupees(441))

	// Post-snapshot out-of-scope goal deposit of ₹2,000 satisfies ₹2,000 commitment -> ₹0 double count.
	goalOut, err := FundedSpendStatus(FundedCycleInput{
		DaysLeft:                 17,
		SpendBudget:              Rupees(20_838),
		PlannedGoalPool:          Rupees(5_000),
		CycleNetSaved:            Rupees(2_000),
		CycleGoalIncludedInFunds: true,
		ReportedBalance:          ptrPaise(Rupees(15_000)),
		IncomeReceived:           true,
		PostLiquidOutflows:       Rupees(2_000),
		UnpaidBillsRemaining:     Rupees(2_500),
	})
	must(t, err)
	eq(t, "after out-of-scope deposit effective spend", goalOut.EffectiveSpendLeft, Rupees(7_500))
	eq(t, "remaining goal commitment", goalOut.RemainingGoalCommitment, Rupees(3_000))

	// Post-snapshot in-scope earmark of ₹2,000 shifts commitment into protectedSavedInScope -> ₹0 double count.
	goalEarmark, err := FundedSpendStatus(FundedCycleInput{
		DaysLeft:                 17,
		SpendBudget:              Rupees(20_838),
		PlannedGoalPool:          Rupees(5_000),
		CycleNetSaved:            Rupees(2_000),
		CycleGoalIncludedInFunds: true,
		ReportedBalance:          ptrPaise(Rupees(15_000)),
		IncomeReceived:           true,
		UnpaidBillsRemaining:     Rupees(2_500),
		ProtectedSavedInScope:    Rupees(2_000),
	})
	must(t, err)
	eq(t, "after in-scope earmark effective spend", goalEarmark.EffectiveSpendLeft, Rupees(7_500))

	// Overspent budget clamps EffectiveSpendLeft to ₹0 while reporting OverspentBy accurately.
	overspent, err := FundedSpendStatus(FundedCycleInput{
		DaysLeft:           17,
		SpendBudget:        Rupees(5_000),
		PreSnapshotSpend:   Rupees(4_000),
		PostSnapshotSpend:  Rupees(2_000),
		ReportedBalance:    ptrPaise(Rupees(10_000)),
		PostLiquidOutflows: Rupees(2_000),
		IncomeReceived:     true,
	})
	must(t, err)
	eq(t, "overspent clamped effective", overspent.EffectiveSpendLeft, 0)
	eq(t, "overspent daily", overspent.Daily, 0)
	eq(t, "overspent raw budget left", overspent.BudgetLeft, Rupees(-1_000))
	eq(t, "overspent by", overspent.OverspentBy, Rupees(1_000))

	// Post-snapshot credit card spend and refund cancel back out cleanly.
	ccAndRefund, err := FundedSpendStatus(FundedCycleInput{
		DaysLeft:                  17,
		SpendBudget:               Rupees(20_838),
		PostSnapshotSpend:         Rupees(500),
		ReportedBalance:           ptrPaise(Rupees(15_000)),
		PostCreditCardLiabilities: Rupees(500),
		PostRefunds:               Rupees(500),
		UnpaidBillsRemaining:      Rupees(2_500),
		PlannedGoalPool:           Rupees(5_000),
		CycleGoalIncludedInFunds:  true,
		IncomeReceived:            true,
	})
	must(t, err)
	eq(t, "cc spend + refund net effective", ccAndRefund.EffectiveSpendLeft, Rupees(7_500))
}

func TestGoalCheckWithFirstMonthPool(t *testing.T) {
	p0 := Rupees(4_000)
	res, err := CheckGoalDate(GoalCheckInput{
		Start:          nov26,
		Target:         YearMonth{2027, time.June},
		GoalIndex:      1,
		Goals:          arjunGoals(),
		ToPlan:         Rupees(27_000),
		Current:        Rule751510(),
		FirstMonthPool: &p0,
		InvestCounts:   true,
		DaysInCycle:    30,
		Floor:          DefaultDailyFloor,
		Candidates:     StandardRules(),
	})
	must(t, err)
	// ₹94,000 − ₹4,000 (Month 0) = ₹90,000 over 6 remaining cycles (Dec–May) = ₹15,000/mo.
	eq(t, "needed per month after Month 0 pool", res.NeededPerMonth, Rupees(15_000))
	if res.Outcome != UseCustom {
		t.Fatalf("outcome = %q, want %q", res.Outcome, UseCustom)
	}
}
