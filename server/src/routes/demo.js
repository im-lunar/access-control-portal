const express = require('express');

const auth = require('../middleware/auth');
const entitlementService = require('../services/entitlementService');
const AppError = require('../utils/AppError');

const router = express.Router();

function requireAccess(requiredLevel) {
  return async (req, res, next) => {
    try {
      const result = await entitlementService.check(
        req.user._id,
        req.params.resourceId,
        requiredLevel
      );

      if (!result.allowed) {
        return next(new AppError(403, result.reason));
      }

      req.accessCheck = result;
      next();
    } catch (err) {
      next(err);
    }
  };
}

router.use(auth);

router.get('/:resourceId/read', requireAccess('read'), (req, res) => {
  res.status(200).json({ ok: true, action: 'read', ...req.accessCheck });
});

router.post('/:resourceId/write', requireAccess('write'), (req, res) => {
  res.status(200).json({ ok: true, action: 'write', ...req.accessCheck });
});

router.delete('/:resourceId/admin', requireAccess('admin'), (req, res) => {
  res.status(200).json({ ok: true, action: 'admin', ...req.accessCheck });
});

module.exports = router;
