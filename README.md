# Krikbuzz Live

Real-time cricket match centre built for the India AI Open hackathon.

## Current Status

**Phase 2 (Database Foundation) Implemented** — Complete PostgreSQL + Prisma 7 relational schema, connection pooling (`pg.Pool` + `@prisma/adapter-pg`), transaction utilities, repository layer (`User`, `Match`, `Innings`, `Ball`, `Prediction`), SQL migration with CHECK constraints & partial unique index, idempotent `demo` match seed script, and integration tests.

See [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md) for the full phase-by-phase breakdown.

## Tech Stack

- **Runtime & Framework**: Node.js (LTS), Express.js, TypeScript (strict mode)
- **Database & ORM**: PostgreSQL 16, Prisma ORM (`7.10.1`), `@prisma/adapter-pg`, `pg`
- **Validation & Config**: Zod, dotenv
- **Logging**: Pino (`pino`, `pino-http`, `pino-pretty`)
- **Security**: Helmet, CORS, Argon2 (for admin seed hashing)
- **Testing**: Vitest, Supertest
- **Infrastructure (Docker)**: PostgreSQL 16, Redis 7

Planned for subsequent phases: JWT + Argon2 auth endpoints, cricket simulator, native WebSocket (`ws`), Redis Pub/Sub, predictions & leaderboard APIs, fan chat, AI commentary/moderation/Q&A, Swagger/OpenAPI.

## Setup & Running Locally

### 1. Environment Variables

```bash
cp backend/.env.example backend/.env
```

Set `DATABASE_URL` (and `TEST_DATABASE_URL` for integration tests). To optionally seed an admin user, set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (minimum 12 characters).

### 2. Start PostgreSQL & Redis

Using Docker Compose:

```bash
docker compose up -d
```

### 3. Install Dependencies, Migrate & Seed

```bash
cd backend
npm install
npm run db:generate
npm run db:migrate:dev
npm run db:seed
```

For production deployments, apply committed migrations without resetting data:

```bash
npm run db:migrate:deploy
```

### 4. Run Server & Tests

From `backend/`:

- `npm run dev` — Start development server with hot reload (`tsx watch`)
- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`)
- `npm run build` — Compile TypeScript to `dist/`
- `npm start` — Run compiled production build (`node dist/server.js`)
- `npm test` — Run all Vitest tests (set `TEST_DATABASE_URL` to execute PostgreSQL integration tests)

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Layered backend architecture, ER diagram, constraints & indexing strategy
- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) — Official API and WebSocket contract
- [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md) — Phase tracking and implementation log
