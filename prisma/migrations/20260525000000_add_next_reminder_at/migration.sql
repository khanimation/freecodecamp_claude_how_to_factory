-- AlterTable: add next_reminder_at to invoices
ALTER TABLE "invoices" ADD COLUMN "next_reminder_at" TIMESTAMPTZ;

-- Backfill: unpaid invoices created less than 7 days ago still need a reminder
UPDATE "invoices"
SET "next_reminder_at" = "created_at" + INTERVAL '7 days'
WHERE "status" = 'unpaid';

-- CreateIndex: keeps the poller query fast as the table grows
CREATE INDEX "invoices_status_next_reminder_at_idx"
  ON "invoices"("status", "next_reminder_at");
