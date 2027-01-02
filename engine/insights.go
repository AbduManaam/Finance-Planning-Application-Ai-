package engine

import (
	"fmt"
	"sort"
	"strings"
)

const defaultForecastMonths = 6
const maxForecastMonths = 24
const maxRecurringInsights = 10

// InsightsSpend is one spend passed to ComputeInsights for trend comparison
// and recurring charge detection (M15).
type InsightsSpend struct {
	OutsideSpend bool   `json:"outsideSpend,omitempty"`
	Amount       Paise  `json:"amount"`
	Category     string `json:"category"`
	Merchant     string `json:"merchant"`
	SpentOn      string `json:"spentOn"`
}

// InsightsInput holds the current and previous cycle spends plus active
// income, goal contribution, and goal list for multi-month forecasting.
type InsightsInput struct {
	PreviousCycleComplete bool            `json:"previousCycleComplete,omitempty"`
	Start                 YearMonth       `json:"start"`
	MonthlyIncome         Paise           `json:"monthlyIncome"`
	GoalsPerMonth         Paise           `json:"goalsPerMonth"`
	FutureGoalsPerMonth   *Paise          `json:"futureGoalsPerMonth,omitempty"`
	GoalSchedule          []Segment       `json:"goalSchedule,omitempty"`
	PreviousSpendBudget   *Paise          `json:"previousSpendBudget,omitempty"`
	PreviousGoalsPerMonth *Paise          `json:"previousGoalsPerMonth,omitempty"`
	SpendBudget           Paise           `json:"spendBudget"`
	CurrentSpends         []InsightsSpend `json:"currentSpends"`
	PreviousSpends        []InsightsSpend `json:"previousSpends"`
	ForecastMonths        int             `json:"forecastMonths"`
	Goals                 []Goal          `json:"goals"`
}

// CategoryTrend compares spending in one category across current and previous cycles.
type CategoryTrend struct {
	Category  string `json:"category"`
	Current   Paise  `json:"current"`
	Previous  Paise  `json:"previous"`
	Delta     Paise  `json:"delta"`
	SharePct  int    `json:"sharePct"`
	ChangePct int    `json:"changePct"`
}

// RecurringSpend identifies a charge repeated at the same merchant and amount
// across multiple distinct days (subscription / regular bill detector).
type RecurringSpend struct {
	Merchant   string `json:"merchant"`
	Amount     Paise  `json:"amount"`
	Count      int    `json:"count"`
	LastSeenOn string `json:"lastSeenOn"`
}

// ForecastPoint projects cumulative goal savings for one upcoming month.
type ForecastPoint struct {
	AtPreviousPace   *Paise    `json:"atPreviousPace,omitempty"`
	Month            YearMonth `json:"month"`
	ProjectedSavings Paise     `json:"projectedSavings"`
	ProgressPct      int       `json:"progressPct"`
}

// InsightsReport summarises cycle-over-cycle spending trends, detected recurring
// subscriptions, and multi-month savings/goal forecasts (M15).
type InsightsReport struct {
	CurrentTotal   Paise            `json:"currentTotal"`
	PreviousTotal  Paise            `json:"previousTotal"`
	TotalDelta     Paise            `json:"totalDelta"`
	TotalChangePct int              `json:"totalChangePct"`
	SavingsRatePct int              `json:"savingsRatePct"`
	TopCategory    string           `json:"topCategory"`
	Categories     []CategoryTrend  `json:"categories"`
	Recurring      []RecurringSpend `json:"recurring"`
	Forecast       []ForecastPoint  `json:"forecast"`
	Goals          []GoalDate       `json:"goals"`
}

