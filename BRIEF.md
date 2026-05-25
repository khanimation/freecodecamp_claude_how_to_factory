# Invoice Reminder Emails — One-Page Brief

## Goal

Automatically notify customers by email when an invoice has been unpaid for more than 7 days,
reducing late payments without manual follow-up.

---

## Approach

**Database-driven scheduling (Option 2).** When an invoice is created, set a
`next_reminder_at` timestamp to `created_at + 7 days` (UTC). A lightweight poller —
running every 5 minutes — queries for invoices where `next_reminder_at <= NOW()` and
`status = 'unpaid'`, sends the reminder via SendGrid, then nulls out `next_reminder_at`
to prevent re-fires. No new infrastructure. Upgrades cleanly to BullMQ if volume demands it.

---

## Business Rules

1. Only invoices with `status = 'unpaid'` are eligible.
2. The first reminder fires 7 days after invoice creation, not after the due date.
3. Exactly one reminder per invoice in the current implementation (no day-14/day-21 cadence yet).
4. Cancelled or paid invoices are skipped even if `next_reminder_at` has passed.
5. Reminders are sent from the verified sender in `FROM_EMAIL`; content is a SendGrid
   Dynamic Template, not inline HTML.

---

## Data Model Changes

**`invoices` table** — one new nullable column:

```
next_reminder_at  TIMESTAMPTZ  NULL
```

- Set to `created_at + INTERVAL '7 days'` on insert.
- Nulled after reminder is sent (or when invoice is paid/cancelled).
- Requires an index: `CREATE INDEX ON invoices (status, next_reminder_at)` to keep the
  poller query fast as the table grows.

**`reminder_logs` table** — kept as-is for audit; no schema changes needed.

---

## Tests Needed

| Test | What it verifies |
|---|---|
| Invoice created → `next_reminder_at` set correctly | Column is `created_at + 7d` in UTC |
| Poller finds due invoices | Query returns rows where `next_reminder_at <= NOW()` |
| Reminder sent → `next_reminder_at` nulled | No re-fire on next poller tick |
| Invoice paid before reminder fires | Poller skips it (status check) |
| Poller with no due invoices | No emails sent, no errors |
| Email send fails | Error is caught; `next_reminder_at` is **not** nulled so it retries next cycle |
| Two poller instances run concurrently | Only one sends the email (atomic `UPDATE … RETURNING`) |

---

## Edge Cases

- **Invoice paid between poller ticks**: poller claims the row, status check inside the
  worker finds `paid`, skips send, still nulls `next_reminder_at`.
- **Server restart**: no missed reminders — `next_reminder_at` lives in Postgres, not
  in process memory. The next poller startup catches anything overdue.
- **DST / clock change**: not a concern; all timestamps stored and compared in UTC.
- **Bulk invoice import**: if many invoices arrive with identical `created_at`, the poller
  processes them all in one pass. SendGrid rate limits (100 req/s on free tier) may need
  a short `await sleep()` between sends.
- **`next_reminder_at` in the past at creation** (backdated invoice): reminder fires on
  the next poller tick rather than waiting 7 days — probably correct, but worth a product
  decision.

---

## Open Risks

| Risk | Severity | Mitigation |
|---|---|---|
| Race condition under multiple instances | Medium | Use `UPDATE invoices SET next_reminder_at = NULL WHERE id = $1 AND next_reminder_at IS NOT NULL RETURNING *`; only the instance that claims the row sends the email |
| SendGrid API key missing / invalid | High | Validate `SENDGRID_API_KEY` at startup; fail fast rather than silently dropping emails |
| No retry on hard send failure | Medium | Failed sends currently leave `next_reminder_at` nulled — add a `last_reminder_error` column or keep it non-null on failure to allow the next poller cycle to retry |
| Multi-tenant timing (future) | Low | `next_reminder_at` offset can be made per-tenant via a config table; no structural blocker |
| Template ID misconfiguration | Low | Log a clear error if `SENDGRID_TEMPLATE_REMINDER` is the placeholder default `d-xxx…` |
