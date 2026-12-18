const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../src/models/User');
const Group = require('../src/models/Group');
const Resource = require('../src/models/Resource');
const Grant = require('../src/models/Grant');
const seedData = require('../src/utils/seed');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri(), {
    runtimeAdapters: { os: require('os') },
  });
  await Promise.all([User, Group, Resource, Grant].map((model) => model.init()));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('seed utility', () => {
  it('creates access-resolution fixtures idempotently', async () => {
    await seedData();

    const firstCounts = {
      users: await User.countDocuments(),
      groups: await Group.countDocuments(),
      resources: await Resource.countDocuments(),
      grants: await Grant.countDocuments(),
    };

    expect(firstCounts).toEqual({
      users: 5,
      groups: 4,
      resources: 4,
      grants: 7,
    });

    const engineering = await Group.findOne({ name: 'Engineering' });
    const platform = await Group.findOne({ name: 'Platform' });
    const web = await Group.findOne({ name: 'Web' });
    const security = await Group.findOne({ name: 'Security' });
    expect(engineering.parentId).toBeNull();
    expect(platform.parentId.equals(engineering._id)).toBe(true);
    expect(web.parentId.equals(engineering._id)).toBe(true);
    expect(security.parentId).toBeNull();

    const alex = await User.findOne({ email: 'alex.user@example.com' });
    const sam = await User.findOne({ email: 'sam.approver@example.com' });
    const jordan = await User.findOne({ email: 'jordan.security@example.com' });
    const riley = await User.findOne({ email: 'riley.disabled@example.com' });
    expect(jordan.name).toBe('Jordan Security');
    expect(jordan.role).toBe('user');
    expect(jordan.groupIds).toContainEqual(security._id);
    expect(riley.status).toBe('disabled');
    expect(riley.groupIds).toContainEqual(platform._id);

    const production = await Resource.findOne({ name: 'Production Dashboard' });
    const legacy = await Resource.findOne({ name: 'Legacy Reports Server' });
    expect(legacy.environment).toBe('dev');
    expect(legacy.status).toBe('disabled');

    const expiredGrant = await Grant.findOne({
      subjectType: 'user',
      subjectId: alex._id,
      resourceId: production._id,
    });
    expect(expiredGrant.level).toBe('admin');
    expect(expiredGrant.expiresAt).toEqual(new Date('2020-01-01T00:00:00.000Z'));
    expect(expiredGrant.revokedAt).toBeNull();

    const revokedGrant = await Grant.findOne({
      subjectType: 'user',
      subjectId: sam._id,
      resourceId: production._id,
    });
    expect(revokedGrant.level).toBe('write');
    expect(revokedGrant.expiresAt).toBeNull();
    expect(revokedGrant.revokedAt).toEqual(new Date('2020-01-01T00:00:00.000Z'));

    const disabledResourceGrant = await Grant.findOne({
      subjectType: 'group',
      subjectId: platform._id,
      resourceId: legacy._id,
    });
    expect(disabledResourceGrant.level).toBe('read');

    await seedData();

    const secondCounts = {
      users: await User.countDocuments(),
      groups: await Group.countDocuments(),
      resources: await Resource.countDocuments(),
      grants: await Grant.countDocuments(),
    };

    expect(secondCounts).toEqual(firstCounts);
  });
});
