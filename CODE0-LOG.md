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