const express = require('express');
const { z } = require('zod');

const resourcesController = require('../controllers/resources');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');

const router = express.Router();

const createResourceSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  address: z.string().trim().min(1, 'Address is required'),
  environment: z.enum(['dev', 'staging', 'prod']),
  maxDurationMinutes: z.number().int().positive(),
  status: z.enum(['active', 'disabled']).default('active'),
});

const updateResourceSchema = z.object({
  name: z.string().trim().min(1).optional(),
  address: z.string().trim().min(1).optional(),
  environment: z.enum(['dev', 'staging', 'prod']).optional(),
  maxDurationMinutes: z.number().int().positive().optional(),
  status: z.enum(['active', 'disabled']).optional(),
});

router.use(auth, requireRole('admin'));

router.get('/', resourcesController.list);
router.post('/', validate(createResourceSchema), resourcesController.create);
router.patch('/:id', validate(updateResourceSchema), resourcesController.update);
router.delete('/:id', resourcesController.remove);

module.exports = router;
