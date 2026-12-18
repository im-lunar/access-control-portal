process.env.NODE_ENV = 'test';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/test';
process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars';
process.env.OTP_SECRET = 'test-otp-secret-at-least-16-chars';

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../src/app');
const User = require('../src/models/User');
const OtpCode = require('../src/models/OtpCode');
const Session = require('../src/models/Session');
const { hmacOtp } = require('../src/utils/hash');
const auth = require('../src/middleware/auth');
const requireRole = require('../src/middleware/requireRole');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri(), {
      runtimeAdapters: { os: require('os') },
    });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    OtpCode.deleteMany({}),
    Session.deleteMany({}),
  ]);
});

async function createUser(overrides = {}) {
  return User.create({
    email: 'alice@example.com',
    name: 'Alice',
    role: 'user',
    status: 'active',
    ...overrides,
  });
}

async function createOtpForUser(user, code = '123456', overrides = {}) {
  return OtpCode.create({
    userId: user._id,
    codeHash: hmacOtp(code, process.env.OTP_SECRET),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    ...overrides,
  });
}

describe('Phase 2: Auth', () => {
  test('POST /auth/request-code returns 200 for unknown email without creating an OTP', async () => {
    const res = await request(app)
      .post('/auth/request-code')
      .send({ email: 'nobody@example.com' });

    expect(res.status).toBe(200);
    expect(res.body.message).toBeDefined();
    expect(await OtpCode.countDocuments()).toBe(0);
  });

  test('POST /auth/request-code creates a hashed OTP and enforces 30s cooldown', async () => {
    const user = await createUser();

    const first = await request(app)
      .post('/auth/request-code')
      .send({ email: user.email });
    expect(first.status).toBe(200);

    const otp = await OtpCode.findOne({ userId: user._id });
    expect(otp).not.toBeNull();
    expect(otp.codeHash).toHaveLength(64);

    const second = await request(app)
      .post('/auth/request-code')
      .send({ email: user.email });
    expect(second.status).toBe(429);
    expect(second.body).toEqual({
      error: expect.any(String),
      details: null,
    });
  });

  test('POST /auth/verify-code issues a JWT and GET /auth/me returns the user', async () => {
    const user = await createUser();
    await createOtpForUser(user, '654321');

    const verifyRes = await request(app)
      .post('/auth/verify-code')
      .send({ email: user.email, code: '654321' });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.token).toEqual(expect.any(String));
    expect(verifyRes.body.user.email).toBe(user.email);

    const meRes = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${verifyRes.body.token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe(user.email);
  });

  test('wrong code returns 401 and 5 failed attempts lock out the OTP', async () => {
    const user = await createUser();
    await createOtpForUser(user, '111111');

    for (let i = 0; i < 5; i += 1) {
      const res = await request(app)
        .post('/auth/verify-code')
        .send({ email: user.email, code: '000000' });
      expect(res.status).toBe(401);
    }

    const lockedRes = await request(app)
      .post('/auth/verify-code')
      .send({ email: user.email, code: '111111' });

    expect(lockedRes.status).toBe(429);
  });

  test('expired code is rejected with 401', async () => {
    const user = await createUser();
    await createOtpForUser(user, '222222', {
      expiresAt: new Date(Date.now() - 1000),
    });

    const res = await request(app)
      .post('/auth/verify-code')
      .send({ email: user.email, code: '222222' });

    expect(res.status).toBe(401);
  });

  test('reused code is rejected with 401', async () => {
    const user = await createUser();
    await createOtpForUser(user, '333333');

    const first = await request(app)
      .post('/auth/verify-code')
      .send({ email: user.email, code: '333333' });
    expect(first.status).toBe(200);

    const second = await request(app)
      .post('/auth/verify-code')
      .send({ email: user.email, code: '333333' });
    expect(second.status).toBe(401);
  });

  test('disabled user cannot sign in and existing token is rejected immediately', async () => {
    const user = await createUser();
    await createOtpForUser(user, '444444');

    const verifyRes = await request(app)
      .post('/auth/verify-code')
      .send({ email: user.email, code: '444444' });
    expect(verifyRes.status).toBe(200);

    user.status = 'disabled';
    await user.save();

    const meRes = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${verifyRes.body.token}`);
    expect(meRes.status).toBe(401);

    await createOtpForUser(user, '555555');
    const disabledVerify = await request(app)
      .post('/auth/verify-code')
      .send({ email: user.email, code: '555555' });
    expect(disabledVerify.status).toBe(401);
  });

  test('logout revokes session immediately so subsequent requests fail with 401', async () => {
    const user = await createUser();
    await createOtpForUser(user, '777777');

    const verifyRes = await request(app)
      .post('/auth/verify-code')
      .send({ email: user.email, code: '777777' });
    const { token } = verifyRes.body;

    const logoutRes = await request(app)
      .post('/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);

    const meRes = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(401);
  });

  test('invalid request body returns 400 in standard error shape', async () => {
    const res = await request(app)
      .post('/auth/verify-code')
      .send({ email: 'not-an-email', code: 'abc' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
    expect(Array.isArray(res.body.details)).toBe(true);
  });

  test('requireRole returns 403 when user lacks required role', async () => {
    const user = await createUser({ role: 'user' });
    await createOtpForUser(user, '888888');

    const verifyRes = await request(app)
      .post('/auth/verify-code')
      .send({ email: user.email, code: '888888' });

    const req = { headers: { authorization: `Bearer ${verifyRes.body.token}` } };
    const nextAuth = jest.fn();
    await auth(req, {}, nextAuth);
    expect(nextAuth).toHaveBeenCalledWith();

    const nextRole = jest.fn();
    requireRole('admin')(req, {}, nextRole);
    expect(nextRole).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
  });
});
