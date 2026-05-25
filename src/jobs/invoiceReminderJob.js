const { PrismaClient } = require('@prisma/client');
const { sendReminderEmail } = require('../services/emailService');

const UNPAID_THRESHOLD_DAYS = 7;

async function run() {
  const prisma = new PrismaClient();
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - UNPAID_THRESHOLD_DAYS);

  // Find invoices unpaid for more than 7 days that haven't received a reminder yet
  const overdueInvoices = await prisma.invoice.findMany({
    where: {
      status: 'unpaid',
      createdAt: { lte: cutoff },
      reminderLogs: { none: {} },
    },
  });

  if (overdueInvoices.length === 0) {
    console.log('Invoice reminder job: no overdue invoices to remind.');
    return;
  }

  console.log(`Invoice reminder job: sending ${overdueInvoices.length} reminder(s).`);

  for (const invoice of overdueInvoices) {
    try {
      await sendReminderEmail(invoice);

      await prisma.reminderLog.create({
        data: { invoiceId: invoice.id, emailTo: invoice.customerEmail },
      });
    } catch (err) {
      // Log and continue — one failed send shouldn't abort the rest
      console.error(`Failed to send reminder for invoice ${invoice.id}:`, err.message);
    }
  }
}

module.exports = { run };
