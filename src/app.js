require('dotenv').config();
const express = require('express');
const cron    = require('node-cron');
const invoiceRoutes       = require('./routes/invoices');
const { run: runReminders } = require('./jobs/invoiceReminderJob');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use('/invoices', invoiceRoutes);

// Daily at 09:00 — find invoices unpaid for >7 days and send reminder emails
cron.schedule('0 9 * * *', () => {
  runReminders().catch(console.error);
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

module.exports = app;
