# FlowBoard — Interview preparation

## 60-second introduction

I built FlowBoard, a full-stack collaborative project management system where teams organize projects, manage Kanban tasks and see changes in real time. The frontend uses React and TypeScript, and the backend uses Express, PostgreSQL and Prisma. I used transactions to serialize workspace mutations and preserve card ordering during concurrent moves. Redis handles revision-based board caching, shared rate limits and communication across Socket.IO servers. A separate BullMQ worker processes durable notification delivery requests and retries failures. The application is deployed on Railway, with a live HTTPS demo and 49 documented REST operations. I tested the critical paths with Jest, Supertest and real Redis/Socket.IO connections.

## 3-minute technical walkthrough

1. **Business model.** A workspace contains projects. Membership determines administrative permissions, and project membership limits visibility and eligible assignments. Projects contain boards, columns and tasks.
2. **Mutation flow.** The browser sends an authenticated REST request. The server validates the input and membership, acquires a workspace lock, then commits the task update, activity record and any notification or delivery rows together.
3. **Collaboration.** After commit, Socket.IO broadcasts identifiers to authorized board subscribers. The Redis adapter carries events to other API instances. Browser clients retrieve the latest board state.
4. **Caching.** Board reads check authorization first. The cache key includes the workspace revision. A committed write changes that revision, so an outdated cache cannot be reused under the current key.
5. **Background delivery.** Notification rows are durable in PostgreSQL. A separate worker picks up pending delivery rows, assigns stable BullMQ job IDs and publishes inbox refresh events. Failed jobs retry.
6. **Verification and deployment.** Jest integration scenarios cover permissions, concurrency, cache failure, distributed delivery and worker retries. The hosted web and worker run separately alongside private PostgreSQL and Redis services.

## Core interview questions

### 1. Why did you build FlowBoard?

I wanted to build a project that required more than simple CRUD. A collaborative board needs consistent database updates, authorization across multiple tenants, live state changes and asynchronous delivery. Those requirements gave Redis, WebSockets and queues specific responsibilities.

### 2. Why PostgreSQL?

The entities have important relationships. Membership, assignments, projects, boards and tasks need foreign keys, uniqueness constraints and transactions. PostgreSQL supports those requirements and gives me the ability to enforce task ordering at transaction commit. Prisma provides typed access and migrations.

### 3. Why combine REST and Socket.IO?

REST is the write path. It gives each mutation a response, validation and a consistent authorization pipeline. Socket.IO transports committed change notifications to connected clients. The client reloads the authoritative board data, including neighboring card positions.

### 4. How do Socket.IO rooms work?

An authenticated socket sends `board:join` with a board ID and waits for an acknowledgement. The server checks the user's current workspace and project access before adding the connection to the room. A connection watches one board at a time. It leaves when switching boards or disconnecting.

### 5. How do you handle simultaneous task movement?

The API locks the workspace row with `SELECT ... FOR UPDATE` before a mutation. It validates the source and destination, shifts neighboring positions and updates the task inside one transaction. A deferred unique constraint on column and position checks the final ordering at commit.

**Trade-off:** The lock serializes all writes in that workspace. A larger system could consider board-level locking after preserving membership and permission invariants.

### 6. What happens if the database transaction rolls back?

The card change, activity history, cache revision and notification delivery rows roll back together. Board events are only emitted after a successful commit. The client receives an error and no success event is published for the failed mutation.

### 7. How do you prevent stale board cache values?

Each workspace has a revision stored in PostgreSQL. A write changes it in the same transaction. Cache keys contain the revision, board and project IDs. Reads after the commit select a new key. Entries under older keys expire after 60 seconds. An old read may finish with its old revision, while later reads still select the newer revision.

### 8. Why cache the entire board?

A board has ordered columns and cards and is fetched frequently by collaborating clients. Caching that snapshot saves the nested board query when repeated reads use the same revision. Membership and project checks still hit PostgreSQL.

### 9. What if Redis is unavailable?

The cache service catches connection and command failures and reads PostgreSQL. Application rate limiting falls back to per-process memory counters. Cross-instance broadcasts may be missed until Redis recovers. Clients fetch the current state on reconnect or through the periodic refresh. The configured Socket.IO Redis adapter waits for Redis during API startup.

### 10. Why Redis Pub/Sub?

