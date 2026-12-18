const express = require('express');
const { z } = require('zod');

const auditController = require('../controllers/audit');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');

const router = express.Router();

const listQuerySchema = z.object({
  actor: z.string().optional(),
  action: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

router.use(auth, requireRole('admin'));

router.get('/', validate(listQuerySchema, 'query'), auditController.list);
router.get('/verify', auditController.verifyChain);

module.exports = router;
