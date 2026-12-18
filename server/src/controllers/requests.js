const requestService = require('../services/requestService');

async function create(req, res, next) {
  try {
    const accessRequest = await requestService.createRequest({
      ...req.body,
      requesterId: req.user._id,
    });
    res.status(201).json({ request: accessRequest });
  } catch (err) {
    next(err);
  }
}

async function listMine(req, res, next) {
  try {
    const requests = await requestService.listMyRequests(req.user._id);
    res.status(200).json({ requests });
  } catch (err) {
    next(err);
  }
}

async function list(req, res, next) {
  try {
    const requests = await requestService.listRequests(req.query);
    res.status(200).json({ requests });
  } catch (err) {
    next(err);
  }
}

async function approve(req, res, next) {
  try {
    const accessRequest = await requestService.approveRequest(req.params.id, req.user._id);
    res.status(200).json({ request: accessRequest });
  } catch (err) {
    next(err);
  }
}

async function reject(req, res, next) {
  try {
    const accessRequest = await requestService.rejectRequest(req.params.id, req.user._id);
    res.status(200).json({ request: accessRequest });
  } catch (err) {
    next(err);
  }
}

async function revoke(req, res, next) {
  try {
    const accessRequest = await requestService.revokeRequest(req.params.id, req.user._id);
    res.status(200).json({ request: accessRequest });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  create,
  listMine,
  list,
  approve,
  reject,
  revoke,
};
