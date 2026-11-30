package engine

import (
	"testing"
	"testing/quick"
)

func TestRupees(t *testing.T) {
	if got, want := Rupees(27000), Paise(2_700_000); got != want {
		t.Fatalf("Rupees(27000) = %d, want %d", got, want)
	}
}

func TestFloorRupee(t *testing.T) {
	tests := []struct {
		name string
		in   Paise
		want Paise
	}{
		{"zero", 0, 0},
		{"whole rupee unchanged", Rupees(675), Rupees(675)},
		{"drops paise", 95_806, 95_800}, // ₹958.06 → ₹958 (FR-48 fixture)
		{"just under a rupee", 99, 0},
		{"negative rounds down", -1, -100},
		{"negative whole unchanged", -Rupees(5), -Rupees(5)},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := FloorRupee(tt.in); got != tt.want {
				t.Fatalf("FloorRupee(%d) = %d, want %d", tt.in, got, tt.want)
			}
		})
	}
}

func TestInRange(t *testing.T) {
	for _, p := range []Paise{0, MaxAmount, -MaxAmount, Rupees(45_000)} {
		if !InRange(p) {
			t.Errorf("InRange(%d) = false, want true", p)
		}
	}
	for _, p := range []Paise{MaxAmount + 1, -MaxAmount - 1} {
		if InRange(p) {
			t.Errorf("InRange(%d) = true, want false", p)
		}
	}
}

func TestFloorRupeeAtRangeEdges(t *testing.T) {
	if got := FloorRupee(-MaxAmount + 1); got != -MaxAmount {
		t.Fatalf("FloorRupee(-MaxAmount+1) = %d, want %d", got, -MaxAmount)
	}
	if got := FloorRupee(MaxAmount); got != MaxAmount {
		t.Fatalf("FloorRupee(MaxAmount) = %d, want %d", got, MaxAmount)
	}
}

func TestFloorRupeeProperties(t *testing.T) {
	prop := func(v int64) bool {
		p := Paise(v) % (MaxAmount + 1) // map into the supported range
		f := FloorRupee(p)
		return f%PaisePerRupee == 0 && f <= p && p-f < PaisePerRupee
	}
	if err := quick.Check(prop, nil); err != nil {
		t.Fatal(err)
	}
}

func FuzzFloorRupee(f *testing.F) {
	for _, seed := range []int64{0, 1, -1, 99, 100, 95_806, -95_806, int64(MaxAmount), -int64(MaxAmount)} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, v int64) {
		p := Paise(v)
		if !InRange(p) {
			t.Skip("outside the supported range")
		}
		got := FloorRupee(p)
		if got%PaisePerRupee != 0 || got > p || p-got >= PaisePerRupee {
			t.Fatalf("FloorRupee(%d) = %d breaks the floor invariant", p, got)
		}
	})
}
