# 0001: Architecture and tooling

Date: 2026-12-01
Status: Accepted

## Context

A TypeScript backend reference with the same domain and API contract as the FastAPI starter,
so the two can be compared and the React starter can use either. It has to stay small enough
to read in an afternoon.

## Decisions

**Express 5.** Async handlers that throw now reach the error middleware without wrappers,
which removes the most common Express 4 bug (unhandled promise rejections).

**ESM only (`"type": "module"`, `NodeNext`).** Matches where Node is going. The cost: local
imports need a `.js` extension. No path aliases, because they need extra runtime tooling in
ESM and relative paths are short in this layout.

**TypeScript 6.0, not 7.0.** TypeScript 7 is the new native compiler. typescript-eslint's
type-aware rules depend on the TypeScript JavaScript API, so this stays on 6.x until the
lint tooling officially supports 7.

**Drizzle over Prisma.** The schema is TypeScript, queries read like SQL, there's no
generated client or engine binary, and the migrations are plain SQL files to review. Prisma
has a nicer high-level API but hides more of what runs.

**Enums as VARCHAR + CHECK constraint**, like the FastAPI starter, so adding a status is a
simple migration.

**Factories instead of a DI container.** `createApp({ env, db })` and `authRouter({ db, env })`
make dependencies explicit and tests trivial. The NestJS starter is where a container belongs.

**Modules by feature** (`modules/tickets/{routes,service,repository,schemas}`): routes parse
and respond, services hold rules and permissions, repositories hold queries.

**Zod for both env and request validation**, with one `parse()` helper that turns issues into
`fieldErrors`. That gives the same error shape as the FastAPI starter, so the React form code
works against either backend.

**jose for JWT and @node-rs/argon2 for passwords.** Both are maintained and have no native
build step (argon2 ships prebuilt binaries).

**Tests on real PostgreSQL with truncation.** Simpler than per-test transactions with a pool,
and it catches PostgreSQL-specific behaviour. The cost: test files run one at a time.

**ESLint `strictTypeChecked`**, with `no-floating-promises` as an error: an un-awaited
promise in a server is a silent failure.

## Consequences

- PostgreSQL is required for the tests.
- Imports need `.js` extensions.
- The login rate limiter is in memory and must move to Redis before running several instances.
