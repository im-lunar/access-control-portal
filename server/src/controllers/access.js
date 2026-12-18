const entitlementService = require('../services/entitlementService');

async function myAccess(req, res, next) {
  try {
    const entitlements = await entitlementService.resolveUserAccess(req.user._id);
    res.status(200).json({ entitlements });
  } catch (err) {
    next(err);
  }
}

async function checkAccess(req, res, next) {
  try {
    const { resource, level } = req.query;
    const result = await entitlementService.check(req.user._id, resource, level);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  myAccess,
  checkAccess,
};
