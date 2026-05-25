const { Router } = require('express');
const {
  createInvoice,
  getInvoice,
  listInvoices,
  markPaid,
} = require('../controllers/invoiceController');

const router = Router();

router.post('/',          createInvoice);
router.get('/',           listInvoices);
router.get('/:id',        getInvoice);
router.post('/:id/pay',   markPaid);

module.exports = router;
