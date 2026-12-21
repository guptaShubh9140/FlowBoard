# FlowBoard

**Real-time project management for collaborative teams.**

FlowBoard is a full-stack TypeScript application for organizing work in shared workspaces, managing projects and tasks on Kanban boards, and keeping teammates synchronized across browser sessions. Its backend combines transactional PostgreSQL writes with Redis caching, Socket.IO broadcasts and BullMQ background delivery.

[Live application](https://web-production-b591c6e4.up.railway.app) · [Interactive API docs](https://web-production-b591c6e4.up.railway.app/api-docs/) · [OpenAPI JSON](https://web-production-b591c6e4.up.railway.app/api-docs/openapi.json) · [CI/CD runs](https://github.com/guptaShubh9140/FlowBoard/actions) · [Local setup](#run-locally)

![FlowBoard dashboard showing project navigation, task priorities, filters and five Kanban columns](docs/screenshots/board.png)

<details>
<summary>Login and mobile screenshots</summary>

![FlowBoard login screen](docs/screenshots/login.png)

<img src="docs/screenshots/mobile.png" alt="FlowBoard mobile board view" width="320" />

</details>

Screenshots use disposable demonstration data from a local browser test.

## Features

- **Workspaces and access control** — workspace ownership, admins, project managers and developers, with project-scoped memberships.
- **Kanban boards** — five default columns, customizable column order, task creation, assignments, priorities, due dates, drag-and-drop movement, list view and search.
- **Collaboration** — live task and comment updates in authenticated Socket.IO board rooms, with activity history and reconnect synchronization.
- **Notifications** — persistent assignment and comment alerts, unread counts, mark-as-read controls and asynchronous delivery through a separate worker.
- **Caching and resilience** — revisioned Redis board caches, database fallback, Redis Pub/Sub and retryable background jobs.
- **Security** — bcrypt password hashing, JWT access tokens, hashed refresh sessions, scoped authorization, Zod validation, Helmet, origin checks and request rate limits.
- **Developer tooling** — 49 OpenAPI operations, Jest/Supertest integration tests, Docker Compose and a GitHub Actions CI and container delivery workflow.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, CSS, Lucide, Socket.IO client |
| Backend | Node.js, Express, TypeScript, Zod |
| Data | PostgreSQL 18, Prisma ORM |
| Real time and cache | Socket.IO, Redis, Redis adapter |
| Background processing | BullMQ, ioredis |
| Auth and security | JWT, bcrypt, Helmet, rate-limiter-flexible |
| Testing and documentation | Jest, Supertest, Swagger/OpenAPI |
| Infrastructure | Docker, Nginx, Docker Compose, GitHub Actions, Railway |

## Architecture

```mermaid
flowchart LR
    U[React browser] <-->|HTTPS / Socket.IO| A[Express API]
    A <-->|Prisma and transactions| P[(PostgreSQL)]
    A <-->|Cache, limits, Pub/Sub| R[(Redis)]
    W[BullMQ worker] <-->|Pending delivery rows| P
    W <-->|Jobs and publish| R
    R -->|Inbox refresh / board events| A
    R -.->|Board events| B[Additional API instance]
    B <-->|Database authorization| P
```

PostgreSQL is the source of truth. REST handlers validate permissions and commit mutations, activity history and notification records in transactions. Socket.IO sends identifiers after commit, and clients retrieve the current state. Redis shares events and rate limits between API instances, caches board reads and hosts BullMQ jobs.

Production runs on Railway with a web/API service serving the React build over HTTPS, a dedicated worker, PostgreSQL and Redis. The Docker Compose development stack uses Nginx for the same-origin frontend and API proxy.

### Data model

```mermaid
erDiagram
    USER ||--o{ REFRESH_TOKEN : has
    USER ||--o{ WORKSPACE_MEMBER : joins
    WORKSPACE ||--o{ WORKSPACE_MEMBER : contains
    WORKSPACE ||--o{ PROJECT : owns
    PROJECT ||--o{ PROJECT_MEMBER : contains
    WORKSPACE_MEMBER ||--o{ PROJECT_MEMBER : qualifies
    PROJECT ||--o{ BOARD : contains
    BOARD ||--o{ BOARD_COLUMN : contains
    BOARD_COLUMN ||--o{ TASK : holds
    PROJECT_MEMBER o|--o{ TASK : assigned
    TASK ||--o{ COMMENT : contains
    BOARD ||--o{ TASK_ACTIVITY : records
    USER ||--o{ NOTIFICATION : receives
    TASK ||--o{ NOTIFICATION : relates
    USER ||--o{ NOTIFICATION_DELIVERY : refreshes
```

See [the Prisma schema](server/prisma/schema.prisma) and the nine checked-in migrations under `server/prisma/migrations/`.

### Engineering decisions

| Problem | Implementation |
| --- | --- |
| Concurrent task moves | Workspace writes acquire a PostgreSQL row lock. Task position uniqueness is deferred until commit, allowing neighboring positions to shift atomically. |
| Stale board cache | A workspace revision changes inside the write transaction. Cache keys include that revision, and previous entries expire after 60 seconds. |
| Cross-workspace access | Workspace membership, project visibility and child resource relationships are checked before access or mutation. |
| Distributed board updates | The Redis adapter relays post-commit events. Each API instance rechecks access for its local board subscribers. |
| Lost background jobs | A PostgreSQL delivery record is stored with the notification. The worker polls pending records and uses stable BullMQ job IDs, retries and recovery. |

## Run locally

### Option 1 — Docker Compose

Prerequisites are Docker Engine and Docker Compose with Linux containers. For a fresh checkout, copy the root `.env.example` to `.env` and fill the three secret values with distinct random hexadecimal strings.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps -a
```

Open [http://localhost:8080](http://localhost:8080). Swagger is available at [/api-docs/](http://localhost:8080/api-docs/). Compose applies migrations before the API starts. Named database and Redis volumes preserve data when containers stop.

[Docker setup and operations](DOCKER.md)

### Option 2 — Native Node development

Use Node.js 22.12 or later in the supported Node 22 series, npm, a local PostgreSQL instance and Redis. Create a PostgreSQL database and copy `server/.env.example` to `server/.env`. Set the database URL, Redis URL and two distinct JWT secrets.

```dotenv
PORT=5000
NODE_ENV=development
DATABASE_URL=postgresql://postgres:your_password@localhost:5432/flowboard?schema=public
REDIS_URL=redis://127.0.0.1:6379
CLIENT_ORIGIN=http://localhost:5173
JWT_ACCESS_SECRET=<random-access-secret>
JWT_REFRESH_SECRET=<different-random-refresh-secret>
```

Generate a random secret twice using `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep environment files out of Git.

Install dependencies and prepare the schema from the repository root.

```sh
npm --prefix server ci
npm --prefix client ci
npm --prefix server run generate
npm --prefix server run migrate
```

Start each service in a separate terminal.

```sh
npm --prefix server run dev
npm --prefix server run worker
npm --prefix client run dev
```

Open [http://localhost:5173](http://localhost:5173). The API runs at [http://localhost:5000](http://localhost:5000), and Swagger at [http://localhost:5000/api-docs/](http://localhost:5000/api-docs/).

### Try the collaboration workflow

1. Register an account, create a workspace, project and board.
2. Register a second account in a different browser profile.
3. Add the registered teammate to the workspace and project using **Team members**.
4. Create a task and assign it to the teammate. Their inbox receives an assignment notification.
5. Move a task between columns or add a comment. Both board views synchronize when connected.

## API and real-time events

Protected REST operations use `Authorization: Bearer <access-token>`. Login returns a 15-minute access token and sets a seven-day HTTP-only refresh cookie. Logout revokes the stored refresh session.

| API group | Examples |
| --- | --- |
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh` |
| Workspaces | `GET /api/workspaces`, `POST /api/workspaces` |
| Projects | `GET /api/workspaces/:workspaceId/projects` |
| Boards | `GET /api/workspaces/:workspaceId/projects/:projectId/boards` |
| Tasks | `POST /api/workspaces/:workspaceId/projects/:projectId/boards/:boardId/tasks` |
| Notifications | `GET /api/notifications`, `PATCH /api/notifications/read-all` |

Complete endpoint schemas and authentication instructions are in [Swagger API guide](server/API_DOCS.md). The [Socket.IO protocol](server/REALTIME.md) documents board subscriptions and server events.

## Tests and verification

```sh
npm --prefix server test
npm --prefix server run test:coverage
npm --prefix client run lint
npm --prefix client run build
```

The backend tests use a temporary PostgreSQL database, apply every migration, and exercise real Redis connections, Socket.IO clients and worker recovery. Supertest covers HTTP CRUD and authorization. The grouped integration workflow shares fixtures, so Jest reports fewer tests than the number of individual scenarios. Coverage excludes generated Prisma code and measures compiled application code.

Latest local coverage report, 22 December 2026.

| Check | Result |
| --- | --- |
| Jest suites | 3 of 3 passed |
| Jest tests | 5 of 5 passed |
| Statements | 84.35% |
| Branches | 82.84% |
| Functions | 76.10% |
| Lines | 84.35% |

Verified behavior includes cross-server event delivery and revoked access, cache hits and fallback, concurrent task movement, comment ownership, rate limits, token refresh and background job retries. Desktop and mobile browser checks also exercised registration, board creation, drag-and-drop, filters, comments, session restoration and two-browser synchronization.

See [test configuration and commands](server/TESTING.md) and the generated `server/coverage/index.html` after running coverage.

## Project structure

```text
Flowboard/
├── client/                 React application and Nginx Docker image
├── server/
│   ├── src/
│   │   ├── controllers/     Workspace, project, board and task logic
│   │   ├── middleware/      Auth, authorization and security
│   │   ├── routes/          REST routes
│   │   ├── realtime/        Socket.IO service
│   │   ├── jobs/            Delivery tracking and worker
│   │   ├── services/        Cache and activity logic
│   │   ├── validators/      Request schemas
│   │   └── docs/            OpenAPI definition
│   ├── prisma/              Schema and migrations
│   └── tests/               Jest and integration scenarios
├── .github/workflows/       CI and container publishing
├── compose.yaml             Local container stack
├── Dockerfile.railway       Cloud application image
└── docs/                   Screenshots and portfolio preparation
```

## Deployment and CI/CD

The [Railway application](https://web-production-b591c6e4.up.railway.app) was verified online on 22 December 2026 with all four services running. The production smoke tests validated HTTPS, migrations, API functionality, Socket.IO and live worker delivery.

The GitHub Actions workflow runs frontend checks, backend tests with PostgreSQL and Redis, Compose smoke testing and downloadable commit-tagged container images. GitHub Container Registry publishing is optional because the registry rejected the initial uploads. Railway deploys from the GitHub main branch. See [workflow runs](https://github.com/guptaShubh9140/FlowBoard/actions) for hosted results.

[Deployment guide](DEPLOYMENT.md) · [CI/CD configuration](CI_CD.md)

## Current limitations and future work

- Email notifications, scheduled deadline reminders, file attachments and task labels are future features. In-app notifications and comments are implemented.
- Redis Pub/Sub delivery is best effort. Rejoining or fetching the board recovers missed events. The durable notification inbox remains in PostgreSQL.
- Workspace-wide serialization and cache revision invalidation simplify consistency. They may reduce write throughput or cache hit rates in busy workspaces.
- The deployed API has one replica. Multi-instance event delivery is tested locally, with load-balancer configuration needed for horizontal deployment.
- Some administrative actions, including ownership transfer and workspace member role changes, are available through the documented API.
- No production load-test numbers have been measured.

## Further reading

- [Tasks and comments](server/TASKS.md)
- [Caching](server/CACHING.md)
- [Real-time collaboration](server/REALTIME.md)
- [Notifications and jobs](server/NOTIFICATIONS.md) · [BullMQ worker](server/JOBS.md)
- [Security](server/SECURITY.md)
- [Resume material](docs/RESUME.md) · [Interview preparation](docs/INTERVIEW.md)

