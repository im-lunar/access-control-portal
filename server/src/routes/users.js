const express = require('express');
const { z } = require('zod');

const usersController = require('../controllers/users');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');

const router = express.Router();

const createUserSchema = z.object({
  email: z.email('Valid email is required'),
  name: z.string().trim().min(1, 'Name is required'),
  role: z.enum(['user', 'approver', 'admin']).default('user'),
  status: z.enum(['active', 'disabled']).default('active'),
  groupIds: z.array(z.string()).default([]),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(1).optional(),
  role: z.enum(['user', 'approver', 'admin']).optional(),
  status: z.enum(['active', 'disabled']).optional(),
});

const updateGroupsSchema = z.object({
  groupIds: z.array(z.string()),
});

router.use(auth, requireRole('admin'));

router.get('/', usersController.list);
router.post('/', validate(createUserSchema), usersController.create);
router.patch('/:id', validate(updateUserSchema), usersController.update);
router.patch('/:id/groups', validate(updateGroupsSchema), usersController.updateGroups);
router.delete('/:id', usersController.remove);

module.exports = router;
