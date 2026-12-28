# FASTY MongoDB integration tests

These tests use a separate MongoDB database and never read `MONGODB_URI`.
They also do not start Express, run `src/index.js`, or execute the normal
MongoDB seed-upsert process.

## Dedicated database

Create a new, isolated MongoDB database named exactly one of:

- `fasty_integration_test`
- `fasty-integration-test`

For Atlas, use a test-only database user and allow access only from the
required test runner network. Do not reuse production or staging credentials.
The database name must be present in the URI path.

Set the URI in the current PowerShell session without committing it:

```powershell
$env:MONGODB_TEST_URI = "<dedicated-test-only-mongodb-uri>"
```

The URI is rejected unless its database name is one of the two approved names.
If `MONGODB_TEST_URI` is absent, the suite fails; it never falls back to
`MONGODB_URI`.

## Run

From the repository root:

```powershell
npm run test:mongodb
```

Or from `server/`:

```powershell
npm run test:mongodb
```

## Cleanup and safety

The smoke test writes only to `integration_test_records`. Each run uses a
random run identifier and cleanup deletes only records bearing that identifier.
It never drops collections, deletes the database, or removes records from
business collections. The test database must still be dedicated and disposable.

The helper creates missing schema indexes without dropping existing indexes and
then verifies the required unique indexes for customer email, product barcode,
order number, active pickup PIN, bag IDs, and bag QR references. Payment
references have no unique index in the current `Order` model and are reported
as not applicable rather than changing production schema behavior in Phase 1.

Do not run the normal application startup against this URI. The normal startup
executes MongoDB seed upserts and is intentionally not part of integration
test setup.
