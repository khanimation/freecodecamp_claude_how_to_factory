const sgMail = require('@sendgrid/mail');
const { INVOICE_REMINDER } = require('../constants/emailTemplates');

// Initialise lazily so tests can run without a real API key in env
function initClient() {
  if (process.env.SENDGRID_API_KEY) {
    sgMail.setApiKey(process.env.SENDGRID_API_KEY);
  }
}

const FROM_EMAIL = process.env.FROM_EMAIL || 'billing@example.com';
const FROM_NAME  = process.env.FROM_NAME  || 'Billing Team';

async function sendReminderEmail(invoice) {
  initClient();
  const amountDollars = (invoice.amountCents / 100).toFixed(2);

  const msg = {
    to: invoice.customerEmail,
    from: { email: FROM_EMAIL, name: FROM_NAME },
    templateId: INVOICE_REMINDER,
    dynamicTemplateData: {
      customer_name: invoice.customerName,
      amount:        `$${amountDollars}`,
      due_date:      invoice.dueDate.toISOString().split('T')[0],
      invoice_id:    invoice.id,
    },
  };

  await sgMail.send(msg);
  console.log(`Reminder sent to ${invoice.customerEmail} for invoice ${invoice.id}`);
}

module.exports = { sendReminderEmail };
