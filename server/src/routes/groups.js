const express = require('express');
const { z } = require('zod');

const groupsController = require('../controllers/groups');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');

const router = express.Router();

const createGroupSchema = z.object({
  name: z.string().trim().min(1, 'Group name is required'),
  parentId: z.string().nullable().optional(),
});

const updateGroupSchema = z.object({
  name: z.string().trim().min(1).optional(),
  parentId: z.string().nullable().optional(),
});

router.use(auth, requireRole('admin'));

router.get('/', groupsController.list);
router.post('/', validate(createGroupSchema), groupsController.create);
router.patch('/:id', validate(updateGroupSchema), groupsController.update);
router.delete('/:id', groupsController.remove);

module.exports = router;
