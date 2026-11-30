package engine

// Paise is an amount of money in paise (1 rupee = 100 paise).
type Paise int64

// PaisePerRupee is the number of paise in one rupee.
const PaisePerRupee Paise = 100

// Rupees returns n whole rupees as Paise.
func Rupees(n int64) Paise {
	return Paise(n) * PaisePerRupee
}

// FloorRupee rounds p down to a whole rupee (towards negative infinity), as
// required for bucket and daily amounts (FR-24, ADR-0003 §2).
func FloorRupee(p Paise) Paise {
	r := p % PaisePerRupee
	if r < 0 {
		r += PaisePerRupee
	}
	return p - r
}
