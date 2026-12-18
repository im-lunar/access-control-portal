const grantService = require('../services/grantService');

async function list(req, res, next) {
  try {
    const grants = await grantService.listGrants();
    res.status(200).json({ grants });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const grant = await grantService.createGrant({
      ...req.body,
      createdBy: req.user._id,
    });
    res.status(201).json({ grant });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const grant = await grantService.revokeGrant(req.params.id, req.user._id);
    res.status(200).json({ grant });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  create,
  remove,
};