Users may be connected to different API processes. The Redis adapter relays post-commit events across those processes. Each receiving API checks current database permissions for its local board viewers before emitting an event.

### 11. Does Pub/Sub guarantee delivery?

Redis Pub/Sub events are transient and best effort. A disconnected subscriber can miss an event. Board snapshots and notifications are persisted in PostgreSQL, so the browser can recover by fetching the latest state. The database-backed delivery tracking covers the background notification workflow.

### 12. How does BullMQ fit into FlowBoard?

The task or comment transaction creates the durable notification and pending delivery record. A worker polls PostgreSQL, queues the delivery ID in BullMQ, publishes an inbox refresh through Redis and records completion. The request can return after the database commit without waiting for the worker.

### 13. Why persist delivery rows in PostgreSQL?

A database commit and a Redis enqueue are two different operations. Saving the notification and delivery record in one transaction avoids losing the intent to deliver if Redis is unavailable immediately after commit. The worker revisits incomplete rows, including jobs whose Redis queue entries disappear.

### 14. How do you handle retries and duplicate jobs?

The delivery ID becomes the BullMQ job ID. Jobs have five automatic attempts with exponential backoff. Completed or failed rows leave the pending poll, and failed records can be inspected and retried manually. Repeated refresh events simply reload the inbox. The worker does not create additional notification rows during delivery.

**Trade-off:** A publish can repeat after a crash. Completion confirms that at least one API subscriber received the publication. A particular browser can miss the event and recover by reloading its durable inbox.

### 15. How does authentication work?

Passwords are hashed with bcrypt. Login issues an HS256 access JWT for 15 minutes and a refresh JWT for seven days. The refresh token has a unique JWT ID and is stored in an HTTP-only cookie, with its SHA-256 hash and expiry stored in PostgreSQL. Refresh verifies the token and its stored session before issuing a new access token.

### 16. What happens to a session after logout?

Logout deletes the matching hashed refresh session and clears the cookie. An already-issued access JWT can remain valid until its short expiry. Immediate access-token revocation and rotating refresh tokens would be additional security improvements.

### 17. How do you enforce role-based access?

Workspace roles are OWNER, ADMIN, PROJECT_MANAGER and DEVELOPER. Owners and admins can see workspace projects. Managers and developers need project membership for project access. Managers can manage tasks within accessible projects. Developers can move tasks assigned to them and comment. Workspace ownership and administrative operations apply additional role checks.

### 18. How do you prevent a user from accessing another workspace's task?

The API checks the caller's workspace membership, then project visibility, then the board under that project and the task under the board. IDs alone do not grant access. Composite membership constraints also ensure a task assignee belongs to its project. An inaccessible resource returns an appropriate 404 or 403.

### 19. What happens when a project member is removed?

Assigned tasks are cleared when relevant membership is removed. The backend updates membership within the transaction and publishes post-commit events. Current permissions are checked before subsequent REST access and socket delivery. A revoked viewer receives a board-unavailable event.

### 20. How do you secure the API?

The middleware uses Helmet, exact allowed browser origins, input validation with Zod, request-body size limits and Redis-backed quotas. Login attempts have IP and IP/email limits, with IPv6 addresses grouped by network. The API uses bcrypt and separate JWT secrets. HTTPS production cookies are secure, HTTP-only and SameSite Strict.

### 21. How do you test a backend that depends on Redis and PostgreSQL?

Jest runs a grouped integration workflow that creates a temporary PostgreSQL database, applies checked-in migrations, starts actual HTTP/Socket.IO servers and uses a real local Redis instance to test distributed behavior. Supertest exercises API endpoints. Separate cache tests cover cache hits, invalid JSON and errors. Temporary test data is cleaned up. On 22 December 2026, all three suites and five tests passed with 84.35% statement and 82.84% branch coverage.

### 22. Which tests were hardest or most valuable?

Concurrent moves can violate position uniqueness without transaction-aware ordering. Cross-server tests verify that Redis relay does not bypass current permissions. Worker retry tests start with a pending delivery and no API subscriber, then verify recovery after the API starts. These tests cover behavior that simple mocked controllers would miss.

### 23. How did you deploy the project?

The Railway cloud image builds the React client and backend together. Express serves the production browser assets and REST/WebSocket API under the same HTTPS origin. The pre-deploy command applies Prisma migrations. A separate worker deployment processes jobs. PostgreSQL and Redis are private managed services.

