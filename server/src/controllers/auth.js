const authService = require('../services/authService');

async function requestCode(req, res, next) {
  try {
    const result = await authService.requestCode(req.body.email);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function verifyCode(req, res, next) {
  try {
    const result = await authService.verifyCode(req.body.email, req.body.code, {
      userAgent: req.get('user-agent'),
      ip: req.ip,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function logout(req, res, next) {
  try {
    await authService.logout(req.session._id, req.user._id);
    res.status(200).json({ message: 'Signed out' });
  } catch (err) {
    next(err);
  }
}

async function me(req, res) {
  res.status(200).json({
    user: authService.formatUser(req.user),
  });
}

module.exports = {
  requestCode,
  verifyCode,
  logout,
  me,
};
