// Package mobile is the gomobile bridge to the money engine. gomobile can only
// export simple types, so the Android app calls one function with a method
// name and a JSON request and always gets a JSON envelope back:
//
//	{"result": {...}}                                  on success
//	{"error": {"code": "...", "message": "...", ...}}  on failure
//
// Money is integer paise; dates are "YYYY-MM-DD" and months "YYYY-MM".
package mobile

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"

	"payplan/engine"
)

// ContractVersion changes whenever a request or response shape changes, so
// the app can refuse an engine it does not understand.
const ContractVersion = 1

// Version returns the bridge contract version.
func Version() int { return ContractVersion }

// Call runs one engine method. It never panics and never returns a Go error:
// every failure is an {"error": ...} envelope.
func Call(method, request string) (response string) {
	defer func() {
		if r := recover(); r != nil {
			response = encodeError(errorBody{Code: "internal", Message: fmt.Sprint(r)})
		}
	}()
	h, ok := handlers[method]
	if !ok {
		return encodeError(errorBody{Code: "unknown_method", Message: fmt.Sprintf("unknown method %q", method)})
	}
	result, err := h(request)
	if err != nil {
		return encodeError(classify(err))
	}
	b, err := json.Marshal(map[string]any{"result": result})
	if err != nil {
		return encodeError(errorBody{Code: "internal", Message: err.Error()})
	}
	return string(b)
}

type errorBody struct {
	Code      string        `json:"code"`
	Message   string        `json:"message"`
	Shortfall *engine.Paise `json:"shortfall,omitempty"`
	Left      *engine.Paise `json:"left,omitempty"`
}

func encodeError(e errorBody) string {
	b, err := json.Marshal(map[string]errorBody{"error": e})
	if err != nil { // cannot happen for this struct
		return `{"error":{"code":"internal","message":"encode error"}}`
	}
	return string(b)
}

var errBadRequest = errors.New("bad request")

func classify(err error) errorBody {
	var se *engine.ShortfallError
	var ue *engine.UnassignedError
	switch {
	case errors.As(err, &se):
		return errorBody{Code: "shortfall", Message: err.Error(), Shortfall: &se.Shortfall}
	case errors.As(err, &ue):
		return errorBody{Code: "unassigned", Message: err.Error(), Left: &ue.Left}
	case errors.Is(err, errBadRequest):
		return errorBody{Code: "invalid_request", Message: err.Error()}
	case errors.Is(err, engine.ErrSplitTotal):
		return errorBody{Code: "split_total", Message: err.Error()}
	case errors.Is(err, engine.ErrNegativeAmount):
		return errorBody{Code: "negative_amount", Message: err.Error()}
	case errors.Is(err, engine.ErrOutOfRange):
		return errorBody{Code: "out_of_range", Message: err.Error()}
	case errors.Is(err, engine.ErrNoSaveBucket):
		return errorBody{Code: "no_save_bucket", Message: err.Error()}
	case errors.Is(err, engine.ErrOutsideCycle):
		return errorBody{Code: "outside_cycle", Message: err.Error()}
	case errors.Is(err, engine.ErrZeroSpend):
		return errorBody{Code: "zero_spend", Message: err.Error()}
	case errors.Is(err, engine.ErrTooManySpends):
		return errorBody{Code: "too_many_spends", Message: err.Error()}
	case errors.Is(err, engine.ErrFundTooBig):
		return errorBody{Code: "fund_too_big", Message: err.Error()}
	case errors.Is(err, engine.ErrNoDaysLeft):
		return errorBody{Code: "no_days_left", Message: err.Error()}
	default:
		return errorBody{Code: "invalid", Message: err.Error()}
	}
}

// decode parses a request strictly: unknown fields and trailing data fail.
func decode[T any](request string) (T, error) {
	var v T
	dec := json.NewDecoder(bytes.NewReader([]byte(request)))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&v); err != nil {
		return v, fmt.Errorf("%w: %w", errBadRequest, err)
	}
	if dec.More() {
		return v, fmt.Errorf("%w: trailing data after JSON object", errBadRequest)
	}
	return v, nil
}

type handler func(request string) (any, error)

