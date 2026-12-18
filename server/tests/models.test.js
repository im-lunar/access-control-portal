const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../src/models/User');
const Group = require('../src/models/Group');
const Resource = require('../src/models/Resource');
const Grant = require('../src/models/Grant');
const OtpCode = require('../src/models/OtpCode');
const Session = require('../src/models/Session');
const AccessRequest = require('../src/models/AccessRequest');
const AuditLog = require('../src/models/AuditLog');

const models = [
  User,
  Group,
  Resource,
  Grant,
  OtpCode,
  Session,
  AccessRequest,
  AuditLog,
];

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri(), { runtimeAdapters: { os: require('os') } });
  await Promise.all(models.map((model) => model.init()));
});

afterEach(async () => {
  await Promise.all(models.map((model) => model.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('User model', () => {
  it('creates a user and applies status and role defaults', async () => {
    const user = await User.create({ email: 'user@example.com', name: 'Test User' });

    expect(user.status).toBe('active');
    expect(user.role).toBe('user');
    expect(user.groupIds).toEqual([]);
  });

  it('requires email and name', () => {
    const error = new User({}).validateSync();

    expect(error.errors.email).toBeDefined();
    expect(error.errors.name).toBeDefined();
  });

  it('rejects invalid status and role values', () => {
    const error = new User({
      email: 'user@example.com',
      name: 'Test User',
      status: 'pending',
      role: 'owner',
    }).validateSync();

    expect(error.errors.status).toBeDefined();
    expect(error.errors.role).toBeDefined();
  });

  it('enforces the unique email index in MongoDB', async () => {
    await User.create({ email: 'user@example.com', name: 'First User' });

    await expect(
      User.create({ email: 'user@example.com', name: 'Second User' }),
    ).rejects.toMatchObject({ code: 11000 });

    const indexes = await User.collection.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { email: 1 }, unique: true }),
      ]),
    );
  });
});

describe('Group model', () => {
  it('creates a group with no parent by default', async () => {
    const group = await Group.create({ name: 'Engineering' });

    expect(group.parentId).toBeNull();
  });

  it('requires a name', () => {
    const error = new Group({}).validateSync();

    expect(error.errors.name).toBeDefined();
  });

  it('enforces the unique name index in MongoDB', async () => {
    await Group.create({ name: 'Engineering' });

    await expect(Group.create({ name: 'Engineering' })).rejects.toMatchObject({
      code: 11000,
    });

    const indexes = await Group.collection.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { name: 1 }, unique: true }),
      ]),
    );
  });
});

describe('Resource model', () => {
  const validResource = {
    name: 'Build Server',
    address: 'build.example.com',
    environment: 'dev',
    maxDurationMinutes: 60,
  };

  it('creates a resource and applies the active status default', async () => {
    const resource = await Resource.create(validResource);

    expect(resource.status).toBe('active');
  });

  it('requires name, address, environment, and maxDurationMinutes', () => {
    const error = new Resource({}).validateSync();

    expect(error.errors.name).toBeDefined();
    expect(error.errors.address).toBeDefined();
    expect(error.errors.environment).toBeDefined();
    expect(error.errors.maxDurationMinutes).toBeDefined();
  });

  it('rejects invalid environments and statuses', () => {
    const error = new Resource({
      ...validResource,
      environment: 'production',
      status: 'pending',
    }).validateSync();

    expect(error.errors.environment).toBeDefined();
    expect(error.errors.status).toBeDefined();
  });

  it('requires a positive integer maxDurationMinutes', () => {
    const tooSmall = new Resource({ ...validResource, maxDurationMinutes: 0 }).validateSync();
    const fractional = new Resource({ ...validResource, maxDurationMinutes: 1.5 }).validateSync();

    expect(tooSmall.errors.maxDurationMinutes).toBeDefined();
    expect(fractional.errors.maxDurationMinutes).toBeDefined();
  });

  it('enforces the unique name index in MongoDB', async () => {
    await Resource.create(validResource);

    await expect(Resource.create(validResource)).rejects.toMatchObject({ code: 11000 });

    const indexes = await Resource.collection.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { name: 1 }, unique: true }),
      ]),
    );
  });
});

describe('Grant model', () => {
  const validGrant = {
    subjectType: 'user',
    subjectId: new mongoose.Types.ObjectId(),
    resourceId: new mongoose.Types.ObjectId(),
    level: 'read',
    createdBy: new mongoose.Types.ObjectId(),
  };

  it('creates a grant with null expiration and revocation defaults', async () => {
    const grant = await Grant.create(validGrant);

    expect(grant.expiresAt).toBeNull();
    expect(grant.revokedAt).toBeNull();
  });

  it('requires subject type, subject ID, resource ID, level, and creator', () => {
    const error = new Grant({}).validateSync();

    expect(error.errors.subjectType).toBeDefined();
    expect(error.errors.subjectId).toBeDefined();
    expect(error.errors.resourceId).toBeDefined();
    expect(error.errors.level).toBeDefined();
    expect(error.errors.createdBy).toBeDefined();
  });

  it('rejects invalid subject types and grant levels', () => {
    const error = new Grant({
      ...validGrant,
      subjectType: 'team',
      level: 'owner',
    }).validateSync();

    expect(error.errors.subjectType).toBeDefined();
    expect(error.errors.level).toBeDefined();
  });

  it('creates the declared subject and resource indexes in MongoDB', async () => {
    const indexes = await Grant.collection.indexes();

    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { subjectType: 1, subjectId: 1 } }),
        expect.objectContaining({ key: { resourceId: 1 } }),
      ]),
    );
  });
});

