package postgres

import (
	"context"
	"errors"
	"net"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/puddle/v2"
)

// ErrUnavailable preserves the retry classification without retaining driver
// errors, which can contain submitted values and connection details.
var ErrUnavailable = errors.New("postgres: unavailable")

// IsUnavailable keeps repository and HTTP classifications consistent.
func IsUnavailable(err error) bool {
	var connect *pgconn.ConnectError
	var network *net.OpError
	var pg *pgconn.PgError
	if errors.Is(err, ErrUnavailable) || errors.Is(err, context.DeadlineExceeded) ||
		errors.Is(err, puddle.ErrClosedPool) || errors.As(err, &connect) || errors.As(err, &network) {
		return true
	}
	if !errors.As(err, &pg) || pg == nil {
		return false
	}
	return strings.HasPrefix(pg.Code, "08") || strings.HasPrefix(pg.Code, "53") ||
		pg.Code == "57P01" || pg.Code == "57P02" || pg.Code == "57P03"
}
