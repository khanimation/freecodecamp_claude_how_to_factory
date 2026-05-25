const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function createInvoice(req, res) {
  const { customerName, customerEmail, amountCents, dueDate } = req.body;

  if (!customerName || !customerEmail || !amountCents) {
    return res.status(400).json({ error: 'customerName, customerEmail, and amountCents are required' });
  }

  const invoice = await prisma.invoice.create({
    data: {
      customerName,
      customerEmail,
      amountCents: parseInt(amountCents, 10),
      dueDate: dueDate ? new Date(dueDate) : thirtyDaysFromNow(),
      nextReminderAt: sevenDaysFromNow(),
    },
  });

  res.status(201).json(invoice);
}

async function getInvoice(req, res) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: req.params.id },
    include: { reminderLogs: true },
  });

  if (!invoice) return res.status(404).json({ error: 'Invoice not found' });

  res.json(invoice);
}

async function listInvoices(req, res) {
  const invoices = await prisma.invoice.findMany({
    orderBy: { createdAt: 'desc' },
  });
  res.json(invoices);
}

async function markPaid(req, res) {
  const invoice = await prisma.invoice.findUnique({ where: { id: req.params.id } });

  if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
  if (invoice.status === 'paid') return res.status(409).json({ error: 'Invoice already paid' });

  const updated = await prisma.invoice.update({
    where: { id: req.params.id },
    data: { status: 'paid', paidAt: new Date(), nextReminderAt: null },
  });

  res.json(updated);
}

function thirtyDaysFromNow() {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d;
}

function sevenDaysFromNow() {
  return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
}

module.exports = { createInvoice, getInvoice, listInvoices, markPaid };
