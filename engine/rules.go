package engine

import (
	"errors"
	"fmt"
)

// BasisPoints expresses a share of "to plan": 1% = 100 bp, a full split is
// 10,000 bp (ADR-0003 §1).
type BasisPoints int64

// FullSplit is the basis-point total every rule must reach (FR-22).
const FullSplit BasisPoints = 10_000

// Kind says what a bucket's money is for. Only invest and save kinds can count
// toward goals (srs.md §4.5).
type Kind string

// Bucket kinds.
const (
	KindSpend  Kind = "spend"
	KindInvest Kind = "invest"
	KindSave   Kind = "save"
)

// Valid reports whether k is a known kind.
func (k Kind) Valid() bool {
	return k == KindSpend || k == KindInvest || k == KindSave
}

// CountsTowardGoals reports whether money in a bucket of this kind fills
// goals. Invest counts only when investCounts is set (D-3, config flag).
func (k Kind) CountsTowardGoals(investCounts bool) bool {
	return k == KindSave || (k == KindInvest && investCounts)
}

// RuleID names a rule family (matches plan_versions.rule).
type RuleID string

// Rule IDs.
const (
	Rule50  RuleID = "r50"
	Rule75  RuleID = "r75"
	Rule80  RuleID = "r80"
	RuleJar RuleID = "jars"
	RuleCus RuleID = "custom"
	RuleZB  RuleID = "zero"
)

// BucketSpec is one part of a percentage rule.
type BucketSpec struct {
	Name string      `json:"name"`
	Kind Kind        `json:"kind"`
	BP   BasisPoints `json:"bp"`
}

// Rule splits "to plan" into buckets, either by basis points (Buckets) or,
// for a custom split made by a goal check, by exact amounts (Amounts).
type Rule struct {
	ID      RuleID       `json:"id"`
	Buckets []BucketSpec `json:"buckets,omitempty"`
	Amounts *AmountSplit `json:"amounts,omitempty"`
}

// AmountSplit fixes Invest and Save as exact monthly amounts; Spend gets the
// rest of "to plan" (ADR-0003 §4). A different income (FR-39) therefore only
// changes Spend, which keeps the goal commitment intact.
type AmountSplit struct {
	Invest Paise `json:"invest"`
	Save   Paise `json:"save"`
}

// CustomAmounts returns an exact-amount Spend · Invest · Save rule.
func CustomAmounts(invest, save Paise) Rule {
	return Rule{ID: RuleCus, Amounts: &AmountSplit{Invest: invest, Save: save}}
}

// ErrSplitTotal is returned when a rule's parts do not add up to 100% (FR-22).
var ErrSplitTotal = errors.New("engine: split parts must total 100%")

// Validate checks that the rule is well formed and totals exactly 100%.
func (r Rule) Validate() error {
	if r.ID == RuleZB {
		return errors.New("engine: zero-based plans use ZeroBased, not a percentage rule")
	}
	if r.Amounts != nil {
		if len(r.Buckets) > 0 {
			return errors.New("engine: a rule has either buckets or amounts, not both")
		}
		if err := checkAmount(r.Amounts.Invest); err != nil {
			return fmt.Errorf("invest: %w", err)
		}
		if err := checkAmount(r.Amounts.Save); err != nil {
			return fmt.Errorf("save: %w", err)
		}
		return nil
	}
	if len(r.Buckets) == 0 {
		return errors.New("engine: rule has no buckets")
	}
	var total BasisPoints
	for _, b := range r.Buckets {
		if b.Name == "" || !b.Kind.Valid() {
			return fmt.Errorf("engine: bucket %q has an invalid name or kind %q", b.Name, b.Kind)
		}
		if b.BP < 0 || b.BP > FullSplit {
			return fmt.Errorf("engine: bucket %q share %d bp is out of range", b.Name, b.BP)
		}
		total += b.BP
	}
	if total != FullSplit {
		return fmt.Errorf("%w (got %d.%02d%%)", ErrSplitTotal, total/100, total%100)
	}
	return nil
}

// KindBP returns the rule's basis points summed per kind. It is zero for an
// exact-amount rule; use kindShares for arithmetic that must handle both.
func (r Rule) KindBP() (spend, invest, save BasisPoints) {
	for _, b := range r.Buckets {
		switch b.Kind {
		case KindSpend:
			spend += b.BP
		case KindInvest:
			invest += b.BP
		case KindSave:
			save += b.BP
		}
	}
	return spend, invest, save
}

// Custom returns a Spend · Invest · Save rule with the given shares.
func Custom(spend, invest, save BasisPoints) Rule {
	return Rule{ID: RuleCus, Buckets: []BucketSpec{
		{Name: "Spend", Kind: KindSpend, BP: spend},
		{Name: "Invest", Kind: KindInvest, BP: invest},
		{Name: "Save", Kind: KindSave, BP: save},
	}}
}

// Preset rules (FR-19). Bucket kinds per srs.md §4.5 (decision Q-A). Each
// call returns a fresh value, so callers can never change a preset.

// Rule503020 is 50·30·20: Needs (spend) · Wants (spend) · Savings (save).
func Rule503020() Rule {
	return Rule{ID: Rule50, Buckets: []BucketSpec{
		{Name: "Needs", Kind: KindSpend, BP: 5000},
		{Name: "Wants", Kind: KindSpend, BP: 3000},
		{Name: "Savings", Kind: KindSave, BP: 2000},
	}}
}

// Rule751510 is 75·15·10: Spend · Invest · Save.
func Rule751510() Rule {
	r := Custom(7500, 1500, 1000)
	r.ID = Rule75
	return r
}

// Rule8020 is 80·20: Spend · Save.
func Rule8020() Rule {
	return Rule{ID: Rule80, Buckets: []BucketSpec{
		{Name: "Spend", Kind: KindSpend, BP: 8000},
		{Name: "Save", Kind: KindSave, BP: 2000},
	}}
}

// RuleSixJars is 6 Jars 55·10·10·10·10·5.
func RuleSixJars() Rule {
	return Rule{ID: RuleJar, Buckets: []BucketSpec{
		{Name: "Necessities", Kind: KindSpend, BP: 5500},
		{Name: "Play", Kind: KindSpend, BP: 1000},
		{Name: "Education", Kind: KindSpend, BP: 1000},
		{Name: "Long-term savings", Kind: KindSave, BP: 1000},
		{Name: "Financial freedom", Kind: KindInvest, BP: 1000},
		{Name: "Give", Kind: KindSpend, BP: 500},
	}}
}

// Custom701515 is the Custom preset 70·15·15.
func Custom701515() Rule { return Custom(7000, 1500, 1500) }

// Custom602020 is the Custom preset 60·20·20.
func Custom602020() Rule { return Custom(6000, 2000, 2000) }

// StandardRules returns the preset rules in display order.
func StandardRules() []Rule {
	return []Rule{Rule503020(), Rule751510(), Rule8020(), RuleSixJars(), Custom701515(), Custom602020()}
}
