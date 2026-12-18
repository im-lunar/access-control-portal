## Entry 1: Jest test suite for the eight Mongoose models
**Date:** 2026-12-18 | **Phase:** 1 (foundation)

**Task:** Cover all models (User, Group, Resource, Grant, OtpCode, Session,
AccessRequest, AuditLog) with automated tests before building features on top.

**Prompt / plan:** Asked Code0 to plan Jest tests for all eight CommonJS
Mongoose models using mongodb-memory-server, covering valid and invalid
documents, constraints, defaults, unique behaviour and indexes, inspecting
the project first and without changing production schemas. I revised the plan
once before approving it. I built it on a separate branch
(code0/c-users-itslu-code0-plans-model-tests).

**What Code0 produced:** server/tests/models.test.js, 31 tests, no changes to
src/ (confirmed with git status: only new files).

**What went wrong:**
1. Code0 ran `npm test` from the repo root, where there is no package.json,
   so it could not verify its own work and said so.
2. When I ran it from /server, all 31 tests failed. The first error showed a
   5-second hook timeout in beforeAll: the first run downloads a MongoDB binary.
   I raised Jest's testTimeout to 120000.
3. The next run failed on every test with "Missing required sub-document
   'driver'" at mongoose.connect. I traced it to a known bug in MongoDB driver
   7.6+ when running under Jest and fixed it by passing
   `runtimeAdapters: { os: require('os') }` in the test's connect call.

**How I verified:** [read every test; compared an index test with the Indexes
tab in Compass; temporarily weakened a schema rule (e.g. reason minlength) and
confirmed a test failed, then reverted]. Final run: 31/31 passing.

**What I changed myself:** the timeout config and the connect option.

**Outcome:** Reliable model tests that now guard later phases. Lesson: read the
first error, not the last, and check where an agent ran a command.

---


## Entry 2: Idempotent seed utility for demo data
**Date:** 2026-12-18 | **Phase:** 1 (foundation)

**Task:** Create repeatable demo data (users, nested groups, resources, grants)
so later features, especially the access-resolution logic, can be developed and
tested against realistic records.

**Prompt / plan:** Asked Code0 to inspect the project structure and PLAN.md
first, check whether a seed utility already existed, and then implement the
minimum: demo users with different roles, groups with a parent-child
relationship, resources across dev, staging and prod, representative grants,
no duplicates on repeat runs, existing models only, no hardcoded secrets, and
no authentication, access requests or audit logging. I told it not to claim
Phase 1 was complete until the checks passed. I revised the plan once
(deterministic upserts and the exact grant identity) before approving it, on a
separate branch (code0/c-users-itslu-code0-plans-phase1-seed).

**What Code0 produced:** server/src/utils/seed.js (upserts keyed by email for
users and by name for groups and resources, Platform and Web as children of
Engineering), server/tests/seed.test.js (in-memory test checking the seeded
relationships and unchanged counts on a second run), and a "seed" script in
server/package.json. No model files changed (confirmed with
`git diff main --stat`).

**What went wrong:**
1. Code0 again ran `npm test` from the repo root, where there is no
   package.json, so it could not verify its own work and reported the task as
   incomplete. [It then asked permission to run the command from /server; I
   allowed that single run rather than "Allow always".]
2. When I ran the suite from /server, the seed test failed with
   "ReferenceError: mongod is not defined". The test created the server as
   `mongoServer` but connected with `mongod.getUri()`.
3. My review found that the first version could not exercise the access logic
   I planned next: no grant to the parent group (so inheritance could not be
   tested), no expired or revoked grant, no disabled user or resource, grant
   identity included `level` (changing a level would create a duplicate), every
   run reset revokedAt and expiresAt to null, users were keyed by role (a second
   user with the same role would overwrite the first), and it used the
   deprecated `new: true` option in Mongoose 9. [I used a general AI assistant
   to help with this review.]
4. [I sent Code0 a follow-up prompt to add the missing cases: an Engineering
   grant, an admin grant for a Security group, one expired grant, one revoked
   grant, a disabled user, a disabled resource, grant identity without `level`,
   `returnDocument: 'after'`, a clear error if MONGO_URI is missing, and
   matching test assertions.]

**How I verified:** Read seed.js and the diff before running anything.
Ran `npm test` from /server myself. Ran `npm run seed` twice against my Atlas
dev database; both runs succeeded. [Compared document counts in Compass after
each run and they were unchanged. Checked that Platform and Web have
Engineering's _id as parentId, and found the expired grant, revoked grant,
disabled user and disabled resource.]

**What I changed myself:** Fixed the `mongod` variable name in the seed test.
[Added the database name to MONGO_URI so the data goes to
access-control-portal and not the default "test" database.] [Reviewed the plan
before approving it and declined "Allow always" on commands.]

**Outcome:** [A repeatable seed with a nested group tree and the edge cases
(expired, revoked, disabled) the resolver needs; merged to main.] Lessons:
agents repeat mistakes like running tests in the wrong directory, so verify
yourself; and review generated data for what later features need, not just for
whether it runs.