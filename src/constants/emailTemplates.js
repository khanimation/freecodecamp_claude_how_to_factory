// SendGrid Dynamic Template IDs — create these in your SendGrid dashboard
// and paste their IDs here.
module.exports = {
  INVOICE_REMINDER: process.env.SENDGRID_TEMPLATE_REMINDER || 'd-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
};
