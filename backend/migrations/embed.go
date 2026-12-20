// Package migrations embeds sequential PostgreSQL schema migration files.
package migrations

import "embed"

// FS holds all embedded SQL migration files.
// Production schema files (starting with 0001_identity.sql) are added in B03.3+.
//
//go:embed *
var FS embed.FS
