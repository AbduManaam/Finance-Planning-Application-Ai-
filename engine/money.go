package engine

// Paise is an amount of money in paise (1 rupee = 100 paise).
type Paise int64

// PaisePerRupee is the number of paise in one rupee.
const PaisePerRupee Paise = 100

// MaxAmount is the largest absolute amount the engine accepts:
// ₹10 lakh crore (10^15 paise). It is far above any personal plan and far
// below int64 limits, so sums of a few thousand amounts can never overflow.
// Engine entry points must reject inputs outside ±MaxAmount (ADR-0003 §1).
const MaxAmount Paise = 1_000_000_000_000_000

// InRange reports whether p is within ±MaxAmount.
func InRange(p Paise) bool {
	return p >= -MaxAmount && p <= MaxAmount
}

// Rupees returns n whole rupees as Paise. n must be within ±MaxAmount/100.
func Rupees(n int64) Paise {
	return Paise(n) * PaisePerRupee
}

// FloorRupee rounds p down to a whole rupee (towards negative infinity), as
// required for bucket and daily amounts (FR-24, ADR-0003 §2). p must satisfy
// InRange.
func FloorRupee(p Paise) Paise {
	r := p % PaisePerRupee
	if r < 0 {
		r += PaisePerRupee
	}
	return p - r
}
