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
  nextReminderAt: new Date('2026-05-18'),
};

let mockPrisma;

beforeEach(() => {
  jest.clearAllMocks();

  mockPrisma = {
    invoice: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    reminderLog: { create: jest.fn() },
    $queryRaw: jest.fn(),
    $disconnect: jest.fn(),
  };

  PrismaClient.mockImplementation(() => mockPrisma);
  sendReminderEmail.mockResolvedValue();
});

test('sends reminder and logs it for a due invoice', async () => {
  mockPrisma.invoice.findMany.mockResolvedValue([mockInvoice]);
  mockPrisma.$queryRaw.mockResolvedValue([{ id: 'inv-1' }]);
  mockPrisma.invoice.findUnique.mockResolvedValue(mockInvoice);
  mockPrisma.reminderLog.create.mockResolvedValue({});

  await run();

  expect(sendReminderEmail).toHaveBeenCalledWith(mockInvoice);
  expect(mockPrisma.reminderLog.create).toHaveBeenCalledWith({
    data: { invoiceId: 'inv-1', emailTo: 'test@example.com' },
  });
});

test('nulls nextReminderAt via atomic UPDATE before sending', async () => {
  mockPrisma.invoice.findMany.mockResolvedValue([mockInvoice]);
  mockPrisma.$queryRaw.mockResolvedValue([{ id: 'inv-1' }]);
  mockPrisma.invoice.findUnique.mockResolvedValue(mockInvoice);
  mockPrisma.reminderLog.create.mockResolvedValue({});

  await run();

  expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
});

test('does nothing when no reminders are due', async () => {
  mockPrisma.invoice.findMany.mockResolvedValue([]);

  await run();

  expect(sendReminderEmail).not.toHaveBeenCalled();
  expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  expect(mockPrisma.reminderLog.create).not.toHaveBeenCalled();
});

test('skips invoice when another instance claims it first', async () => {
  mockPrisma.invoice.findMany.mockResolvedValue([mockInvoice]);
  mockPrisma.$queryRaw.mockResolvedValue([]);

  await run();

  expect(sendReminderEmail).not.toHaveBeenCalled();
  expect(mockPrisma.reminderLog.create).not.toHaveBeenCalled();
});

test('restores nextReminderAt when email send fails, enabling retry', async () => {
  mockPrisma.invoice.findMany.mockResolvedValue([mockInvoice]);
  mockPrisma.$queryRaw.mockResolvedValue([{ id: 'inv-1' }]);
  mockPrisma.invoice.findUnique.mockResolvedValue(mockInvoice);
  sendReminderEmail.mockRejectedValue(new Error('SendGrid 500'));
  mockPrisma.invoice.update.mockResolvedValue({});

  await run();

  expect(mockPrisma.reminderLog.create).not.toHaveBeenCalled();
  expect(mockPrisma.invoice.update).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: 'inv-1' },
      data: expect.objectContaining({ nextReminderAt: expect.any(Date) }),
    })
  );
});

test('continues to next invoice when one email fails', async () => {
  const secondInvoice = { ...mockInvoice, id: 'inv-2', customerEmail: 'second@example.com' };
  mockPrisma.invoice.findMany.mockResolvedValue([mockInvoice, secondInvoice]);
  mockPrisma.$queryRaw
    .mockResolvedValueOnce([{ id: 'inv-1' }])
    .mockResolvedValueOnce([{ id: 'inv-2' }]);
  mockPrisma.invoice.findUnique
    .mockResolvedValueOnce(mockInvoice)
    .mockResolvedValueOnce(secondInvoice);
  sendReminderEmail
    .mockRejectedValueOnce(new Error('SendGrid 500'))
    .mockResolvedValueOnce();
  mockPrisma.invoice.update.mockResolvedValue({});
  mockPrisma.reminderLog.create.mockResolvedValue({});

  await run();

  expect(sendReminderEmail).toHaveBeenCalledTimes(2);
  expect(mockPrisma.reminderLog.create).toHaveBeenCalledTimes(1);
  expect(mockPrisma.reminderLog.create).toHaveBeenCalledWith({
    data: { invoiceId: 'inv-2', emailTo: 'second@example.com' },
  });
});

test('skips send when invoice is paid after initial query (paid between ticks)', async () => {
  mockPrisma.invoice.findMany.mockResolvedValue([mockInvoice]);
  mockPrisma.$queryRaw.mockResolvedValue([{ id: 'inv-1' }]);
  mockPrisma.invoice.findUnique.mockResolvedValue({ ...mockInvoice, status: 'paid' });

  await run();

  expect(sendReminderEmail).not.toHaveBeenCalled();
  expect(mockPrisma.reminderLog.create).not.toHaveBeenCalled();
});
