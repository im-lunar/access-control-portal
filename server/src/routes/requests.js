const express = require('express');
const { z } = require('zod');

const requestsController = require('../controllers/requests');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');

const router = express.Router();

const createRequestSchema = z.object({
  resourceId: z.string().min(1, 'resourceId is required'),
  level: z.enum(['read', 'write', 'admin']),
  reason: z.string().trim().min(10, 'Reason must be at least 10 characters'),
  durationMinutes: z.number().int().positive(),
});

const listQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'expired', 'revoked']).optional(),
});

router.use(auth);

router.post('/', validate(createRequestSchema), requestsController.create);
router.get('/mine', requestsController.listMine);

router.get('/', requireRole('approver', 'admin'), validate(listQuerySchema, 'query'), requestsController.list);
router.post('/:id/approve', requireRole('approver', 'admin'), requestsController.approve);
router.post('/:id/reject', requireRole('approver', 'admin'), requestsController.reject);
router.post('/:id/revoke', requireRole('approver', 'admin'), requestsController.revoke);

module.exports = router;