// ComputeInsights calculates category deltas, detects repeated charges, and
// projects savings and goal completion dates cleanly using integer paise.
func ComputeInsights(in InsightsInput) (InsightsReport, error) {
	if err := checkAmount(in.MonthlyIncome); err != nil {
		return InsightsReport{}, err
	}
	if err := checkAmount(in.GoalsPerMonth); err != nil {
		return InsightsReport{}, err
	}
	if err := checkAmount(in.SpendBudget); err != nil {
		return InsightsReport{}, err
	}
	if in.FutureGoalsPerMonth != nil {
		if err := checkAmount(*in.FutureGoalsPerMonth); err != nil {
			return InsightsReport{}, err
		}
	}
	if in.PreviousSpendBudget != nil {
		if err := checkAmount(*in.PreviousSpendBudget); err != nil {
			return InsightsReport{}, err
		}
	}
	if in.PreviousGoalsPerMonth != nil {
		if err := checkAmount(*in.PreviousGoalsPerMonth); err != nil {
			return InsightsReport{}, err
		}
	}
	if len(in.CurrentSpends) > MaxSpends || len(in.PreviousSpends) > MaxSpends {
		return InsightsReport{}, ErrTooManySpends
	}
	months := in.ForecastMonths
	if months == 0 {
		months = defaultForecastMonths
	}
	if months < 1 || months > maxForecastMonths {
		return InsightsReport{}, fmt.Errorf("%w: forecastMonths %d", ErrOutOfRange, months)
	}

	curCats := map[string]Paise{}
	prevCats := map[string]Paise{}
	var curTotal, prevTotal, previousVariable Paise

	for _, s := range in.CurrentSpends {
		if err := validateInsightSpend(s); err != nil {
			return InsightsReport{}, err
		}
		if s.OutsideSpend {
			continue
		}
		curTotal += s.Amount
		cat := normalizedCategory(s.Category)
		curCats[cat] += s.Amount
	}
	for _, s := range in.PreviousSpends {
		if err := validateInsightSpend(s); err != nil {
			return InsightsReport{}, err
		}
		if s.OutsideSpend {
			continue
		}
		prevTotal += s.Amount
		previousVariable += s.Amount
		cat := normalizedCategory(s.Category)
		prevCats[cat] += s.Amount
	}
	if !InRange(curTotal) || !InRange(prevTotal) {
		return InsightsReport{}, ErrOutOfRange
	}

	totalDelta := curTotal - prevTotal
	totalChangePct, err := PercentOf(totalDelta, prevTotal)
	if err != nil {
		return InsightsReport{}, err
	}
	savingsRatePct, err := PercentOf(in.GoalsPerMonth, in.MonthlyIncome)
	if err != nil {
		return InsightsReport{}, err
	}

	categories, topCategory, err := buildCategoryTrends(curCats, prevCats, curTotal)
	if err != nil {
		return InsightsReport{}, err
	}

	recurring := detectRecurring(in.PreviousSpends, in.CurrentSpends)

	futureGoals := in.GoalsPerMonth
	if in.FutureGoalsPerMonth != nil {
		futureGoals = *in.FutureGoalsPerMonth
	}

	forecast, err := buildForecast(in.Start, futureGoals, months)
	if err != nil {
		return InsightsReport{}, err
	}

	// Compare like buckets only. This scenario assumes any unused Spend
	// joins savings and any overspend reduces contributions, down to zero.
	// An empty history cannot distinguish no spending from missing entries.
	if in.PreviousCycleComplete && previousVariable > 0 {
		paceGoals := futureGoals
		if in.PreviousGoalsPerMonth != nil {
			paceGoals = *in.PreviousGoalsPerMonth
		}
		paceSpendBudget := in.SpendBudget
		if in.PreviousSpendBudget != nil {
			paceSpendBudget = *in.PreviousSpendBudget
		}
		monthly := max(Paise(0), paceGoals+paceSpendBudget-previousVariable)
		for i := range forecast {
			projected := monthly * Paise(i+1)
			if !InRange(projected) {
				return InsightsReport{}, ErrOutOfRange
			}
			forecast[i].AtPreviousPace = &projected
		}
	}

	goals := []GoalDate{}
	if len(in.Goals) > 0 && !in.Start.IsZero() {
		schedule := in.GoalSchedule
		if len(schedule) == 0 {
			schedule = []Segment{{From: in.Start, Amount: in.GoalsPerMonth}}
		}
		goals, err = SimulateGoals(in.Start, schedule, in.Goals)
		if err != nil {
			return InsightsReport{}, err
		}
	}

	return InsightsReport{
		CurrentTotal:   curTotal,
		PreviousTotal:  prevTotal,
		TotalDelta:     totalDelta,
		TotalChangePct: totalChangePct,
		SavingsRatePct: savingsRatePct,
		TopCategory:    topCategory,
		Categories:     categories,
		Recurring:      recurring,
		Forecast:       forecast,
		Goals:          goals,
	}, nil
}

func validateInsightSpend(s InsightsSpend) error {
	if err := checkAmount(s.Amount); err != nil {
		return err
	}
	if s.Amount == 0 {
		return ErrZeroSpend
	}
	return nil
}

