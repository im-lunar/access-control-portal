const express = require('express');
const { z } = require('zod');

const accessController = require('../controllers/access');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');

const router = express.Router();

const checkQuerySchema = z.object({
  resource: z.string().min(1, 'resource query param is required'),
  level: z.enum(['read', 'write', 'admin']).default('read'),
});

router.use(auth);

router.get('/me', accessController.myAccess);
router.get('/check', validate(checkQuerySchema, 'query'), accessController.checkAccess);

module.exports = router;
