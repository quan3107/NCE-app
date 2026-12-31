# NCE App

[![CI](https://github.com/quan3107/NCE-app/actions/workflows/ci.yml/badge.svg)](https://github.com/quan3107/NCE-app/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0d9488.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6.svg)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933.svg)](https://nodejs.org/)

A full-stack English teaching and learning platform combining an **IELTS classroom workspace** with an ordered **New Concept English (NCE)** curriculum. Built with React, Express 5, TypeScript, Prisma 7, and PostgreSQL, featuring request-scoped row-level security, teacher-controlled AI feedback, and OpenAPI-backed contracts.

[Architecture](#architecture) · [Features](#features) · [AI Feedback Layer](#ai-feedback-layer) · [Quick Start](#quick-start) · [Testing](#testing) · [Documentation](#documentation)

---

## Architecture

```mermaid
flowchart LR
    Client["React 18 + Vite 8\n(Public / Student / Teacher / Admin)"]
    API["Express 5 REST API\n(/api/v1 + OpenAPI + Zod)"]
    DB[("PostgreSQL 16+\nPrisma 7 + RLS\n53 Models / 86 Migrations")]
    Jobs["pg-boss Workers\n(Reminders, AI Jobs, Cleanup)"]
    AI["OpenAI-Compatible\nProvider Routes"]
    R2["Cloudflare R2\n(Private Media & Uploads)"]
    Ext["Google OAuth & Brevo\n(Auth & Email)"]

    Client --> API
    API --> DB
    API --> Jobs
    Jobs --> DB
    Jobs --> AI
    API --> AI
    API --> R2
    API --> Ext
    Jobs --> Ext
```

---

## Features

| Role | Capabilities |
| :--- | :--- |
| **Public** | CMS-backed Home, About, and Contact pages, searchable course catalog, course detail pages, enquiry form, email/password auth, Google OAuth, and password recovery. |
| **Student** | Personalized dashboard, IELTS Reading/Listening/Writing/Speaking attempts, text/link/file submissions with pre-cutoff replacement, grades and feedback history, course announcements, notification preferences, and ordered NCE lesson paths. |
| **Teacher** | Course and roster management, co-teacher support, configurable course tabs, IELTS and generic assignment authoring with autosave and preview, rubric templates, version-aware submissions queue and grading, AI draft review, course analytics, and NCE lesson authoring. |
| **Admin** | Platform dashboard, user approvals and status management, courses and enrollments, CMS draft/publish/revision workflow, platform settings, descriptive analytics with CSV export, and audit logs. |

---

## AI Feedback Layer

AI assists grading and feedback while keeping scoring and publication authority inside the application:

1. **Deterministic Scoring First:** Objective Reading and Listening answers are scored deterministically against answer keys.
2. **Routed AI Generation:** Hosted OpenAI-compatible routes draft IELTS Writing feedback (premium tier) and Reading/Listening objective explanations (low-cost tier), with strict structured-output parsing that prevents the model from altering objective scores.
3. **Human-in-the-Loop Control:** Teachers can review, edit, approve, or reject AI writing drafts before publication, or enable provisional visibility per assignment policy.
4. **Offline Evaluation Harness:** Provider-free test fixtures and prompt contracts verify feedback formatting and regressions without hitting external APIs during CI.

See [AI Feedback Setup](docs/ai-feedback-setup.md) and [Prompt Contracts](docs/ai-feedback-prompts.md) for configuration details.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 8, TypeScript 5.9, React Router 6, TanStack Query 5, Tailwind CSS 4, Radix UI, Tiptap, Recharts |
| **Backend** | Node.js 20+ (CI on Node 24), Express 5, TypeScript, Zod, Pino, OpenAPI 3 |
| **Database** | PostgreSQL 16+, Prisma 7 (`@prisma/adapter-pg`), Row-Level Security (53 models, 18 enums, 86 migrations) |
| **Auth & Security** | Password login (`bcrypt`), Google OAuth (PKCE), RSA JWT access tokens, HTTP-only refresh cookies, Helmet, strict CORS |
| **Storage & Comms** | Cloudflare R2 (S3-compatible signed uploads and private downloads), mounted protected NCE audio, Brevo transactional email |
| **Background Jobs** | `pg-boss` workers for feedback processing, T-24h deadline reminders, announcements, and batched retention cleanup |
| **Testing & QA** | Vitest, Supertest, Node test runner + `c8`, Playwright E2E (real-backend, mocked, and synthetic cookie-race suites) |

---

## Quick Start

### Prerequisites

- **Node.js 20+** (Node 24 matches CI) and **npm**
- **PostgreSQL 16+** with `psql` / `createdb` access
- **OpenSSL** (for generating local RSA JWT keys)

### 1. Install Dependencies

```bash
npm ci --ignore-scripts
npm --prefix backend ci
npm --prefix frontend ci
```

### 2. Configure Environment Files

Use these files for development only. For the private Compose exercise and hosted
targets, see [environment isolation and required settings](deploy/environments.md).

```bash
cp backend/.env.example backend/.env
cp backend/.env.local.example backend/.env.local
```

Configure dedicated runtime roles in `backend/.env` (ports `3000` and `3010` support both Vite dev and Playwright E2E):

```dotenv
DATABASE_URL=postgres://nce_runtime:nce_runtime@localhost:5432/nce_app
JOB_DATABASE_URL=postgres://nce_job_runner:nce_job_runner@localhost:5432/nce_app
GOOGLE_REDIRECT_URI=http://localhost:4000/api/v1/auth/google/callback
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://127.0.0.1:3010
```

Keep owner-only database settings strictly in the gitignored `backend/.env.local`:

```dotenv
DIRECT_URL=postgres://postgres:postgres@localhost:5432/nce_app
# DIRECT_DATABASE_CA_CERT_PATH=/absolute/path/to/prod-ca-2021.crt
```

Create `frontend/.env` pointing to the versioned API base:

```dotenv
VITE_API_BASE_URL=http://localhost:4000/api/v1
```

### 3. Generate Local JWT Keys & Bootstrap PostgreSQL

```bash
mkdir -p backend/keys
openssl genrsa -out backend/keys/private.pem 2048
openssl rsa -in backend/keys/private.pem -pubout -out backend/keys/public.pem

createdb --host localhost --username postgres nce_app
```

Create the prerequisite database roles by following the [local database role bootstrap](backend/README.md#local-database-role-bootstrap), then install `pg-boss`, apply migrations, and seed data:

```bash
cd backend
npm run prisma:generate
npm run pgboss:install
npm run prisma:migrate
npm run seed:reference
NODE_ENV=development DEMO_SEED_CONFIRM_DATABASE=nce_app npm run seed:demo # destructive; local only
npm run verify:ielts-config
```

### 4. Run Backend & Frontend

```bash
# Terminal 1: API on http://localhost:4000 (health check: GET /health)
npm --prefix backend run dev

# Terminal 2: Web app on http://localhost:3000
npm --prefix frontend run dev
```

### Local Demo Accounts

Running `seed:demo` provisions realistic rosters, submissions, grades, and these local accounts:

| Role | Email | Password |
| :--- | :--- | :--- |
| Admin | `rosa.admin@ielts.local` | `Passw0rd!` |
| Teacher | `sarah.tutor@ielts.local` | `Passw0rd!` |
| Student | `amelia.chan@ielts.local` | `Passw0rd!` |

---

## Project Structure

```text
.
├── frontend/
│   ├── src/routes/          # Public, student, teacher, and admin route trees
│   ├── src/features/        # Domain modules (auth, courses, assignments, grading, NCE, analytics)
│   ├── src/components/      # Shared UI primitives, layouts, and marketing components
│   └── tests/               # Unit, component, and Playwright browser tests
├── backend/
│   ├── src/app.ts           # Express app, Helmet/CORS middleware, /health, /api/v1 mount
│   ├── src/server.ts        # HTTP bootstrap, readiness checks, and worker startup
│   ├── src/modules/         # 31 domain modules (routes, controllers, Zod schemas, services)
│   ├── src/prisma/          # Schema (53 models), 86 SQL migrations, generated client, seeds
│   ├── src/jobs/            # pg-boss workers (AI feedback, reminders, notifications, cleanup)
│   └── tests/               # Vitest + Supertest suites (1,132+ tests)
├── docs/
│   ├── openapi/             # OpenAPI 3 specification (docs/openapi/openapi.yaml)
│   └── *.md                 # Architecture, RLS boundary, migration governance, and QA records
└── .github/workflows/ci.yml # Full lint, typecheck, OpenAPI, migration replay, test & build CI
```

---

## Testing

The repository includes automated coverage across backend unit/integration tests, frontend unit/component tests, and Playwright E2E suites:

```bash
# Pre-PR static checks, unit tests, and builds
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend test
NCE_APPROVED_API_BASE_URL=https://api.example.test/api/v1 \
  VITE_API_BASE_URL=https://api.example.test/api/v1 npm --prefix frontend run build

npm --prefix backend run lint
npm --prefix backend run build
npm --prefix backend test
```

This synthetic build is for local checks only. For release builds, supply
`NCE_APPROVED_API_BASE_URL` independently from the selected environment's
approved record. Never derive it from `VITE_API_BASE_URL`. Set the latter to
the exact public HTTPS API base ending in `/api/v1`. Builds ignore dotenv
files and reject additional `VITE_*` settings. Keep the X-07 benchmark
output under `frontend/.cache/x07` out of releases.

Browser E2E suites (from repo root):

```bash
# Use a dedicated disposable demo API on isolated loopback. Start it
# with AUTH_IP_RATE_LIMIT_MAX_ATTEMPTS=100 for repeated role restores.
# Leave the frontend port free so the suite starts its own Vite server.
# Keep the normal deployment limits. See deploy/classroom/README.md.
npm --prefix frontend run e2e

# Opt-in mocked UI checks and synthetic cookie-race auth harness
npm --prefix frontend run e2e:mocked
npm --prefix frontend run e2e:synthetic
```

> **Note:** Set `PLAYWRIGHT_TEST_PASSWORD` (or role-specific `PLAYWRIGHT_ADMIN_PASSWORD`, `PLAYWRIGHT_TEACHER_PASSWORD`, `PLAYWRIGHT_STUDENT_PASSWORD`) when running real-backend E2E checks.

<details>
<summary><b>All Frontend &amp; Backend Commands</b></summary>

#### Frontend (`frontend/`)

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Vite dev server on port `3000` |
| `npm run build` | Production build into `frontend/build` |
| `npm run lint` | Run ESLint with zero warnings allowed |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run frontend test suites |
| `npm run test:coverage` | Run frontend tests with `c8` coverage |

#### Backend (`backend/`)

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Express API with `tsx watch` |
| `npm run build` | Generate Prisma client and compile TypeScript |
| `npm start` | Run compiled `dist/server.js` |
| `npm run lint` | Run ESLint |
| `npm test` | Generate Prisma and run Vitest (`NODE_ENV=test`) |
| `npm run test:coverage` | Run Vitest with coverage |
| `npm run pgboss:install` | Install or upgrade `pg-boss` via `.env.local` |
| `npm run prisma:migrate` | Apply local dev migrations via `.env.local` |
| `npm run prisma:migrate:deploy` | Apply pending migrations in production |
| `npm run prisma:status` | Check migration status |
| `npm run prisma:diff` / `prisma:diff:reverse` | Two-way schema drift verification |
| `npm run prisma:migrations:verify` | Enforce immutable committed migration history |
| `npm run seed:reference` | Idempotently seed required reference data |
| `npm run seed:demo` | Destructively reset local demo fixtures (requires `DEMO_SEED_CONFIRM_DATABASE`) |
| `npm run verify:ielts-config` | Validate active IELTS config over runtime `DATABASE_URL` |

</details>

---

## Security & Production Notes

- **Role Isolation & RLS:** Public requests run under non-login role `nce_app_anon`, authenticated requests under `nce_app_authenticated` with transactional `app.current_user_id` and `app.current_user_role`, API connections under `nce_runtime`, and workers under `nce_job_runner`. Owner credentials (`DIRECT_URL`) are restricted to short-lived migration and seed commands.
- **Required Production Config:** Explicit `CORS_ALLOWED_ORIGINS`, concrete `TRUST_PROXY` list, RSA JWT keys, Google OAuth credentials, Brevo sender credentials, Cloudflare R2 credentials, `NCE_ASSET_ROOT` for mounted NCE audio, and `VITE_API_BASE_URL` pointing to `/api/v1`.
- **Current Scope Limits:** Speaking AI feedback and general-purpose non-IELTS quizzes are deferred; Google OAuth, Brevo email, Cloudflare R2, and OpenAI-compatible AI routes require live provider credentials in deployed environments.

---

## Documentation

| Document | Description |
| :--- | :--- |
| [OpenAPI Specification](docs/openapi/openapi.yaml) | Complete `/api/v1` REST contract and schemas |
| [Backend Guide](backend/README.md) | Local PostgreSQL role bootstrap, seeds, and worker operations |
| [Database Architecture](docs/architecture-db.md) | Domain model and schema overview |
| [Supabase Runtime Boundary](docs/supabase-data-api-runtime-boundary.md) | Non-login RLS roles and runtime access isolation |
| [Migration Governance](docs/prisma-supabase-migration-governance.md) | Immutable migration history, two-way diff, and recovery rules |
| [Production Bootstrap Runbook](docs/production-database-bootstrap.md) | Production migration and reference seeding sequence |
| [AI Feedback Setup](docs/ai-feedback-setup.md) | Provider routing, model tiers, and safety limits |
| [R2 Storage Verification](docs/r2-storage-verification.md) | Private signed upload/download integration record |

---

## License

Distributed under the [MIT License](LICENSE).