### 24. What does your CI/CD workflow do?

The workflow installs from lockfiles, builds and lints the frontend, runs backend coverage with PostgreSQL and Redis, builds the Compose stack and executes smoke checks. Successful pushes to the default branch are configured to publish commit-tagged images to GitHub Container Registry. The workflow is locally validated and the GitHub remote still needs to be connected. The current cloud release was deployed through the Railway CLI.

### 25. How would you scale FlowBoard further?

Multiple API instances can share PostgreSQL, Redis and the Socket.IO adapter. With multiple instances, I would configure appropriate load balancing or WebSocket-only transport, measure database locking and cache hit rates, and optimize based on profiling. I would also define retention and monitoring for delivery records, use appropriate Redis memory policy, and introduce deployment and infrastructure observability.

## Demonstration script

| Time | Demonstrate | Explain |
| --- | --- | --- |
| 0:00–0:30 | Open the [live application](https://web-production-b591c6e4.up.railway.app) and sign in | Product purpose and stack |
| 0:30–1:15 | Create or open a workspace, project and board | Membership model and tenant boundaries |
| 1:15–2:00 | Create a task, assign a teammate and set priority | Task validation and persistent relational model |
| 2:00–2:45 | Move the task across columns with two browsers open | REST commit, Socket.IO rooms, Redis relay and reload |
| 2:45–3:15 | Add a comment and inspect the notification inbox | Durable notification and background worker delivery |
| 3:15–4:00 | Open [Swagger](https://web-production-b591c6e4.up.railway.app/api-docs/) and test coverage | 49 endpoints, authorization, test evidence and deployment |

Use two accounts with access to the same project. The team-member form requires the teammate to register first. Prepare the board before the interview if time is limited.

## Code walkthrough checklist

| Concept | File |
| --- | --- |
| HTTP entry point and middleware | [app.ts](../server/src/app.ts) |
| JWT and refresh session lifecycle | [authController.ts](../server/src/controllers/authController.ts), [jwt.ts](../server/src/utils/jwt.ts) |
| Transaction and role checks | [workspaceAccess.ts](../server/src/middleware/workspaceAccess.ts) |
| Project visibility | [projectAccess.ts](../server/src/middleware/projectAccess.ts) |
| Task movement and activity | [taskController.ts](../server/src/controllers/taskController.ts) |
| Data constraints | [schema.prisma](../server/prisma/schema.prisma), [task migration](../server/prisma/migrations/20261219000300_tasks_and_comments/migration.sql) |
| Revisioned caching | [cache.ts](../server/src/services/cache.ts), [boardController.ts](../server/src/controllers/boardController.ts) |
| Distributed collaboration | [Socket.IO server](../server/src/realtime/server.ts) |
| Durable background processing | [outbox.ts](../server/src/jobs/outbox.ts), [runner.ts](../server/src/jobs/runner.ts) |
| Security limits | [security.ts](../server/src/middleware/security.ts) |
| Frontend live board | [LiveBoard.tsx](../client/src/LiveBoard.tsx) |
| Integration testing | [projects.test.cjs](../server/tests/projects.test.cjs), [tasks.cjs](../server/tests/tasks.cjs) |
| Cloud deployment | [Dockerfile.railway](../Dockerfile.railway), [deployment guide](../DEPLOYMENT.md) |

## Practice questions for deeper discussion

- Sketch the database constraints and explain a cross-workspace assignment attempt.
- Trace a card move from the React event handler to SQL, cache invalidation and a remote browser.
- Compare the Redis board cache with the durable PostgreSQL notification inbox.
- Explain what happens if the API commits and crashes before emitting a board event.
- Explain the consequences of locking a workspace versus locking a board.
- Walk through a failed BullMQ job, retry backoff and manual retry.
- Describe an authorization test for a user whose project access was just revoked.
- Discuss how you would measure cache hit rate, queue delay and write latency in production.

## Be candid about the current implementation

The app is deployed and core collaboration works. Email, scheduled deadline reminders, task labels and file attachments remain potential additions. The API exposes some administrative actions that the current UI does not expose. A production load test has yet to be performed. GitHub Actions awaits a repository remote, and production currently uses one API replica. Explain these as deliberate development priorities and describe specific next steps when asked.

