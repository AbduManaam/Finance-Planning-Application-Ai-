package engine

import "fmt"

// FundScope describes which liquid balances are included in a reported balance
// snapshot (ADR-0011 §2).
type FundScope string

const (
	// ScopeBankPlusCash includes combined bank accounts and cash-on-hand balances.
	ScopeBankPlusCash FundScope = "bank_plus_cash"
	// ScopeBankOnly includes only bank accounts, excluding cash on hand.
	ScopeBankOnly FundScope = "bank_only"
	// ScopeCashOnly includes only cash on hand, excluding bank accounts.
	ScopeCashOnly FundScope = "cash_only"
)

// AccountingMode says whether safe-to-spend uses Estimated plan math or a
// user-reported Funded balance cap (ADR-0011 §2).
type AccountingMode string

const (
	// ModeEstimated computes safe-to-spend from plan budget and recorded spends.
	ModeEstimated AccountingMode = "estimated"
	// ModeFunded caps safe-to-spend by reconciled user-reported available money.
	ModeFunded AccountingMode = "funded"
)

// BindingCap identifies what caps effective Spend left in the active cycle.
type BindingCap string

const (
	// CapBudget indicates plan Spend budget remaining is the tighter limit.
	CapBudget BindingCap = "budget"
	// CapFunded indicates reconciled cash capacity is the tighter limit.
	CapFunded BindingCap = "funded"
	// CapEqual indicates plan budget and funded capacity are identical.
	CapEqual BindingCap = "equal"
	// CapOverspent indicates recorded cycle Spend already exceeds SpendBudget.
	CapOverspent BindingCap = "overspent"
)

// FundedCycleInput holds every integer-paise input for current-cycle
// available-money and goal-commitment reconciliation (ADR-0011 §3).
type FundedCycleInput struct {
	DaysLeft int `json:"daysLeft"`

	// Cycle Spend ceiling after FirstCycleBudget/Replan/Rollover/BonusSpend,
	// before subtracting cycle Spend outlays.
	SpendBudget       Paise `json:"spendBudget"`
	PreSnapshotSpend  Paise `json:"preSnapshotSpend"`
	PostSnapshotSpend Paise `json:"postSnapshotSpend"`

	// Current-cycle planned goal commitment (e.g. Invest + Save) and net amount
	// already recorded in goal_contributions for this cycle.
	PlannedGoalPool          Paise `json:"plannedGoalPool"`
	CycleNetSaved            Paise `json:"cycleNetSaved"`
	CycleGoalIncludedInFunds bool  `json:"cycleGoalIncludedInFunds"`

	// Optional snapshot balance: nil => Estimated mode; 0 => confirmed ₹0 Funded mode.
	ReportedBalance           *Paise    `json:"reportedBalance,omitempty"`
	Scope                     FundScope `json:"scope,omitempty"`
	IncomeReceived            bool      `json:"incomeReceived"`
	PostIncome                Paise     `json:"postIncome"`
	PostRefunds               Paise     `json:"postRefunds"`
	PostLiquidOutflows        Paise     `json:"postLiquidOutflows"`
	PostCreditCardLiabilities Paise     `json:"postCreditCardLiabilities"`
	PostGoalReturnedToScope   Paise     `json:"postGoalReturnedToScope"`

	UnpaidBillsRemaining    Paise `json:"unpaidBillsRemaining"`
	PeriodicReservesInScope Paise `json:"periodicReservesInScope"`
	ProtectedSavedInScope   Paise `json:"protectedSavedInScope"`
}

// FundedCycleResult is the Go-calculated cycle reconciliation state.
type FundedCycleResult struct {
	Mode    AccountingMode `json:"mode"`
	Binding BindingCap     `json:"binding"`

	SpentTotal         Paise `json:"spentTotal"`
	BudgetLeft         Paise `json:"budgetLeft"`
	EffectiveSpendLeft Paise `json:"effectiveSpendLeft"`
	Daily              Paise `json:"daily"`
	OverspentBy        Paise `json:"overspentBy"`

	AdjustedFunds            Paise `json:"adjustedFunds"`
	TotalDeductions          Paise `json:"totalDeductions"`
	FundedCapacity           Paise `json:"fundedCapacity"`
	ExtraCashCushion         Paise `json:"extraCashCushion"`
	RemainingGoalCommitment  Paise `json:"remainingGoalCommitment"`
	AffordableGoalCommitment Paise `json:"affordableGoalCommitment"`
}

func checkFundedNonNegative(name string, v Paise) error {
	if err := checkAmount(v); err != nil {
		return fmt.Errorf("%s: %w", name, err)
	}
	return nil
}

