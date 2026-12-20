# PayPlan PostgreSQL Migrations

Forward-only SQL migrations embedded into the backend binary (`go:embed`).

- **Naming:** `NNNN_snake_case.sql` (zero-padded 4-digit version, lowercase ASCII, e.g. `0001_identity.sql`).
- **Ordering:** Executed strictly in ascending numeric `NNNN` order.
- **Immutability:** Applied migrations must never be modified; fix issues with a new `NNNN+1` migration.
- **Transactions:** Every migration runs inside a transaction by default. Add `-- +migrate no-transaction` as the first line only when PostgreSQL requires non-transactional execution (e.g., `CREATE INDEX CONCURRENTLY`).
