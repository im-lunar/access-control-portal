const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { z } = require('zod');

const authController = require('../controllers/auth');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const env = require('../config/env');

const router = express.Router();

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (req, res) => {
    res.status(429).json({
      error: 'Too many OTP requests, please try again later',
      details: null,
    });
  },
});

const requestCodeSchema = z.object({
  email: z.email('Valid email is required'),
});

const verifyCodeSchema = z.object({
  email: z.email('Valid email is required'),
  code: z.string().regex(/^\d{6}$/, 'Code must be a 6-digit number'),
});

router.post('/request-code', otpLimiter, validate(requestCodeSchema), authController.requestCode);
router.post('/verify-code', otpLimiter, validate(verifyCodeSchema), authController.verifyCode);
router.post('/logout', auth, authController.logout);
router.get('/me', auth, authController.me);

module.exports = router;
