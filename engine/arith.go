package engine

import (
	"errors"
	"math/big"
)

// ErrOverflow means an intermediate result does not fit in int64. Inputs
// within ±MaxAmount never trigger it; it guards against programming errors.
var ErrOverflow = errors.New("engine: arithmetic overflow")

// mulDivFloor returns floor(x × num ÷ den) exactly, using big integers so the
// product cannot overflow. x and num must be non-negative and den positive.
func mulDivFloor(x Paise, num, den int64) (Paise, error) {
	if x < 0 || num < 0 || den <= 0 {
		return 0, errors.New("engine: mulDivFloor needs x, num >= 0 and den > 0")
	}
	var r big.Int
	r.Mul(big.NewInt(int64(x)), big.NewInt(num))
	r.Quo(&r, big.NewInt(den)) // non-negative operands: truncation == floor
	if !r.IsInt64() {
		return 0, ErrOverflow
	}
	return Paise(r.Int64()), nil
}

// ceilDiv returns ceil(x ÷ d) for x >= 0 and d > 0.
func ceilDiv(x Paise, d int64) Paise {
	q := x / Paise(d)
	if x%Paise(d) != 0 {
		q++
	}
	return q
}

// ceilToTenRupees rounds p up to the next multiple of ₹10 (ADR-0003 §2).
func ceilToTenRupees(p Paise) Paise {
	const ten = 10 * PaisePerRupee
	if r := p % ten; r != 0 {
		p += ten - r
	}
	return p
}
