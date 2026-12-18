const groupService = require('../services/groupService');

async function list(req, res, next) {
  try {
    const groups = await groupService.listGroups();
    res.status(200).json({ groups });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const group = await groupService.createGroup(req.body, req.user._id);
    res.status(201).json({ group });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const group = await groupService.updateGroup(req.params.id, req.body, req.user._id);
    res.status(200).json({ group });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    await groupService.deleteGroup(req.params.id, req.user._id);
    res.status(200).json({ message: 'Group deleted' });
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
