# Access Control Portal

A MERN web application that decides **who can access which resources and at what permission level**, through nested groups, permission-level grants, passwordless OTP sign-in, temporary access approvals, and a tamper-evident audit log.

## Inspiration

This project was inspired by [Dvarpala](https://github.com/frigga-cloud/dvarpala), an open-source access management project by Frigga. While exploring Dvarpala, I became interested in its group-based entitlement model and managing resource access through user identities and group memberships. I built an independent MERN implementation of the **access-decision layer** with focus on:

- **Hierarchical group inheritance:** Grants made to parent groups propagate to child groups.
- **Permission-level enforcement:** Access decisions distinguish and enforce `read < write < admin`.
- **Temporary access workflows:** Users can request elevated access for a bounded duration, subject to approver/admin review.
- **Tamper-evident auditing:** Auth events, admin mutations, and request transitions are recorded in a SHA-256 hash chain.

> **Scope note:** This application models access-control decisions only. It does **not** create VPN tunnels, manage device certificates, or enforce access rules on a real network.

---

## Features and Functionality

### 1. Passwordless Sign-In (OTP + Database-Backed Sessions)
- Six-digit OTP generation using Node.js `crypto.randomInt`.
- OTPs are HMAC-SHA256 hashed with `OTP_SECRET` and verified in constant time (`crypto.timingSafeEqual`).
- Enforces 10-minute expiration, 30-second resend cooldown, 5-attempt lockout, and one-time usage (`usedAt`).
- `POST /auth/request-code` returns a generic `200` message to prevent email enumeration and is rate-limited (`express-rate-limit`).
- Successful verification creates a MongoDB `Session` record (8h expiry) and issues a JWT containing `userId` and `sessionId`.
- Auth middleware checks **both** the DB `Session` (`revokedAt`, `expiresAt`) and `User.status` (`active`) on every protected request so logout, session revocation, and user disabling take effect immediately.

### 2. Nested Groups and Entitlement Resolution
- Groups support parent-child nesting via `parentId`, with cycle prevention (`assertNoCycle`) on updates.
- Child groups inherit grants from all ancestor groups.
- Multiple applicable grants (direct user grants + inherited group grants) resolve by highest permission level (`read < write < admin`).
- The resolver returns a human-readable `via` explanation (for example, `admin via group Platform (inherited from Engineering)`).
- Expired grants, revoked grants, disabled users, and disabled resources are excluded from access decisions.

### 3. Permission-Level Enforcement
- Supports `read < write < admin`.
- `GET /access/check?resource=<id>&level=<level>` returns `{ allowed, level, reason }`.
- `/demo/:resourceId/read`, `/demo/:resourceId/write`, and `/demo/:resourceId/admin` demonstrate route-level enforcement (`403` when insufficient).

### 4. Temporary Access Requests and Expiry Sweeper
- Users request temporary access with a resource, level, duration (capped at `resource.maxDurationMinutes`), and reason (minimum 10 characters).
- Duplicate pending requests and requests for levels the user already holds are rejected (`409`).
- Approvers and admins can approve or reject requests; self-approval and self-rejection are blocked (`403`).
- Approval creates a user-level `Grant` with `expiresAt`; revocation sets `revokedAt` immediately.
- State machine:
  ```text
  pending ──► approved ──► expired
     │            │
     │            └──────► revoked
     └───────────────────► rejected
  ```
- A `node-cron` sweeper runs every minute for housekeeping (`approved -> expired`), while access enforcement always compares `expiresAt` against `now` in real time.

### 5. Tamper-Evident Audit Log
- Auth events, admin mutations, and request transitions append a hash-chained `AuditLog` entry:
  ```text
  hash = sha256(prevHash + canonicalJSON({ seq, actorId, action, targetType, targetId, details, at }))
  ```
- `seq` is protected by a unique index with automatic retry on concurrent writes (`11000` duplicate key).
- `GET /audit/verify` walks the chain in `seq` order and returns `{ valid, checked, brokenAtSeq }`.

---

## Technologies Used

| Layer | Technologies |
| :--- | :--- |
| Frontend | React 19, Vite 8, React Router 7, Axios, Tailwind CSS v4 |
| Backend | Node.js 20+, Express 5, Mongoose 9, Zod 4 |
| Auth & Security | `jsonwebtoken`, Node.js `crypto`, `helmet`, `cors`, `express-rate-limit` |
| Background Jobs | `node-cron` |
| Testing | Jest, Supertest, `mongodb-memory-server` |

---

## Application Architecture

![Access Control Portal System Design](./docs/architecture.jpg)

---

## API Overview

| Category | Endpoints | Access |
| :--- | :--- | :--- |
| Health & Auth | `GET /health`, `POST /auth/request-code`, `POST /auth/verify-code`, `POST /auth/logout`, `GET /auth/me` | Public / Signed-in |
| Access & Demo | `GET /access/me`, `GET /access/check`, `GET /demo/:resourceId/read`, `POST /demo/:resourceId/write`, `DELETE /demo/:resourceId/admin` | Signed-in (+ matching level for `/demo/*`) |
| Requests | `POST /requests`, `GET /requests/mine` | Signed-in |
| Approvals | `GET /requests`, `POST /requests/:id/approve`, `POST /requests/:id/reject`, `POST /requests/:id/revoke` | `approver` or `admin` |
| Admin CRUD | `/users`, `/groups`, `/resources`, `/grants`, `/sessions` | `admin` (`GET /resources` available to signed-in users) |
| Audit | `GET /audit`, `GET /audit/verify` | `admin` |


## Setup, Installation, and Running

### Prerequisites
- Node.js 20+
- npm
- MongoDB (local instance or MongoDB Atlas URI)

### 1. Clone the Repository
```bash
git clone https://github.com/im-lunar/access-control-portal.git
cd access-control-portal
```

### 2. Backend Setup
```bash
cd server
npm install
cp .env.example .env
```

Configure `server/.env`:
```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/access-control-portal
JWT_SECRET=replace-with-a-random-string-at-least-16-chars
OTP_SECRET=replace-with-another-random-string-16-chars
CLIENT_ORIGIN=http://localhost:5173
```

Seed the database:
```bash
npm run seed
```

Start the backend:
```bash
npm run dev
```
Health check: `GET http://localhost:5000/health`

### 3. Frontend Setup
In a second terminal:
```bash
cd client
npm install
npm run dev
```
Open `http://localhost:5173`. In `development`, requested 6-digit OTP codes are printed to the backend server console.

### 4. Run Backend Tests
```bash
cd server
npm test
```

### Seeded Demo Accounts
| Name | Email | Role | Group |
| :--- | :--- | :--- | :--- |
| Taylor Admin | `taylor.admin@example.com` | `admin` | `Engineering` |
| Sam Approver | `sam.approver@example.com` | `approver` | `Web` |
| Alex User | `alex.user@example.com` | `user` | `Platform` (child of `Engineering`) |
| Jordan Security | `jordan.security@example.com` | `user` | `Security` |
| Riley Disabled | `riley.disabled@example.com` | `user` (`disabled`) | `Platform` |

---

## Testing

Automated Jest + Supertest + `mongodb-memory-server` suites in `server/tests/`:
- `models.test.js`: Schema validation, defaults, enums, unique indexes, and TTL constraints across all 8 Mongoose models.
- `seed.test.js`: Idempotent seeding and expected nested group/grant fixtures.
- `auth.test.js`: OTP generation, 30s cooldown, 5-attempt lockout, expiry, one-time use, disabled user rejection, immediate logout/session revocation, Zod 400 error shape, and `requireRole` 403.
- `entitlement.test.js`: Direct group grants, ancestor inheritance, highest-level precedence, expired/revoked grant exclusion, disabled resource denial, group cycle rejection, and `/demo/*` level enforcement.

Temporary access workflows, approval/revocation transitions, and audit-chain verification were verified end-to-end through the API and React UI.

---

## Screenshots and Demo

- **Demo Video:** _Add your 2–3 minute walkthrough link here_
- **Screenshots:** _Add screenshots of Sign In, My Access, Admin (Group Tree & Grants), and Approvals & Audit ("Verify Integrity") here_

---

## AI Development Experience (Code0)

I used the **Code0 VS Code extension** (`frigga.code0`) during development and logged each session in [CODE0-LOG.md](./CODE0-LOG.md), reviewing and testing every generated change before merging:

1. **DB Model Schema Test Suite (`server/tests/models.test.js`)**
   - **How Code0 helped:** Generated 31 Jest tests covering all 8 Mongoose models (required fields, defaults, enums, unique indexes, and non-negative/TTL constraints) without modifying production schemas.
   - **Independently verified:** Code0 ran `npm test` from the repo root where no `package.json` existed; when I ran it in `server/`, tests failed due to a 5s `beforeAll` binary download timeout and a MongoDB driver `driver` metadata error under Jest. I raised `testTimeout` to `120000`, added `runtimeAdapters: { os: require('os') }` to `mongoose.connect`, inspected indexes in MongoDB Compass, and temporarily broke a schema rule to confirm tests caught it.
   - **Outcome:** 31/31 model schema tests passing as a regression guard for later phases.

2. **Idempotent Seed Utility & Seed Tests (`server/src/utils/seed.js`, `server/tests/seed.test.js`)**
   - **How Code0 helped:** Generated an idempotent upsert-based seed script and in-memory test covering nested groups (`Engineering -> Platform`, `Engineering -> Web`, `Security`), users across roles, resources across environments, and grants.
   - **Independently verified:** Fixed a `ReferenceError: mongod is not defined` (`mongoServer` vs `mongod.getUri()`) in `seed.test.js`, reviewed the initial fixtures and sent a follow-up prompt to add missing edge cases (parent-group grant, expired grant, revoked grant, disabled user/resource, `returnDocument: 'after'`), and ran `npm run seed` twice against MongoDB to confirm unchanged document counts.
   - **Outcome:** Repeatable seed fixtures that exercise inheritance, expiry, revocation, and disabled states out of the box.

3. **Additional Code0 Task _(e.g., Auth / Frontend / Bug Fix)_**
   - **How Code0 helped:** _Add your 3rd Code0 task from `CODE0-LOG.md` here._
   - **Independently verified:** _How you tested and validated it._
   - **Outcome:** _Final result._

---

## Known Limitations

- Models the access-decision layer only; does not create VPN tunnels or enforce rules on a real network.
- OTP codes are printed to the server console in `development` rather than sent through an external email provider.
- No device certificate or hardware identity management.
- No email notifications for temporary access approvals or rejections.
- Single-server audit chain: hash-chain verification detects modifications to existing entries, but an attacker with sufficient database privileges could rewrite the entire chain. External anchoring or independent append-only storage would be needed for stronger tamper resistance.