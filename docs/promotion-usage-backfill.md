# Promotion usage-count backfill

`server/scripts/backfillPromotionUsageCount.js` recalculates each promotion's
`usageCount` from non-cancelled orders. It is a maintenance migration; it does
not run as part of application startup.

## Safe default: read-only dry run

The package command is a dry run by default. With `DB_MODE=mongodb` and the
intended connection configured in your local environment, run:

```sh
npm --prefix server run backfill:promotion-usage
```

The script connects to read promotions and matching orders, then reports the
actual connected database name and how many promotion documents would be
updated. It does not update promotion documents. It never prints the MongoDB
URI or credentials.

## Explicitly apply to a confirmed database

Review the dry-run database name first. To write, pass both `--apply` and an
exact database-name confirmation matching the name reported by the connected
MongoDB server:

```sh
npm --prefix server run backfill:promotion-usage:apply -- --confirm-database=fasty_database_name
```

The command fails closed if confirmation is missing, empty, or does not match
the actual connected database. A mismatched confirmation is checked before
promotions or orders are read. The apply runs in a MongoDB transaction; if the
server does not support transactions or transaction execution/commit fails, the
transaction is aborted and the script reports migration failure. The URI's
database path is not accepted as proof of the target: the actual connected
database name is checked.

If the transaction commits but session/connection cleanup then fails, the
script preserves the successful migration result and writes a sanitized cleanup
warning to stderr. That warning does not mean the migration was rolled back or
uncommitted; the promotion updates remain committed. Cleanup failure does not
trigger an automatic rerun of the migration.

Only run this after reviewing the target and dry-run output. Do not put a URI,
password, or other credential in command-line arguments. No migration is
performed by running the automated tests.
