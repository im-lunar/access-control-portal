const express = require('express');

const sessionsController = require('../controllers/sessions');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');

const router = express.Router();

router.use(auth, requireRole('admin'));

router.get('/', sessionsController.list);
router.delete('/:id', sessionsController.remove);

module.exports = router;
