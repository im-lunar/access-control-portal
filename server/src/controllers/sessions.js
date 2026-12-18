const sessionService = require('../services/sessionService');

async function list(req, res, next) {
  try {
    const sessions = await sessionService.listSessions();
    res.status(200).json({ sessions });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const session = await sessionService.revokeSession(req.params.id, req.user._id);
    res.status(200).json({ session });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  remove,
};
