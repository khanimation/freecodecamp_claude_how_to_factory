jest.mock('@prisma/client');
jest.mock('../services/emailService');

const { run } = require('./invoiceReminderJob');
const { sendReminderEmail } = require('../services/emailService');
const { PrismaClient } = require('@prisma/client');

const mockInvoice = {
  id: 'inv-1',
  customerName: 'Test User',
  customerEmail: 'test@example.com',
  amountCents: 10000,
  dueDate: new Date('2026-05-01'),
  status: 'unpaid',
};

let mockPrisma;

beforeEach(() => {
  jest.clearAllMocks();

  mockPrisma = {
    invoice: { findMany: jest.fn() },
    reminderLog: { create: jest.fn() },
    $disconnect: jest.fn(),
  };

  PrismaClient.mockImplementation(() => mockPrisma);
  sendReminderEmail.mockResolvedValue();
});

test('sends reminder and logs it for each overdue invoice', async () => {
  mockPrisma.invoice.findMany.mockResolvedValue([mockInvoice]);
  mockPrisma.reminderLog.create.mockResolvedValue({});

  await run();

  expect(sendReminderEmail).toHaveBeenCalledWith(mockInvoice);
  expect(mockPrisma.reminderLog.create).toHaveBeenCalledWith({
    data: { invoiceId: 'inv-1', emailTo: 'test@example.com' },
  });
});

test('does nothing when no overdue invoices exist', async () => {
  mockPrisma.invoice.findMany.mockResolvedValue([]);

  await run();

  expect(sendReminderEmail).not.toHaveBeenCalled();
  expect(mockPrisma.reminderLog.create).not.toHaveBeenCalled();
});

test('continues sending to other invoices when one email fails', async () => {
  const secondInvoice = { ...mockInvoice, id: 'inv-2', customerEmail: 'second@example.com' };
  mockPrisma.invoice.findMany.mockResolvedValue([mockInvoice, secondInvoice]);
  mockPrisma.reminderLog.create.mockResolvedValue({});

  // First call throws, second call succeeds
  sendReminderEmail
    .mockRejectedValueOnce(new Error('SendGrid 500'))
    .mockResolvedValueOnce();

  await run();

  expect(sendReminderEmail).toHaveBeenCalledTimes(2);
  // Only the successful one should be logged
  expect(mockPrisma.reminderLog.create).toHaveBeenCalledTimes(1);
  expect(mockPrisma.reminderLog.create).toHaveBeenCalledWith({
    data: { invoiceId: 'inv-2', emailTo: 'second@example.com' },
  });
});
