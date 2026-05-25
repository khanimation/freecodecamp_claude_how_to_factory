# Operator Guide — Invoice Reminder Emails

Everything an operator needs to deploy, configure, and monitor the automated
7-day reminder system.

---

## Prerequisites

| Requirement | Notes |
|---|---|
| PostgreSQL ≥ 13 | `TIMESTAMPTZ` and `UPDATE … RETURNING` are standard SQL; any modern Postgres works |
| SendGrid account | Free tier is fine for low volume (≤ 100 req/s) |
| Verified sender identity | `FROM_EMAIL` must be verified in SendGrid before any mail is sent |
| SendGrid Dynamic Template | Create one in the dashboard; paste its `d-xxx…` ID into env |

---

## Environment variables

All required. The app exits at startup if `SENDGRID_API_KEY` is missing.

```
DATABASE_URL                   postgresql://user:pass@host:5432/invoice_db
SENDGRID_API_KEY               SG.xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
SENDGRID_TEMPLATE_REMINDER     d-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
FROM_EMAIL                     billing@yourdomain.com
FROM_NAME                      Billing Team          (optional, default: "Billing Team")
PORT                           3000                  (optional)
```

**`SENDGRID_TEMPLATE_REMINDER`** — the placeholder default in the repo is
`d-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`. If the variable is left unset or set to
that placeholder, every send will fail. The app logs a clear error in that case,
but does not exit — monitor your logs for `Failed to send reminder`.

---

## Database migration

Run once after deploying the new code:

```bash
# Using Prisma migrations (recommended)
npx prisma migrate deploy

# Or apply the raw SQL directly
psql $DATABASE_URL -f prisma/migrations/20260525000000_add_next_reminder_at/migration.sql
```

The migration:
1. Adds a nullable `next_reminder_at TIMESTAMPTZ` column to `invoices`.
2. Backfills `created_at + 7 days` for any existing `unpaid` invoices so they
   enter the reminder queue immediately.
3. Creates a composite index on `(status, next_reminder_at)` for fast poller
   queries.

**Safe to run on a live database.** The `ALTER TABLE` adds a nullable column
(no table rewrite on Postgres ≥ 11) and the backfill `UPDATE` is a single
transaction. No downtime required.

---

## How the poller works

A `node-cron` job fires **every 5 minutes** inside the same Node process as the
API server. Each tick:

1. `SELECT` invoices where `status = 'unpaid'` AND `next_reminder_at <= NOW()`.
2. For each row, issue an atomic `UPDATE … WHERE next_reminder_at IS NOT NULL RETURNING id`.
   Only the instance that wins this race proceeds; others skip silently.
3. Re-fetch the invoice to catch status changes (e.g. paid between step 1 and 2).
4. Call the SendGrid API.
5. On **success** — write a row to `reminder_logs`. `next_reminder_at` is already
   `NULL` from step 2.
6. On **failure** — restore `next_reminder_at` to the current timestamp so the
   next tick retries. The error is logged but does not abort other invoices in
   the same batch.

### Running multiple instances

The atomic `UPDATE … RETURNING` pattern is safe under horizontal scaling — two
pods processing the same invoice will race, and exactly one will win. No
additional locking or queue infrastructure is required at current volumes.

---

## SendGrid Dynamic Template variables

The template receives these dynamic data fields:

| Variable | Example value |
|---|---|
| `customer_name` | `Alice Johnson` |
| `amount` | `$1,500.00` |
| `due_date` | `2026-05-23` |
| `invoice_id` | `a3f9c...` (UUID) |

Wire these up in your SendGrid template editor using `{{customer_name}}` etc.

---

## Monitoring checklist

- **Log line to watch for**: `Failed to send reminder for invoice <id>` — indicates
  a SendGrid error. Check API key validity and template ID.
- **`next_reminder_at` stuck non-null**: if an invoice stays in the queue across
  many ticks without a log entry, the send is failing silently. Query:
  ```sql
  SELECT id, customer_email, next_reminder_at
  FROM invoices
  WHERE status = 'unpaid'
    AND next_reminder_at < NOW() - INTERVAL '1 hour';
  ```
- **`reminder_logs`** is the audit trail. One row per successfully sent reminder.
  No row means no email was sent for that invoice.

---

## Known limitations and future work

| Limitation | Impact | Suggested fix |
|---|---|---|
| One reminder per invoice | No day-14 / day-21 follow-ups | Add a `reminder_count` column; set `next_reminder_at` to `+7d` again after each send up to a configured maximum |
| No per-tenant reminder timing | All invoices use the same 7-day offset | Add a `reminder_offset_days` column to a tenants table and join on insert |
| SendGrid rate limit on bulk import | Free tier: 100 req/s — large batches may get throttled | Add a `sleep(10)` between sends, or move to BullMQ with concurrency control |
| Poller runs inside the API process | A crashed API server also stops reminders | Extract the poller to a separate worker process or use a managed scheduler |
