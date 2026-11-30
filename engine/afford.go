package engine

// Verdict is the afford-check answer (FR-54).
type Verdict string

// Verdicts.
const (
	VerdictOK     Verdict = "ok"
	VerdictTight  Verdict = "tight"
	VerdictNotNow Verdict = "not_now"
)

// AffordResult is the afford check with the numbers the answer shows.
type AffordResult struct {
	Verdict        Verdict `json:"verdict"`
	SpendLeftAfter Paise   `json:"spendLeftAfter"`
	DailyBefore    Paise   `json:"dailyBefore"`
	DailyAfter     Paise   `json:"dailyAfter"`
}

// AffordCheck answers "Can I afford ₹price?" from Spend left (ADR-0003 §7):
// Not now if the price is more than Spend left; Tight if daily safe to spend
// afterwards falls below floor; otherwise OK.
func AffordCheck(price, spendLeft Paise, daysLeft int, floor Paise) (AffordResult, error) {
	if err := checkAmount(price); err != nil {
		return AffordResult{}, err
	}
	if err := checkAmount(floor); err != nil {
		return AffordResult{}, err
	}
	if !InRange(spendLeft) {
		return AffordResult{}, ErrOutOfRange
	}
	before, err := DailySafe(spendLeft, daysLeft)
	if err != nil {
		return AffordResult{}, err
	}
	res := AffordResult{SpendLeftAfter: spendLeft - price, DailyBefore: before}
	if res.DailyAfter, err = DailySafe(res.SpendLeftAfter, daysLeft); err != nil {
		return AffordResult{}, err
	}
	switch {
	case price > spendLeft:
		res.Verdict = VerdictNotNow
	case res.DailyAfter < floor:
		res.Verdict = VerdictTight
	default:
		res.Verdict = VerdictOK
	}
	return res, nil
}
