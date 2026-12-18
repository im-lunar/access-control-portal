# PLAN.md: Access Control Portal (MERN)

Build plan for the coding agent (Code0). Read this whole file before writing code, then work **one phase at a time**.

## 0. Ground rules for the agent

1. The developer must be able to explain every line. Prefer simple, readable code over clever code. After each phase, give a short explanation of what you built and why, and stop.
2. Work in small steps. Do one task, run the tests, then move to the next.
3. Never hardcode secrets. Use `.env` and commit a `.env.example`.
4. Every endpoint validates input (zod) and returns errors in one consistent shape: `{ "error": "message", "details": ... }`.
5. Keep business logic in `services/`, not in controllers. Controllers only parse the request, call a service, and send the response.
6. Write tests with each feature, not at the end.
7. Do not copy code from any other repository. This is an original implementation.
8. Do not add features that are not in this file. If something seems missing, ask.

## 1. What we are building

A web app that decides **who can access which resources**, through groups, grants, and passwordless sign-in, with a tamper-evident audit log.

Inspired by the group-based entitlement idea in Frigga's Dvarpala. It models the access *decision* layer only. It does not create VPN tunnels or enforce anything on a real network (state this in the README).

**Stack:** MongoDB, Express, React (Vite), Node 20. Libraries: mongoose, zod, jsonwebtoken, express-rate-limit, helmet, cors, dotenv, node-cron, jest, supertest, mongodb-memory-server. Client: react-router-dom, axios, Tailwind.

## 2. Folder structure

```
/server
  src/
    config/       env.js, db.js
    models/       User, Group, Resource, Grant, OtpCode, Session, AccessRequest, AuditLog
    services/     authService, entitlementService, auditService, requestService, sweeperService
    controllers/  auth, users, groups, resources, grants, access, requests, audit
    routes/       one file per controller + index.js
    middleware/   auth.js, requireRole.js, validate.js, errorHandler.js
    utils/        AppError.js, hash.js, seed.js
    app.js        builds the express app (no listen)
    server.js     connects DB, starts cron, listens
  tests/
/client
  src/ api/ components/ pages/ hooks/
README.md
CODE0_LOG.md
PLAN.md
```

## 3. Data models

All money-like or level values are validated by enums. All documents have timestamps.

- **User**: `email` (unique, lowercase), `name`, `status` (`active|disabled`), `role` (`user|approver|admin`), `groupIds: [ObjectId]`
- **Group**: `name` (unique), `parentId` (nullable). Groups nest. Parent changes must not create a cycle.
- **Resource**: `name` (unique), `address` (string), `environment` (`dev|staging|prod`), `maxDurationMinutes` (for temporary access), `status` (`active|disabled`)
- **Grant**: `subjectType` (`group|user`), `subjectId`, `resourceId`, `level` (`read|write|admin`), `expiresAt` (nullable), `revokedAt` (nullable), `createdBy`
  - A grant to a user is how approved temporary access is stored.
- **OtpCode**: `userId`, `codeHash`, `expiresAt`, `attempts`, `usedAt`
- **Session**: `userId`, `expiresAt`, `revokedAt`, `userAgent`, `ip`
- **AccessRequest**: `requesterId`, `resourceId`, `level`, `reason` (min 10 chars), `durationMinutes`, `status` (`pending|approved|rejected|expired|revoked`), `reviewedBy`, `reviewedAt`, `grantId`, `expiresAt`
- **AuditLog**: `seq` (unique, incrementing), `actorId`, `action`, `targetType`, `targetId`, `details`, `at`, `prevHash`, `hash`

Indexes: `User.email`, `Grant(subjectType, subjectId)`, `Grant.resourceId`, `AuditLog.seq` (unique), `Session.userId`.

## 4. Core behaviours (the hard parts)

### 4.1 Passwordless sign-in (OTP)
- `POST /auth/request-code {email}` always returns 200 with a generic message (no user enumeration). If the user exists and is active, create a 6-digit code, store only its **hash** (HMAC with a server secret), expiry 10 minutes. In dev, print the code to the server console. Rate-limit this route.
- `POST /auth/verify-code {email, code}`: reject if expired, used, wrong, or attempts >= 5. On success mark used, create a Session (8h), and return a JWT containing `userId` and `sessionId`.
- The auth middleware checks on **every request** that the session exists, is not revoked, and is not expired, and that the user is `active`. This makes revocation immediate.

### 4.2 Entitlement resolver (`entitlementService`)
Input: `userId`. Output: list of `{ resourceId, level, via }`.

Rules:
1. Collect the user's groups, then add all **ancestor** groups (walk `parentId` upward; guard against cycles). A member of a child group inherits grants made to its ancestors.
2. Collect grants where the subject is any of those groups or the user directly.
3. Ignore grants that are revoked or expired (`expiresAt <= now`), and ignore disabled resources and disabled users.
4. If several grants hit the same resource, the **highest level wins** (`read < write < admin`). Record which grant or group it came from in `via`.

`check(userId, resourceId, requiredLevel='read')` returns `{ allowed, level, reason }`. Reasons must be human readable, for example `"admin via group Platform (inherited from Engineering)"` or `"no grant"`.

### 4.3 Level enforcement
Levels must actually be enforced, not only stored. `GET /access/check` accepts `?level=write` and denies if the effective level is lower. Add a small demo route set that uses it (see section 5).

### 4.4 Temporary access
- A user requests access to a resource: level, duration (must be <= `resource.maxDurationMinutes`), reason.
- Reject if the user already has an equal or higher level, or has a pending request for the same resource.
- An `approver` or `admin` approves or rejects. **Nobody can review their own request.**
- Approving creates a user-subject Grant with `expiresAt = now + duration`.
- Revoke sets `revokedAt` on the grant and marks the request `revoked`. Effective immediately.
- **Expiry never depends on timers.** The resolver compares `expiresAt` to `now`. A `node-cron` sweeper runs every minute to mark requests `expired` and write audit entries. The sweeper is housekeeping only.
- Valid transitions: `pending -> approved | rejected`, `approved -> expired | revoked`. Enforce them in one function and reject everything else.

