process.env.NODE_ENV = 'test';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/test';
process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars';
process.env.OTP_SECRET = 'test-otp-secret-at-least-16-chars';

const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../src/app');
const User = require('../src/models/User');
const Group = require('../src/models/Group');
const Resource = require('../src/models/Resource');
const Grant = require('../src/models/Grant');
const Session = require('../src/models/Session');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri(), { runtimeAdapters: { os: require('os') } });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Group.deleteMany({}),
    Resource.deleteMany({}),
    Grant.deleteMany({}),
    Session.deleteMany({}),
  ]);
});

async function signInAs(user) {
  const session = await Session.create({
    userId: user._id,
    expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000),
  });
  return jwt.sign(
    { userId: user._id.toString(), sessionId: session._id.toString() },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  );
}

describe('Phase 3: Entitlement resolver, groups, grants, and level enforcement', () => {
  test('direct group grant allows access and reports source', async () => {
    const group = await Group.create({ name: 'Security' });
    const user = await User.create({
      email: 'sec@example.com',
      name: 'Sec User',
      groupIds: [group._id],
    });
    const resource = await Resource.create({
      name: 'vault-prod',
      address: '10.0.1.5:8200',
      environment: 'prod',
      maxDurationMinutes: 60,
    });
    await Grant.create({
      subjectType: 'group',
      subjectId: group._id,
      resourceId: resource._id,
      level: 'read',
      createdBy: user._id,
    });

    const token = await signInAs(user);
    const res = await request(app)
      .get(`/access/check?resource=${resource._id}&level=read`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      allowed: true,
      level: 'read',
      reason: 'read via group Security',
    });
  });

  test('child group inherits grants from ancestor group', async () => {
    const engineering = await Group.create({ name: 'Engineering' });
    const platform = await Group.create({ name: 'Platform', parentId: engineering._id });
    const user = await User.create({
      email: 'plat@example.com',
      name: 'Platform Eng',
      groupIds: [platform._id],
    });
    const resource = await Resource.create({
      name: 'k8s-staging',
      address: '10.0.2.10:6443',
      environment: 'staging',
      maxDurationMinutes: 120,
    });
    await Grant.create({
      subjectType: 'group',
      subjectId: engineering._id,
      resourceId: resource._id,
      level: 'admin',
      createdBy: user._id,
    });

    const token = await signInAs(user);
    const res = await request(app)
      .get(`/access/check?resource=${resource._id}&level=admin`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.allowed).toBe(true);
    expect(res.body.level).toBe('admin');
    expect(res.body.reason).toContain('inherited from Engineering');
  });

  test('highest level wins across multiple grants for the same resource', async () => {
    const engineering = await Group.create({ name: 'Engineering' });
    const platform = await Group.create({ name: 'Platform', parentId: engineering._id });
    const user = await User.create({
      email: 'multi@example.com',
      name: 'Multi User',
      groupIds: [platform._id],
    });
    const resource = await Resource.create({
      name: 'db-dev',
      address: '10.0.3.1:5432',
      environment: 'dev',
      maxDurationMinutes: 240,
    });

    await Grant.create({
      subjectType: 'group',
      subjectId: engineering._id,
      resourceId: resource._id,
      level: 'read',
      createdBy: user._id,
    });
    await Grant.create({
      subjectType: 'group',
      subjectId: platform._id,
      resourceId: resource._id,
      level: 'write',
      createdBy: user._id,
    });

    const token = await signInAs(user);
    const meRes = await request(app)
      .get('/access/me')
      .set('Authorization', `Bearer ${token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.entitlements).toHaveLength(1);
    expect(meRes.body.entitlements[0].level).toBe('write');
  });

  test('expired and revoked grants are ignored', async () => {
    const user = await User.create({ email: 'exp@example.com', name: 'Exp User' });
    const admin = await User.create({
      email: 'admin@example.com',
      name: 'Admin',
      role: 'admin',
    });
    const resource = await Resource.create({
      name: 'redis-dev',
      address: '10.0.3.2:6379',
      environment: 'dev',
      maxDurationMinutes: 60,
    });

    await Grant.create({
      subjectType: 'user',
      subjectId: user._id,
      resourceId: resource._id,
      level: 'admin',
      expiresAt: new Date(Date.now() - 60_000),
      createdBy: admin._id,
    });

    const activeGrant = await Grant.create({
      subjectType: 'user',
      subjectId: user._id,
      resourceId: resource._id,
      level: 'read',
      createdBy: admin._id,
    });

    const userToken = await signInAs(user);
    const adminToken = await signInAs(admin);

    const beforeRevoke = await request(app)
      .get(`/access/check?resource=${resource._id}&level=read`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(beforeRevoke.body.allowed).toBe(true);

    const revokeRes = await request(app)
      .delete(`/grants/${activeGrant._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(revokeRes.status).toBe(200);

    const afterRevoke = await request(app)
      .get(`/access/check?resource=${resource._id}&level=read`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(afterRevoke.body).toEqual({
      allowed: false,
      level: null,
      reason: 'no grant',
    });
  });

  test('disabled resource is denied even when user has an active grant', async () => {
    const user = await User.create({ email: 'res@example.com', name: 'Res User' });
    const resource = await Resource.create({
      name: 'legacy-app',
      address: '10.0.9.9:8080',
      environment: 'prod',
      maxDurationMinutes: 30,
      status: 'disabled',
    });
    await Grant.create({
      subjectType: 'user',
      subjectId: user._id,
      resourceId: resource._id,
      level: 'admin',
      createdBy: user._id,
    });

    const token = await signInAs(user);
    const res = await request(app)
      .get(`/access/check?resource=${resource._id}&level=read`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      allowed: false,
      level: null,
      reason: 'resource is disabled',
    });
  });

  test('group cycle is rejected with 400', async () => {
    const admin = await User.create({
      email: 'cycleadmin@example.com',
      name: 'Admin',
      role: 'admin',
    });
    const token = await signInAs(admin);

    const groupA = await Group.create({ name: 'GroupA' });
    const groupB = await Group.create({ name: 'GroupB', parentId: groupA._id });

    const res = await request(app)
      .patch(`/groups/${groupA._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ parentId: groupB._id.toString() });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('cycle');
  });

  test('level enforcement denies insufficient level on check and demo routes', async () => {
    const user = await User.create({ email: 'level@example.com', name: 'Level User' });
    const resource = await Resource.create({
      name: 'api-prod',
      address: '10.0.4.1:443',
      environment: 'prod',
      maxDurationMinutes: 60,
    });
    await Grant.create({
      subjectType: 'user',
      subjectId: user._id,
      resourceId: resource._id,
      level: 'read',
      createdBy: user._id,
    });

    const token = await signInAs(user);

    const checkWrite = await request(app)
      .get(`/access/check?resource=${resource._id}&level=write`)
      .set('Authorization', `Bearer ${token}`);
    expect(checkWrite.status).toBe(200);
    expect(checkWrite.body.allowed).toBe(false);
    expect(checkWrite.body.level).toBe('read');

    const demoRead = await request(app)
      .get(`/demo/${resource._id}/read`)
      .set('Authorization', `Bearer ${token}`);
    expect(demoRead.status).toBe(200);

    const demoWrite = await request(app)
      .post(`/demo/${resource._id}/write`)
      .set('Authorization', `Bearer ${token}`);
    expect(demoWrite.status).toBe(403);
  });
});
