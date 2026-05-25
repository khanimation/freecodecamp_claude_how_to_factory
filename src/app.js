require('dotenv').config();

if (!process.env.SENDGRID_API_KEY) {
  console.error('FATAL: SENDGRID_API_KEY is not set');
  process.exit(1);
}

const express = require('express');
const cron    = require('node-cron');
const invoiceRoutes         = require('./routes/invoices');
const { run: runReminders } = require('./jobs/invoiceReminderJob');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use('/invoices', invoiceRoutes);

// Every 5 minutes — claim invoices where next_reminder_at <= NOW() and send emails
cron.schedule('*/5 * * * *', () => {
  runReminders().catch(console.error);
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

module.exports = app;
