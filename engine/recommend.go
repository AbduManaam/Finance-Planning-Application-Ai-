package engine

// Occupation is the onboarding answer used only to suggest a rule (FR-6).
type Occupation string

// Occupations offered in onboarding.
const (
	OccStudent    Occupation = "student"
	OccFirstJob   Occupation = "first_job"
	OccSalaried   Occupation = "salaried"
	OccFreelancer Occupation = "freelancer"
	OccFamily     Occupation = "family"
	OccRetired    Occupation = "retired"
	OccOther      Occupation = "other"
)

// Recommend suggests one rule ID for an income without locking the others
// (FR-21). Irregular income gets Zero-based (each payment gets jobs when it
// arrives); otherwise the suggestion follows the occupation. The mapping was
// confirmed by the founder on 2026-11-30 (srs.md FR-21) and can move to server
// config later.
func Recommend(occ Occupation, irregularIncome bool) RuleID {
	if irregularIncome {
		return RuleZB
	}
	switch occ {
	case OccStudent, OccRetired:
		return Rule80 // two simple buckets
	case OccFamily:
		return Rule50 // needs and wants kept apart
	default:
		return Rule75 // first job, salaried, freelancer with a salary, other
	}
}