func normalizedCategory(c string) string {
	trimmed := strings.TrimSpace(strings.ToLower(c))
	if trimmed == "" {
		return "other"
	}
	return trimmed
}

func buildCategoryTrends(curCats, prevCats map[string]Paise, curTotal Paise) ([]CategoryTrend, string, error) {
	seen := map[string]struct{}{}
	names := make([]string, 0, len(curCats)+len(prevCats))
	for k := range curCats {
		seen[k] = struct{}{}
		names = append(names, k)
	}
	for k := range prevCats {
		if _, ok := seen[k]; !ok {
			names = append(names, k)
		}
	}
	sort.Strings(names)

	trends := make([]CategoryTrend, 0, len(names))
	for _, k := range names {
		cur := curCats[k]
		prev := prevCats[k]
		delta := cur - prev
		share, err := PercentOf(cur, curTotal)
		if err != nil {
			return nil, "", err
		}
		change, err := PercentOf(delta, prev)
		if err != nil {
			return nil, "", err
		}
		trends = append(trends, CategoryTrend{
			Category:  k,
			Current:   cur,
			Previous:  prev,
			Delta:     delta,
			SharePct:  share,
			ChangePct: change,
		})
	}
	sort.SliceStable(trends, func(i, j int) bool {
		if trends[i].Current != trends[j].Current {
			return trends[i].Current > trends[j].Current
		}
		if trends[i].Previous != trends[j].Previous {
			return trends[i].Previous > trends[j].Previous
		}
		return trends[i].Category < trends[j].Category
	})
	top := ""
	if len(trends) > 0 && trends[0].Current > 0 {
		top = trends[0].Category
	}
	return trends, top, nil
}

type recurringKey struct {
	merchant string
	amount   Paise
}

type recurringAcc struct {
	displayName string
	days        map[string]struct{}
	lastSeenOn  string
}

func detectRecurring(prev, cur []InsightsSpend) []RecurringSpend {
	groups := map[recurringKey]*recurringAcc{}
	record := func(spends []InsightsSpend) {
		for _, s := range spends {
			rawName := strings.TrimSpace(s.Merchant)
			if rawName == "" {
				continue
			}
			norm := strings.Join(strings.Fields(strings.ToLower(rawName)), " ")
			key := recurringKey{merchant: norm, amount: s.Amount}
			acc, ok := groups[key]
			if !ok {
				acc = &recurringAcc{displayName: rawName, days: map[string]struct{}{}}
				groups[key] = acc
			}
			day := strings.TrimSpace(s.SpentOn)
			if day == "" {
				continue
			}
			acc.days[day] = struct{}{}
			if day > acc.lastSeenOn {
				acc.lastSeenOn = day
				acc.displayName = rawName
			}
		}
	}
	record(prev)
	record(cur)

	out := []RecurringSpend{}
	for k, acc := range groups {
		if len(acc.days) < 2 {
			continue
		}
		out = append(out, RecurringSpend{
			Merchant:   acc.displayName,
			Amount:     k.amount,
			Count:      len(acc.days),
			LastSeenOn: acc.lastSeenOn,
		})
	}
	sort.SliceStable(out, func(i, j int) bool {
		ti := out[i].Amount * Paise(out[i].Count)
		tj := out[j].Amount * Paise(out[j].Count)
		if ti != tj {
			return ti > tj
		}
		if out[i].Count != out[j].Count {
			return out[i].Count > out[j].Count
		}
		return strings.ToLower(out[i].Merchant) < strings.ToLower(out[j].Merchant)
	})
	if len(out) > maxRecurringInsights {
		out = out[:maxRecurringInsights]
	}
	return out
}

func buildForecast(start YearMonth, goalsPerMonth Paise, months int) ([]ForecastPoint, error) {
	if start.IsZero() {
		return []ForecastPoint{}, nil
	}
	totalHorizon := goalsPerMonth * Paise(months)
	if !InRange(totalHorizon) {
		return nil, ErrOutOfRange
	}
	pts := make([]ForecastPoint, 0, months)
	for i := 1; i <= months; i++ {
		projected := goalsPerMonth * Paise(i)
		pct, err := PercentOf(projected, totalHorizon)
		if err != nil {
			return nil, err
		}
		pts = append(pts, ForecastPoint{
			Month:            start.AddMonths(i),
			ProjectedSavings: projected,
			ProgressPct:      pct,
		})
	}
	return pts, nil
}
