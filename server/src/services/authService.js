const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const User = require('../models/User');
const OtpCode = require('../models/OtpCode');
const Session = require('../models/Session');
const AppError = require('../utils/AppError');
const { hmacOtp, verifyHmacOtp } = require('../utils/hash');
const env = require('../config/env');

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const SESSION_EXPIRY_MS = 8 * 60 * 60 * 1000;

const GENERIC_REQUEST_MESSAGE =
  'If an active account exists for that email, a sign-in code has been sent.';

function formatUser(user) {
  return {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
    status: user.status,
    groupIds: user.groupIds || [],
  };
}

/**
 * Generate and store a 6-digit OTP for an active user.
 * Returns a generic message when the user is missing or disabled to prevent enumeration.
 */
async function requestCode(email) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail });

  if (!user || user.status !== 'active') {
    return { message: GENERIC_REQUEST_MESSAGE };
  }

  const latestOtp = await OtpCode.findOne({
    userId: user._id,
    usedAt: null,
  }).sort({ createdAt: -1 });

  if (latestOtp && Date.now() - latestOtp.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    throw new AppError(429, 'Please wait 30 seconds before requesting a new code');
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  const codeHash = hmacOtp(code, env.OTP_SECRET);

  await OtpCode.create({
    userId: user._id,
    codeHash,
    expiresAt: new Date(Date.now() + OTP_EXPIRY_MS),
  });

  if (env.NODE_ENV === 'development') {
    console.log(`[OTP] ${user.email}: ${code}`);
  }

  return { message: GENERIC_REQUEST_MESSAGE };
}

/**
 * Verify a 6-digit OTP code, create a database-backed session, and issue a JWT.
 */
async function verifyCode(email, code, meta = {}) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail });

  if (!user || user.status !== 'active') {
    throw new AppError(401, 'Invalid email or code');
  }

  const otp = await OtpCode.findOne({
    userId: user._id,
    usedAt: null,
  }).sort({ createdAt: -1 });

  if (!otp) {
    throw new AppError(401, 'Invalid or expired code');
  }

  if (otp.expiresAt <= new Date()) {
    throw new AppError(401, 'Code has expired');
  }

  if (otp.attempts >= MAX_OTP_ATTEMPTS) {
    throw new AppError(429, 'Too many failed attempts. Please request a new code');
  }

  const isMatch = verifyHmacOtp(code, otp.codeHash, env.OTP_SECRET);
  if (!isMatch) {
    otp.attempts += 1;
    await otp.save();
    throw new AppError(401, 'Invalid or expired code');
  }

  otp.usedAt = new Date();
  await otp.save();

  const expiresAt = new Date(Date.now() + SESSION_EXPIRY_MS);
  const session = await Session.create({
    userId: user._id,
    expiresAt,
    userAgent: meta.userAgent || null,
    ip: meta.ip || null,
  });

  const token = jwt.sign(
    {
      userId: user._id.toString(),
      sessionId: session._id.toString(),
    },
    env.JWT_SECRET,
    { expiresIn: '8h' }
  );

  return {
    token,
    user: formatUser(user),
  };
}

/**
 * Revoke the current session immediately.
 */
async function logout(sessionId) {
  await Session.findByIdAndUpdate(sessionId, {
    revokedAt: new Date(),
  });
}

module.exports = {
  requestCode,
  verifyCode,
  logout,
  formatUser,
};
