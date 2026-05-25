const { PrismaClient } = require('@prisma/client');
const { sendReminderEmail } = require('../services/emailService');

async function run() {
  const prisma = new PrismaClient();
  const now = new Date();

  const dueInvoices = await prisma.invoice.findMany({
    where: {
      status: 'unpaid',
      nextReminderAt: { lte: now },
    },
  });

  if (dueInvoices.length === 0) {
    console.log('Invoice reminder job: no reminders due.');
    return;
  }

  console.log(`Invoice reminder job: processing ${dueInvoices.length} reminder(s).`);

  for (const invoice of dueInvoices) {
    // Atomically claim the row — only one poller instance wins per invoice
    const claimed = await prisma.$queryRaw`
      UPDATE invoices
      SET next_reminder_at = NULL
      WHERE id = ${invoice.id} AND next_reminder_at IS NOT NULL
      RETURNING id
    `;

    if (claimed.length === 0) continue;

    // Re-check status: invoice may have been paid/cancelled since initial query
    const current = await prisma.invoice.findUnique({ where: { id: invoice.id } });
    if (!current || current.status !== 'unpaid') continue;

    try {
      await sendReminderEmail(invoice);
      await prisma.reminderLog.create({
        data: { invoiceId: invoice.id, emailTo: invoice.customerEmail },
      });
    } catch (err) {
      console.error(`Failed to send reminder for invoice ${invoice.id}:`, err.message);
      // Restore so the next poller cycle retries
      await prisma.invoice.update({
        where: { id: invoice.id },
        data: { nextReminderAt: now },
      });
    }
  }
}

module.exports = { run };