describe('OtpCode model', () => {
  const validOtp = {
    userId: new mongoose.Types.ObjectId(),
    codeHash: 'hashed-code',
    expiresAt: new Date('2030-01-01T00:00:00.000Z'),
  };

  it('creates an OTP code with zero attempts and null usedAt defaults', async () => {
    const otp = await OtpCode.create(validOtp);

    expect(otp.attempts).toBe(0);
    expect(otp.usedAt).toBeNull();
  });

  it('requires userId, codeHash, and expiresAt', () => {
    const error = new OtpCode({}).validateSync();

    expect(error.errors.userId).toBeDefined();
    expect(error.errors.codeHash).toBeDefined();
    expect(error.errors.expiresAt).toBeDefined();
  });

  it('requires attempts to be non-negative', () => {
    const error = new OtpCode({ ...validOtp, attempts: -1 }).validateSync();

    expect(error.errors.attempts).toBeDefined();
  });

  it('does not create a TTL index', async () => {
    const indexes = await OtpCode.collection.indexes();

    expect(indexes.some((index) => index.expireAfterSeconds !== undefined)).toBe(false);
  });
});

describe('Session model', () => {
  const validSession = {
    userId: new mongoose.Types.ObjectId(),
    expiresAt: new Date('2030-01-01T00:00:00.000Z'),
  };

  it('creates a session with null optional fields by default', async () => {
    const session = await Session.create(validSession);

    expect(session.revokedAt).toBeNull();
    expect(session.userAgent).toBeNull();
    expect(session.ip).toBeNull();
  });

  it('requires userId and expiresAt', () => {
    const error = new Session({}).validateSync();

    expect(error.errors.userId).toBeDefined();
    expect(error.errors.expiresAt).toBeDefined();
  });

  it('creates the declared userId index in MongoDB', async () => {
    const indexes = await Session.collection.indexes();

    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { userId: 1 } }),
      ]),
    );
  });
});

describe('AccessRequest model', () => {
  const validRequest = {
    requesterId: new mongoose.Types.ObjectId(),
    resourceId: new mongoose.Types.ObjectId(),
    level: 'read',
    reason: 'Need access to complete work',
    durationMinutes: 30,
  };

  it('creates a request with pending and null optional-field defaults', async () => {
    const request = await AccessRequest.create(validRequest);

    expect(request.status).toBe('pending');
    expect(request.reviewedBy).toBeNull();
    expect(request.reviewedAt).toBeNull();
    expect(request.grantId).toBeNull();
    expect(request.expiresAt).toBeNull();
  });

  it('requires requester, resource, level, reason, and duration', () => {
    const error = new AccessRequest({}).validateSync();

    expect(error.errors.requesterId).toBeDefined();
    expect(error.errors.resourceId).toBeDefined();
    expect(error.errors.level).toBeDefined();
    expect(error.errors.reason).toBeDefined();
    expect(error.errors.durationMinutes).toBeDefined();
  });

  it('rejects invalid level and status values', () => {
    const error = new AccessRequest({
      ...validRequest,
      level: 'owner',
      status: 'cancelled',
    }).validateSync();

    expect(error.errors.level).toBeDefined();
    expect(error.errors.status).toBeDefined();
  });

  it('requires a reason of at least 10 characters', () => {
    const error = new AccessRequest({ ...validRequest, reason: 'Too short' }).validateSync();

    expect(error.errors.reason).toBeDefined();
  });

  it('requires a positive integer durationMinutes', () => {
    const tooSmall = new AccessRequest({ ...validRequest, durationMinutes: 0 }).validateSync();
    const fractional = new AccessRequest({ ...validRequest, durationMinutes: 2.5 }).validateSync();

    expect(tooSmall.errors.durationMinutes).toBeDefined();
    expect(fractional.errors.durationMinutes).toBeDefined();
  });
});

describe('AuditLog model', () => {
  const validAuditLog = {
    seq: 1,
    action: 'access.granted',
    targetType: 'Resource',
    prevHash: 'previous-hash',
    hash: 'current-hash',
  };

  it('creates an audit log with default timestamp, actor, target, and details', async () => {
    const auditLog = await AuditLog.create(validAuditLog);

    expect(auditLog.at).toBeInstanceOf(Date);
    expect(auditLog.actorId).toBeNull();
    expect(auditLog.targetId).toBeNull();
    expect(auditLog.details).toEqual({});
  });

  it('requires sequence, action, target type, previous hash, and hash', () => {
    const error = new AuditLog({}).validateSync();

    expect(error.errors.seq).toBeDefined();
    expect(error.errors.action).toBeDefined();
    expect(error.errors.targetType).toBeDefined();
    expect(error.errors.prevHash).toBeDefined();
    expect(error.errors.hash).toBeDefined();
  });

  it('enforces the unique sequence index in MongoDB', async () => {
    await AuditLog.create(validAuditLog);

    await expect(
      AuditLog.create({ ...validAuditLog, action: 'access.revoked' }),
    ).rejects.toMatchObject({ code: 11000 });

    const indexes = await AuditLog.collection.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { seq: 1 }, unique: true }),
      ]),
    );
  });
});
