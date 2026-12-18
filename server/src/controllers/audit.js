const auditService = require('../services/auditService');

async function list(req, res, next) {
  try {
    const result = await auditService.listAuditLogs(req.query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function verifyChain(req, res, next) {
  try {
    const result = await auditService.verify();
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  verifyChain,
};