var handlers = map[string]handler{
	"standardRules": func(string) (any, error) { return engine.StandardRules(), nil },
	"recommend": func(req string) (any, error) {
		in, err := decode[struct {
			Occupation engine.Occupation `json:"occupation"`
			Irregular  bool              `json:"irregular"`
		}](req)
		if err != nil {
			return nil, err
		}
		return map[string]engine.RuleID{"rule": engine.Recommend(in.Occupation, in.Irregular)}, nil
	},
	"plannableIncome": func(req string) (any, error) {
		in, err := decode[struct {
			Incomes []engine.Income `json:"incomes"`
		}](req)
		if err != nil {
			return nil, err
		}
		total, err := engine.PlannableIncome(in.Incomes)
		if err != nil {
			return nil, err
		}
		return map[string]engine.Paise{"income": total}, nil
	},
	"ruleSummary": func(req string) (any, error) {
		in, err := decode[engine.RuleSummaryInput](req)
		if err != nil {
			return nil, err
		}
		return engine.SummarizeRule(in)
	},
	"toPlan": func(req string) (any, error) {
		in, err := decode[struct {
			Income engine.Paise       `json:"income"`
			Costs  []engine.FixedCost `json:"costs"`
		}](req)
		if err != nil {
			return nil, err
		}
		fixed, err := engine.MonthlyFixed(in.Costs)
		if err != nil {
			return nil, err
		}
		toPlan, err := engine.ToPlan(in.Income, in.Costs)
		if err != nil {
			return nil, err
		}
		ef, err := engine.EmergencyFundTarget(fixed)
		if err != nil {
			return nil, err
		}
		return map[string]engine.Paise{"monthlyFixed": fixed, "toPlan": toPlan, "emergencyFund": ef}, nil
	},
	"split": func(req string) (any, error) {
		in, err := decode[struct {
			ToPlan engine.Paise `json:"toPlan"`
			Rule   engine.Rule  `json:"rule"`
		}](req)
		if err != nil {
			return nil, err
		}
		a, err := engine.Split(in.ToPlan, in.Rule)
		if err != nil {
			return nil, err
		}
		return map[string]any{"buckets": a, "totals": engine.Totals(a)}, nil
	},
	"zeroBased": func(req string) (any, error) {
		in, err := decode[struct {
			Amount engine.Paise `json:"amount"`
			Jobs   []engine.Job `json:"jobs"`
		}](req)
		if err != nil {
			return nil, err
		}
		a, err := engine.ZeroBased(in.Amount, in.Jobs)
		if err != nil {
			return nil, err
		}
		return map[string]any{"buckets": a, "totals": engine.Totals(a)}, nil
	},
	"cycle": func(req string) (any, error) {
		in, err := decode[struct {
			Scheduled engine.Date  `json:"scheduled"`
			Start     engine.Date  `json:"start"`
			PayDay    int          `json:"payDay"`
			Today     *engine.Date `json:"today"`
		}](req)
		if err != nil {
			return nil, err
		}
		c, err := engine.NewCycle(in.Scheduled, in.Start, in.PayDay)
		if err != nil {
			return nil, err
		}
		out := map[string]any{"cycle": c, "days": c.Days()}
		if in.Today != nil {
			left, err := c.DaysLeft(*in.Today)
			if err != nil {
				return nil, err
			}
			out["daysLeft"] = left
		}
		return out, nil
	},
	"salaryCredit": func(req string) (any, error) {
		in, err := decode[struct {
			Scheduled engine.Date `json:"scheduled"`
			Date      engine.Date `json:"date"`
		}](req)
		if err != nil {
			return nil, err
		}
		return map[string]engine.CreditTiming{"timing": engine.ClassifySalaryCredit(in.Scheduled, in.Date)}, nil
	},
	"periods": func(req string) (any, error) {
		in, err := decode[struct {
			Amount engine.Paise `json:"amount"`
			Days   int          `json:"days"`
		}](req)
		if err != nil {
			return nil, err
		}
		return engine.Periods(in.Amount, in.Days)
	},
	"dailySafe": func(req string) (any, error) {
		in, err := decode[struct {
			SpendLeft engine.Paise `json:"spendLeft"`
			DaysLeft  int          `json:"daysLeft"`
		}](req)
		if err != nil {
			return nil, err
		}
		d, err := engine.DailySafe(in.SpendLeft, in.DaysLeft)
		if err != nil {
			return nil, err
		}
		return map[string]engine.Paise{"daily": d}, nil
	},
	"spendStatus": func(req string) (any, error) {
		in, err := decode[struct {
			Budget   engine.Paise   `json:"budget"`
			Spends   []engine.Paise `json:"spends"`
			DaysLeft int            `json:"daysLeft"`
		}](req)
		if err != nil {
			return nil, err
		}
		return engine.Status(in.Budget, in.Spends, in.DaysLeft)
	},
	"firstCycleBudget": func(req string) (any, error) {
		in, err := decode[struct {
			Amount      engine.Paise `json:"amount"`
			DaysLeft    int          `json:"daysLeft"`
			DaysInCycle int          `json:"daysInCycle"`
		}](req)
		if err != nil {
			return nil, err
		}
		b, err := engine.FirstCycleBudget(in.Amount, in.DaysLeft, in.DaysInCycle)
		if err != nil {
			return nil, err
		}
		return map[string]engine.Paise{"budget": b}, nil
	},
	"byCategory": func(req string) (any, error) {
		in, err := decode[struct {
			Items []engine.Tagged `json:"items"`
		}](req)
		if err != nil {
			return nil, err
		}
		t, err := engine.ByCategory(in.Items)
		if err != nil {
			return nil, err
		}
		return map[string][]engine.CategoryTotal{"totals": t}, nil
	},
	"percentOf": func(req string) (any, error) {
		in, err := decode[struct {
			Part  engine.Paise `json:"part"`
			Whole engine.Paise `json:"whole"`
		}](req)
		if err != nil {
			return nil, err
		}
		p, err := engine.PercentOf(in.Part, in.Whole)
		if err != nil {
			return nil, err
		}
		return map[string]int{"percent": p}, nil
	},
	"sum": func(req string) (any, error) {
		in, err := decode[struct {
			Amounts []engine.Paise `json:"amounts"`
		}](req)
		if err != nil {
			return nil, err
		}
		t, err := engine.Sum(in.Amounts)
		if err != nil {
			return nil, err
		}
		return map[string]engine.Paise{"total": t}, nil
	},
	"replan": func(req string) (any, error) {
		in, err := decode[engine.ReplanInput](req)
		if err != nil {
			return nil, err
		}
		return engine.Replan(in)
	},
	"simulateGoals": func(req string) (any, error) {
		in, err := decode[struct {
			Start    engine.YearMonth `json:"start"`
			Schedule []engine.Segment `json:"schedule"`
			Goals    []engine.Goal    `json:"goals"`
		}](req)
		if err != nil {
			return nil, err
		}
		d, err := engine.SimulateGoals(in.Start, in.Schedule, in.Goals)
		if err != nil {
			return nil, err
		}
		return map[string]any{"goals": d}, nil
	},
	"simulateGoalsBreakdown": func(req string) (any, error) {
		in, err := decode[engine.GoalSimulationInput](req)
		if err != nil {
			return nil, err
		}
		return engine.SimulateGoalsBreakdown(in)
	},
	"checkGoalDate": func(req string) (any, error) {
		in, err := decode[engine.GoalCheckInput](req)
		if err != nil {
			return nil, err
		}
		return engine.CheckGoalDate(in)
	},
	"fundPurchase": func(req string) (any, error) {
		in, err := decode[struct {
			Price         engine.Paise     `json:"price"`
			Months        int              `json:"months"`
			GoalsPerMonth engine.Paise     `json:"goalsPerMonth"`
			Start         engine.YearMonth `json:"start"`
		}](req)
		if err != nil {
			return nil, err
		}
		return engine.FundPurchase(in.Price, in.Months, in.GoalsPerMonth, in.Start)
	},
	"afford": func(req string) (any, error) {
		in, err := decode[struct {
			Price     engine.Paise `json:"price"`
			SpendLeft engine.Paise `json:"spendLeft"`
			DaysLeft  int          `json:"daysLeft"`
			Floor     engine.Paise `json:"floor"`
		}](req)
		if err != nil {
			return nil, err
		}
		return engine.AffordCheck(in.Price, in.SpendLeft, in.DaysLeft, in.Floor)
	},
	"rollover": func(req string) (any, error) {
		in, err := decode[struct {
			Unspent engine.Paise          `json:"unspent"`
			To      engine.RolloverTarget `json:"to"`
		}](req)
		if err != nil {
			return nil, err
		}
		return engine.MonthEndRollover(in.Unspent, in.To)
	},
	"cycleIncome": func(req string) (any, error) {
		in, err := decode[engine.CycleIncomeInput](req)
		if err != nil {
			return nil, err
		}
		return engine.ResolveCycleIncome(in)
	},
	"insights": func(req string) (any, error) {
		in, err := decode[engine.InsightsInput](req)
		if err != nil {
			return nil, err
		}
		return engine.ComputeInsights(in)
	},
	"fundedCycleStatus": func(req string) (any, error) {
		in, err := decode[engine.FundedCycleInput](req)
		if err != nil {
			return nil, err
		}
		return engine.FundedSpendStatus(in)
	},
}
