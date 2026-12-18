const resourceService = require('../services/resourceService');

async function list(req, res, next) {
  try {
    const resources = await resourceService.listResources();
    res.status(200).json({ resources });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const resource = await resourceService.createResource(req.body, req.user._id);
    res.status(201).json({ resource });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const resource = await resourceService.updateResource(req.params.id, req.body, req.user._id);
    res.status(200).json({ resource });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    await resourceService.deleteResource(req.params.id, req.user._id);
    res.status(200).json({ message: 'Resource deleted' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  create,
  update,
  remove,
};
