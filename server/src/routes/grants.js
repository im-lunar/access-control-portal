const express = require('express');
const { z } = require('zod');

const grantsController = require('../controllers/grants');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');

const router = express.Router();

const createGrantSchema = z.object({
  subjectType: z.enum(['group', 'user']),
  subjectId: z.string().min(1),
  resourceId: z.string().min(1),
  level: z.enum(['read', 'write', 'admin']),
  expiresAt: z.string().datetime().nullable().optional(),
});

router.use(auth, requireRole('admin'));

router.get('/', grantsController.list);
router.post('/', validate(createGrantSchema), grantsController.create);
router.delete('/:id', grantsController.remove);

module.exports = router;
