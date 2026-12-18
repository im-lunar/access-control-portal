const userService = require('../services/userService');

async function list(req, res, next) {
  try {
    const users = await userService.listUsers();
    res.status(200).json({ users });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const user = await userService.createUser(req.body, req.user._id);
    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const user = await userService.updateUser(req.params.id, req.body, req.user._id);
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
}

async function updateGroups(req, res, next) {
  try {
    const user = await userService.updateUserGroups(req.params.id, req.body.groupIds, req.user._id);
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    await userService.deleteUser(req.params.id, req.user._id);
    res.status(200).json({ message: 'User deleted' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  create,
  update,
  updateGroups,
  remove,
};
