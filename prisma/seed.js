const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const daysAgo = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d;
  };

  await prisma.invoice.createMany({
    data: [
      {
        customerName: 'Alice Johnson',
        customerEmail: 'alice@example.com',
        amountCents: 150000,
        dueDate: daysAgo(2),
        status: 'unpaid',
        createdAt: daysAgo(10),
        // created_at + 7d is already past → reminder fires on next poller tick
        nextReminderAt: daysAgo(3),
      },
      {
        customerName: 'Bob Smith',
        customerEmail: 'bob@example.com',
        amountCents: 75000,
        dueDate: daysAgo(5),
        status: 'unpaid',
        createdAt: daysAgo(8),
        nextReminderAt: daysAgo(1),
      },
      {
        customerName: 'Carol White',
        customerEmail: 'carol@example.com',
        amountCents: 200000,
        dueDate: daysAgo(30),
        status: 'paid',
        createdAt: daysAgo(35),
        paidAt: daysAgo(28),
      },
    ],
    skipDuplicates: true,
  });

  console.log('Seeded 3 invoices (2 unpaid older than 7 days, 1 paid)');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