### 4.5 Tamper-evident audit log (`auditService`)
- `append(entry)` writes one log row. `hash = sha256(prevHash + canonicalJSON({seq, actorId, action, targetType, targetId, details, at}))`. Canonical JSON means keys in a fixed order.
- `seq` is assigned as last seq + 1, protected by the unique index. On a duplicate key error, retry a few times.
- `verify()` walks the chain in order, recomputes every hash, and returns `{ valid, checked, brokenAtSeq }`.
- Log: sign-in success and failure, session revoke, user/group/resource/grant create, update and delete, every request transition.
- Audit entries are never updated or deleted through the API.

## 5. API

Auth: `POST /auth/request-code`, `POST /auth/verify-code`, `POST /auth/logout`, `GET /auth/me`

Admin only: CRUD for `/users`, `/groups`, `/resources`, `/grants`. `PATCH /users/:id/groups`. `GET /sessions`, `DELETE /sessions/:id`.

Any signed-in user:
- `GET /access/me` (effective access list)
- `GET /access/check?resource=ID&level=read`
- `POST /requests`, `GET /requests/mine`

Approver or admin: `GET /requests?status=pending`, `POST /requests/:id/approve`, `POST /requests/:id/reject`, `POST /requests/:id/revoke`

Audit (admin): `GET /audit?actor=&action=&from=&to=&page=`, `GET /audit/verify`

Level demo (optional, small): `GET /demo/:resourceId/read`, `POST /demo/:resourceId/write`, `DELETE /demo/:resourceId/admin` each guarded by the matching level. They return a simple message and exist to show enforcement.

## 6. Phases

Work through these in order. Each phase ends with passing tests and a short explanation to the developer.

### Phase 1: Foundation
- Project setup, env config, DB connection, `app.js`/`server.js` split, error handler, `AppError`, validate middleware
- All models with validation and indexes
- Seed script skeleton
- **Done when:** server starts, `GET /health` works, a test can connect to the in-memory DB

### Phase 2: Auth
- OTP request and verify, Session creation, JWT, auth and role middleware, logout, rate limits
- **Tests:** wrong code, expired code, reused code, 5-attempt lockout, disabled user, revoked session is rejected immediately

### Phase 3: Entitlement resolver and check endpoint
- Group nesting with cycle prevention, grants CRUD, resolver, `/access/me`, `/access/check`, level demo routes
- **Tests (most important):** direct group grant, inherited grant from parent, highest level wins, expired grant ignored, revoked grant ignored, disabled resource denied, group cycle rejected, level too low denied

### Phase 4: Admin CRUD
- Users, groups, resources, sessions endpoints with validation and role checks
- **Tests:** non-admin gets 403, validation errors return 400 in the standard shape

### Phase 5: Audit log
- `auditService`, hook it into auth and admin actions, `GET /audit`, `GET /audit/verify`
- **Tests:** chain verifies, editing one row directly in the DB makes `verify` fail and report the seq, concurrent appends keep a valid chain

### Phase 6: Temporary access
- Requests, approve, reject, revoke, state machine, sweeper
- **Tests:** self-approval blocked, duration over limit rejected, duplicate pending rejected, invalid transition rejected, expired request no longer grants access, revoke is immediate

### Phase 7: Frontend
Four pages only, plain Tailwind:
1. **Sign in:** email step then code step
2. **My access:** effective access list with level and source, plus a request-access form and my requests with a countdown for temporary access
3. **Admin:** tabs for users, groups (show the tree), resources, grants
4. **Audit and approvals:** pending requests with approve/reject, audit table with filters and a "Verify integrity" button
- Hide actions the user cannot use, and remember the server is the real enforcement.
- Show loading, empty and error states.

### Phase 8: Seed, docs, demo
- Seed script with fixed data: 8 users, nested groups (Engineering -> Platform, Engineering -> Web, Security), 8 resources across environments, grants at different levels, 2 pending requests, an already-expired one
- README (see section 8), screenshots, 2 to 3 minute demo video
- Final pass: run all tests, fresh clone setup test, remove dead code

## 7. Testing checklist

Use Jest, Supertest and mongodb-memory-server. Seed small fixtures inside each test file so tests stay independent. Target: every service function has tests, and every route has at least one success and one failure test. Run `npm test` before every commit.

## 8. README requirements

Project name and description, features, tech stack, architecture (folder layout plus a short diagram of the request flow: auth middleware -> role check -> service -> audit), setup and run steps (server, client, seed, tests), screenshots or demo link, **AI development experience** (3 to 5 specific Code0 tasks taken from `CODE0_LOG.md`, each with: the task, how Code0 helped, what the developer verified independently, the final outcome), and **known limitations**:
- Does not create or enforce real network access
- OTP is printed to the console unless a mail provider is configured
- No certificate or device management
- No email notifications
- Single-server audit chain (no distributed ordering)

## 9. Logging Code0 usage

After each real use of Code0, append to `CODE0_LOG.md`:

```
### <date> <short title>
- Prompt: ...
- What Code0 produced: ...
- What I changed or fixed: ...
- How I verified it independently (test, manual check, DB inspection): ...
- Outcome: ...
```

Be specific and honest. Include at least one entry where Code0's output needed correction.

## 10. Git workflow

Small commits with clear messages (`feat(auth): add otp verification`, `test(resolver): cover inherited grants`). Commit after every passing task. Public repo from day one, `.env` ignored.