// FundedSpendStatus reconciles plan Spend budget, recorded spends, reported
// available funds, unpaid cycle bills, periodic reserves, and goal commitments
// using integer paise without double counting (ADR-0011).
func FundedSpendStatus(in FundedCycleInput) (FundedCycleResult, error) {
	if in.DaysLeft < 1 {
		return FundedCycleResult{}, ErrNoDaysLeft
	}
	if err := checkFundedNonNegative("spendBudget", in.SpendBudget); err != nil {
		return FundedCycleResult{}, err
	}
	if err := checkFundedNonNegative("preSnapshotSpend", in.PreSnapshotSpend); err != nil {
		return FundedCycleResult{}, err
	}
	if err := checkFundedNonNegative("postSnapshotSpend", in.PostSnapshotSpend); err != nil {
		return FundedCycleResult{}, err
	}
	if err := checkFundedNonNegative("plannedGoalPool", in.PlannedGoalPool); err != nil {
		return FundedCycleResult{}, err
	}
	if !InRange(in.CycleNetSaved) {
		return FundedCycleResult{}, fmt.Errorf("cycleNetSaved: %w", ErrOutOfRange)
	}

	spentTotal := in.PreSnapshotSpend + in.PostSnapshotSpend
	if !InRange(spentTotal) {
		return FundedCycleResult{}, ErrOutOfRange
	}
	budgetLeft := in.SpendBudget - spentTotal
	if !InRange(budgetLeft) {
		return FundedCycleResult{}, ErrOutOfRange
	}

	effectiveRemainingGoal := in.PlannedGoalPool
	if in.CycleNetSaved > 0 {
		if in.CycleNetSaved >= effectiveRemainingGoal {
			effectiveRemainingGoal = 0
		} else {
			effectiveRemainingGoal -= in.CycleNetSaved
		}
	}

	var overspentBy Paise
	clampedBudgetLeft := budgetLeft
	if budgetLeft < 0 {
		overspentBy = -budgetLeft
		clampedBudgetLeft = 0
	}

	if in.ReportedBalance == nil {
		daily, err := DailySafe(clampedBudgetLeft, in.DaysLeft)
		if err != nil {
			return FundedCycleResult{}, err
		}
		binding := CapBudget
		if budgetLeft < 0 {
			binding = CapOverspent
		}
		return FundedCycleResult{
			Mode:                     ModeEstimated,
			Binding:                  binding,
			SpentTotal:               spentTotal,
			BudgetLeft:               budgetLeft,
			EffectiveSpendLeft:       clampedBudgetLeft,
			Daily:                    daily,
			OverspentBy:              overspentBy,
			RemainingGoalCommitment:  effectiveRemainingGoal,
			AffordableGoalCommitment: effectiveRemainingGoal,
		}, nil
	}

	if err := checkFundedNonNegative("reportedBalance", *in.ReportedBalance); err != nil {
		return FundedCycleResult{}, err
	}
	scope := in.Scope
	if scope == "" {
		scope = ScopeBankPlusCash
	}
	switch scope {
	case ScopeBankPlusCash, ScopeBankOnly, ScopeCashOnly:
	default:
		return FundedCycleResult{}, fmt.Errorf("engine: unknown fund scope %q", scope)
	}
	for _, item := range []struct {
		name string
		val  Paise
	}{
		{"postIncome", in.PostIncome},
		{"postRefunds", in.PostRefunds},
		{"postLiquidOutflows", in.PostLiquidOutflows},
		{"postCreditCardLiabilities", in.PostCreditCardLiabilities},
		{"postGoalReturnedToScope", in.PostGoalReturnedToScope},
		{"unpaidBillsRemaining", in.UnpaidBillsRemaining},
		{"periodicReservesInScope", in.PeriodicReservesInScope},
		{"protectedSavedInScope", in.ProtectedSavedInScope},
	} {
		if err := checkFundedNonNegative(item.name, item.val); err != nil {
			return FundedCycleResult{}, err
		}
	}

	adjustedFunds := *in.ReportedBalance + in.PostIncome + in.PostRefunds + in.PostGoalReturnedToScope -
		in.PostLiquidOutflows - in.PostCreditCardLiabilities
	if !InRange(adjustedFunds) {
		return FundedCycleResult{}, ErrOutOfRange
	}

	nonGoalDeductions := in.UnpaidBillsRemaining + in.PeriodicReservesInScope + in.ProtectedSavedInScope
	if !InRange(nonGoalDeductions) {
		return FundedCycleResult{}, ErrOutOfRange
	}

	goalDeduction := Paise(0)
	if in.CycleGoalIncludedInFunds {
		goalDeduction = effectiveRemainingGoal
	}
	totalDeductions := nonGoalDeductions + goalDeduction
	if !InRange(totalDeductions) {
		return FundedCycleResult{}, ErrOutOfRange
	}

	availableBeforeGoals := max(adjustedFunds-nonGoalDeductions, 0)
	var affordableGoalCommitment Paise
	if in.CycleGoalIncludedInFunds {
		affordableGoalCommitment = min(effectiveRemainingGoal, availableBeforeGoals)
	} else if in.IncomeReceived {
		affordableGoalCommitment = effectiveRemainingGoal
	}

	fundedCapacity := max(adjustedFunds-totalDeductions, 0)
	effectiveSpendLeft := min(clampedBudgetLeft, fundedCapacity)
	extraCashCushion := max(fundedCapacity-clampedBudgetLeft, 0)

	daily, err := DailySafe(effectiveSpendLeft, in.DaysLeft)
	if err != nil {
		return FundedCycleResult{}, err
	}

	binding := CapBudget
	switch {
	case budgetLeft < 0:
		binding = CapOverspent
	case fundedCapacity == clampedBudgetLeft:
		binding = CapEqual
	case fundedCapacity < clampedBudgetLeft:
		binding = CapFunded
	}

	return FundedCycleResult{
		Mode:                     ModeFunded,
		Binding:                  binding,
		SpentTotal:               spentTotal,
		BudgetLeft:               budgetLeft,
		EffectiveSpendLeft:       effectiveSpendLeft,
		Daily:                    daily,
		OverspentBy:              overspentBy,
		AdjustedFunds:            adjustedFunds,
		TotalDeductions:          totalDeductions,
		FundedCapacity:           fundedCapacity,
		ExtraCashCushion:         extraCashCushion,
		RemainingGoalCommitment:  effectiveRemainingGoal,
		AffordableGoalCommitment: affordableGoalCommitment,
	}, nil
}
