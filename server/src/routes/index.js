const express = require('express');

const authRoutes = require('./auth');
const userRoutes = require('./users');
const groupRoutes = require('./groups');
const resourceRoutes = require('./resources');
const grantRoutes = require('./grants');
const sessionRoutes = require('./sessions');
const accessRoutes = require('./access');
const requestRoutes = require('./requests');
const auditRoutes = require('./audit');
const demoRoutes = require('./demo');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/groups', groupRoutes);
router.use('/resources', resourceRoutes);
router.use('/grants', grantRoutes);
router.use('/sessions', sessionRoutes);
router.use('/access', accessRoutes);
router.use('/requests', requestRoutes);
router.use('/audit', auditRoutes);
router.use('/demo', demoRoutes);

module.exports = router;
