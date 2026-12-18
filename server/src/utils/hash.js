const crypto = require('crypto');

/**
 * Compute an HMAC-SHA256 hex digest for an OTP code using the server secret.
 */
function hmacOtp(code, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(String(code))
    .digest('hex');
}

/**
 * Compare a candidate OTP code against a stored HMAC-SHA256 hex digest
 * in constant time to avoid timing leaks.
 */
function verifyHmacOtp(code, expectedHash, secret) {
  const actualHex = hmacOtp(code, secret);
  const actualBuf = Buffer.from(actualHex, 'hex');
  const expectedBuf = Buffer.from(String(expectedHash), 'hex');

  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

module.exports = {
  hmacOtp,
  verifyHmacOtp,
};
