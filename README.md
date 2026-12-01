# express-ts-starter

Reference backend starter: **Node.js 22, TypeScript (strict), Express 5, Zod, PostgreSQL,
Drizzle ORM, JWT auth, Pino, Vitest + Supertest**.

Same demo domain and API contract as
[fastapi-starter](https://github.com/Best-Verie/fastapi-starter), so the two can be compared
side by side, and either can serve
[react-ts-starter](https://github.com/Best-Verie/react-ts-starter).

## Requirements

- Node.js 22+ (`.nvmrc`)
- PostgreSQL 16: either Docker (`compose.yaml`) or a local install

## Quick start

```bash
npm install
cp .env.example .env              # PowerShell: Copy-Item .env.example .env
# edit .env: set JWT_SECRET (the command is in the file) and DATABASE_URL

docker compose up -d db           # or use your own PostgreSQL (see below)
npm run db:migrate                # create the tables
SEED_USER_PASSWORD='choose-a-long-password' npm run db:seed
npm run dev                       # http://localhost:3000
```

PowerShell sets the seed password like this:

```powershell
$env:SEED_USER_PASSWORD = 'choose-a-long-password'; npm run db:seed
```

Try it:

```bash
curl -s -X POST localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"agent@example.com","password":"choose-a-long-password"}'
# then: curl localhost:3000/api/v1/tickets -H "Authorization: Bearer <accessToken>"
```

### Using a local PostgreSQL instead of Docker

```sql
CREATE ROLE tickets LOGIN PASSWORD 'tickets';
CREATE DATABASE tickets OWNER tickets;
CREATE DATABASE tickets_test OWNER tickets;
```

If port 5432 is already used by a local PostgreSQL and you still want Docker, set
`POSTGRES_PORT=5433` in `.env` and use port 5433 in both database URLs.

## Configuration

Everything is validated by Zod in `src/config/env.ts`. The app refuses to start with a clear
message if something is missing or invalid.

| Variable                   | Required | Default                      | Notes                                       |
| -------------------------- | -------- | ---------------------------- | ------------------------------------------- |
| `JWT_SECRET`               | **yes**  | none                         | At least 32 characters                      |
| `DATABASE_URL`             | no       | `...@localhost:5432/tickets` |                                             |
| `TEST_DATABASE_URL`        | no       | `.../tickets_test`           | Tests only. Name must end in `_test`        |
| `PORT`                     | no       | `3000`                       |                                             |
| `CORS_ORIGINS`             | no       | `http://localhost:5173`      | Comma-separated                             |
| `TRUST_PROXY_HOPS`         | no       | `0`                          | Number of proxies in front, for `req.ip`    |
| `ACCESS_TOKEN_TTL_MINUTES` | no       | `15`                         |                                             |
| `REFRESH_TOKEN_TTL_DAYS`   | no       | `14`                         |                                             |
| `REFRESH_COOKIE_SECURE`    | no       | `true`                       | `false` only for plain-HTTP local dev       |
| `LOGIN_MAX_FAILURES`       | no       | `5`                          | Per email + IP, per `LOGIN_LOCKOUT_MINUTES` |
| `LOG_LEVEL`                | no       | `info`                       | `silent` in tests                           |

## Scripts

| Script                | What it does                                     |
| --------------------- | ------------------------------------------------ |
| `npm run dev`         | Dev server with reload (tsx), reads `.env`       |
| `npm run build`       | Compile to `dist/`                               |
| `npm start`           | Run the compiled server                          |
| `npm test`            | Vitest + Supertest against PostgreSQL            |
| `npm run typecheck`   | `tsc`, strict                                    |
| `npm run lint`        | ESLint with type-aware `strictTypeChecked` rules |
| `npm run format`      | Prettier                                         |
| `npm run db:generate` | New migration from changes in `src/db/schema.ts` |
| `npm run db:migrate`  | Apply migrations                                 |
| `npm run db:check`    | Check the migration history is consistent        |
| `npm run db:studio`   | Browse the database (Drizzle Studio)             |
| `npm run db:seed`     | Demo users and tickets                           |

## Architecture

```
src/
  server.ts            starts the HTTP server, graceful shutdown (closes the pool)
  app.ts               createApp({ env, db }): middleware order, routers, error handlers
  config/env.ts        Zod-validated settings
  db/                  schema (tables), client (pool), migrate
  lib/                 errors, Zod parse helper, logger, login rate limiter
  middleware/          request ID + access log, auth (requireAuth/requireRoles), errors
  modules/
    auth/              routes, service, schemas, tokens (jose), password (argon2)
    tickets/           routes, service, repository, schemas
    users/             repository, routes
    health/            /health, /health/ready
  scripts/             migrate, seed
drizzle/               generated SQL migrations (commit them)
tests/                 API tests (Supertest), unit tests, helpers
```

**Request flow:** router → `parse(schema, input)` → service (rules, permissions,
transactions) → repository (Drizzle queries) → PostgreSQL. Services throw `AppError`
subclasses and never touch `res`. Express 5 sends errors thrown in async handlers to
`errorHandler`, which returns one JSON shape for everything:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Request validation failed.",
    "fieldErrors": { "title": "Too small: expected string to have >=5 characters" },
    "requestId": "832e1b51-..."
  }
}
```

**Dependency injection without a container:** `createApp` receives `env` and `db`, and each
router factory receives what it needs. Tests build the app with a test database and a silent
logger. There's no global state to reset.

## API

| Method | Path                       | Who            | Notes                                                   |
| ------ | -------------------------- | -------------- | ------------------------------------------------------- |
| POST   | `/api/v1/auth/register`    | anyone         | Creates a `member`                                      |
| POST   | `/api/v1/auth/login`       | anyone         | Access token in body, refresh token in cookie           |
| POST   | `/api/v1/auth/refresh`     | refresh cookie | Rotates the refresh token                               |
| POST   | `/api/v1/auth/logout`      | anyone         | Revokes the token family, clears the cookie             |
| GET    | `/api/v1/auth/me`          | logged in      |                                                         |
| GET    | `/api/v1/tickets`          | logged in      | `q, status, priority, assigneeId, sort, page, pageSize` |
| POST   | `/api/v1/tickets`          | logged in      |                                                         |
| GET    | `/api/v1/tickets/:id`      | owner or staff | 404 for other members' tickets                          |
| PATCH  | `/api/v1/tickets/:id`      | owner or staff | Members: title/description/priority while open          |
| DELETE | `/api/v1/tickets/:id`      | admin          |                                                         |
| GET    | `/api/v1/users/assignable` | agent, admin   | For the assignee picker                                 |
| GET    | `/health`, `/health/ready` | anyone         | Liveness and readiness                                  |

`sort` is one of `createdAt`, `updatedAt`, `priority`, with `-` for descending
(default `-createdAt`). Roles: **member**, **agent**, **admin**.

## Auth in short

- Passwords: Argon2id (`@node-rs/argon2`). Unknown email and wrong password take the same
  time and return the same message.
- Access token: HS256 JWT (`jose`), 15 minutes, `Authorization: Bearer ...`. Keep it in
  memory on the client, not in localStorage.
- Refresh token: random, stored **hashed**, sent as an `HttpOnly`, `SameSite=Strict` cookie
  scoped to `/api/v1/auth`. Every refresh rotates it. Reusing an old one revokes the whole
  family. The row is locked (`SELECT ... FOR UPDATE`) so two parallel refreshes can't both win.
- `requireAuth` reloads the user on every request, so disabling an account works at once.
- Login is rate limited per email + IP.

## Testing

Tests run against real PostgreSQL. `tests/global-setup.ts` applies the migrations once.
Before each test every table is truncated, and test files run one at a time because they
share the database.

```bash
npm test
npx vitest run tests/tickets.test.ts -t "paginates"
```

The tests read `TEST_DATABASE_URL` from the shell, not from `.env`. The default matches
`compose.yaml`.

## Security checklist

- [x] No secrets in the repo. `JWT_SECRET` is required and `.env` is git-ignored
- [x] Helmet security headers, `x-powered-by` off, JSON bodies capped at 100 kB
- [x] Every input parsed with Zod. PATCH rejects unknown keys. `pageSize` capped at 100
- [x] Object-level access: members only see their own tickets (404, not 403)
- [x] Search escapes `%` and `_`. All SQL is parameterized by Drizzle
- [x] Authorization header, cookies and password fields are redacted in logs
- [x] 500 errors hide internals and log details with the request ID
- [x] Container runs as the non-root `node` user
- [ ] Rate limiter is per process (move it to Redis for several instances)
- [ ] No audit log of who changed what

## Troubleshooting

| Problem                                             | Fix                                                                  |
| --------------------------------------------------- | -------------------------------------------------------------------- |
| `Invalid environment variables: JWT_SECRET`         | Set `JWT_SECRET` in `.env` (32+ characters)                          |
| `password authentication failed for user "tickets"` | Wrong `DATABASE_URL`, or the role doesn't exist (see local Postgres) |
| `relation "..." does not exist`                     | Run `npm run db:migrate`                                             |
| `Refusing to run tests against "tickets"`           | `TEST_DATABASE_URL` must point at a database ending in `_test`       |
| CI fails with "Schema changed without a migration"  | Run `npm run db:generate` and commit the new file in `drizzle/`      |
| `ERR_MODULE_NOT_FOUND` for a local import           | ESM needs the `.js` extension in imports, even in `.ts` files        |
| Browser never sends the refresh cookie on `http://` | Set `REFRESH_COOKIE_SECURE=false` for local dev                      |

## Known limitations and next steps

- Drizzle migrations only go forward. Undo a change with a new migration.
- No idempotency keys on `POST /tickets`, so a retried request can create a duplicate.
- No OpenAPI document yet. The FastAPI starter has one built in. Here it would need
  `zod-to-openapi` or similar.
- No metrics or tracing export. Logs are JSON with request IDs.
- Docker files are checked by CI (`docker build`) but haven't been run on a developer machine.

## Decisions

See [docs/adr](docs/adr).
