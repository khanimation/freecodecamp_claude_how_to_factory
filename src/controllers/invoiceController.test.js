// Variables prefixed with "mock" are hoisted by Jest's babel transform
// so they can be referenced inside the jest.mock() factory below.
const mockCreate = jest.fn();
const mockFindUnique = jest.fn();
const mockUpdate = jest.fn();
const mockFindMany = jest.fn();

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    invoice: {
      create: mockCreate,
      findUnique: mockFindUnique,
      update: mockUpdate,
      findMany: mockFindMany,
    },
  })),
}));

const { createInvoice, markPaid } = require('./invoiceController');

const mockRes = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

beforeEach(() => {
  jest.clearAllMocks();
});

test('sets nextReminderAt to 7 days from now when creating an invoice', async () => {
  const before = Date.now();

  mockCreate.mockResolvedValue({ id: 'inv-1' });

  const req = {
    body: {
      customerName: 'Test User',
      customerEmail: 'test@example.com',
      amountCents: 10000,
      dueDate: '2026-06-25',
    },
  };
  const res = mockRes();

  await createInvoice(req, res);

  expect(mockCreate).toHaveBeenCalledTimes(1);

  const { data } = mockCreate.mock.calls[0][0];
  expect(data.nextReminderAt).toBeInstanceOf(Date);

  const diffMs = data.nextReminderAt.getTime() - before;
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  expect(diffDays).toBeGreaterThanOrEqual(6.999);
  expect(diffDays).toBeLessThan(7.001);
});

test('clears nextReminderAt when marking an invoice as paid', async () => {
  mockFindUnique.mockResolvedValue({ id: 'inv-1', status: 'unpaid' });
  mockUpdate.mockResolvedValue({ id: 'inv-1', status: 'paid', nextReminderAt: null });

  const req = { params: { id: 'inv-1' } };
  const res = mockRes();

  await markPaid(req, res);

  expect(mockUpdate).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ nextReminderAt: null }),
    })
  );
});
