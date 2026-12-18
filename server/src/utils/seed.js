const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

const connectDb = require('../config/db');
const User = require('../models/User');
const Group = require('../models/Group');
const Resource = require('../models/Resource');
const Grant = require('../models/Grant');

async function seedData() {
  const engineering = await Group.findOneAndUpdate(
    { name: 'Engineering' },
    { $set: { parentId: null } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  );
  const platform = await Group.findOneAndUpdate(
    { name: 'Platform' },
    { $set: { parentId: engineering._id } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  );
  const web = await Group.findOneAndUpdate(
    { name: 'Web' },
    { $set: { parentId: engineering._id } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  );
  const security = await Group.findOneAndUpdate(
    { name: 'Security' },
    { $set: { parentId: null } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  );

  const userRecords = [
    {
      email: 'alex.user@example.com',
      name: 'Alex User',
      role: 'user',
      status: 'active',
      groupIds: [platform._id],
    },
    {
      email: 'sam.approver@example.com',
      name: 'Sam Approver',
      role: 'approver',
      status: 'active',
      groupIds: [web._id],
    },
    {
      email: 'taylor.admin@example.com',
      name: 'Taylor Admin',
      role: 'admin',
      status: 'active',
      groupIds: [engineering._id],
    },
    {
      email: 'jordan.security@example.com',
      name: 'Jordan Security',
      role: 'user',
      status: 'active',
      groupIds: [security._id],
    },
    {
      email: 'riley.disabled@example.com',
      name: 'Riley Disabled',
      role: 'user',
      status: 'disabled',
      groupIds: [platform._id],
    },
  ];
  const users = {};

  for (const user of userRecords) {
    users[user.email] = await User.findOneAndUpdate(
      { email: user.email },
      {
        $set: {
          name: user.name,
          role: user.role,
          status: user.status,
          groupIds: user.groupIds,
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );
  }

  const resourceRecords = [
    {
      name: 'Development Build Server',
      address: 'dev-build.example.com',
      environment: 'dev',
      maxDurationMinutes: 120,
      status: 'active',
    },
    {
      name: 'Staging API',
      address: 'staging-api.example.com',
      environment: 'staging',
      maxDurationMinutes: 120,
      status: 'active',
    },
    {
      name: 'Production Dashboard',
      address: 'production-dashboard.example.com',
      environment: 'prod',
      maxDurationMinutes: 60,
      status: 'active',
    },
    {
      name: 'Legacy Reports Server',
      address: 'legacy-reports.example.com',
      environment: 'dev',
      maxDurationMinutes: 60,
      status: 'disabled',
    },
  ];
  const resources = {};

  for (const resource of resourceRecords) {
    resources[resource.name] = await Resource.findOneAndUpdate(
      { name: resource.name },
      {
        $set: {
          address: resource.address,
          environment: resource.environment,
          maxDurationMinutes: resource.maxDurationMinutes,
          status: resource.status,
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );
  }

  const grantRecords = [
    {
      subjectType: 'group',
      subjectId: engineering._id,
      resourceId: resources['Production Dashboard']._id,
      level: 'read',
      createdBy: users['taylor.admin@example.com']._id,
      expiresAt: null,
      revokedAt: null,
    },
    {
      subjectType: 'group',
      subjectId: security._id,
      resourceId: resources['Production Dashboard']._id,
      level: 'admin',
      createdBy: users['taylor.admin@example.com']._id,
      expiresAt: null,
      revokedAt: null,
    },
    {
      subjectType: 'group',
      subjectId: platform._id,
      resourceId: resources['Staging API']._id,
      level: 'write',
      createdBy: users['taylor.admin@example.com']._id,
      expiresAt: null,
      revokedAt: null,
    },
    {
      subjectType: 'group',
      subjectId: web._id,
      resourceId: resources['Development Build Server']._id,
      level: 'read',
      createdBy: users['taylor.admin@example.com']._id,
      expiresAt: null,
      revokedAt: null,
    },
    {
      subjectType: 'user',
      subjectId: users['alex.user@example.com']._id,
      resourceId: resources['Production Dashboard']._id,
      level: 'admin',
      createdBy: users['taylor.admin@example.com']._id,
      expiresAt: new Date('2020-01-01T00:00:00.000Z'),
      revokedAt: null,
    },
    {
      subjectType: 'user',
      subjectId: users['sam.approver@example.com']._id,
      resourceId: resources['Production Dashboard']._id,
      level: 'write',
      createdBy: users['taylor.admin@example.com']._id,
      expiresAt: null,
      revokedAt: new Date('2020-01-01T00:00:00.000Z'),
    },
    {
      subjectType: 'group',
      subjectId: platform._id,
      resourceId: resources['Legacy Reports Server']._id,
      level: 'read',
      createdBy: users['taylor.admin@example.com']._id,
      expiresAt: null,
      revokedAt: null,
    },
  ];

  for (const grant of grantRecords) {
    await Grant.findOneAndUpdate(
      {
        subjectType: grant.subjectType,
        subjectId: grant.subjectId,
        resourceId: grant.resourceId,
      },
      {
        $set: {
          level: grant.level,
          createdBy: grant.createdBy,
          expiresAt: grant.expiresAt,
          revokedAt: grant.revokedAt,
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );
  }
}

async function runSeed() {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });

  try {
    if (!process.env.MONGO_URI) {
      throw new Error('MONGO_URI is required to seed demo data.');
    }

    await connectDb(process.env.MONGO_URI);
    await seedData();
    console.log('Demo data seeded successfully.');
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  runSeed().catch((error) => {
    console.error('Failed to seed demo data:', error.message);
    process.exitCode = 1;
  });
}

module.exports = seedData;
