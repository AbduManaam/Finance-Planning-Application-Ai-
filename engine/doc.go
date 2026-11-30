// Package engine is PayPlan's money engine: the single source of every number
// the app shows.
//
// Rules (ADR-0003):
//   - All money is int64 paise ([Paise]); no floating point anywhere.
//   - The package is pure and deterministic: no I/O, no clock, no randomness.
//     Dates and "today" are always inputs.
//   - Bucket and daily amounts are floored to the rupee; leftovers go to Save.
//
// The same package is compiled for Android with gomobile and imported by the
// backend, so the phone and the server always agree.
package engine
