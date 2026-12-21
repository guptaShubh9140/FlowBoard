# FlowBoard — Resume and portfolio material

**Project:** FlowBoard — Real-Time Collaborative Project Management System

**Stack:** React, TypeScript, Node.js, Express, PostgreSQL, Prisma, Socket.IO, Redis, BullMQ, Docker, Jest, Supertest, Railway

**Live demo:** https://web-production-b591c6e4.up.railway.app

**GitHub:** https://github.com/guptaShubh9140/FlowBoard

**API docs:** https://web-production-b591c6e4.up.railway.app/api-docs/

## Recommended resume entry

**FlowBoard | Full-Stack Project**  
React · TypeScript · Node.js · PostgreSQL · Redis · Socket.IO · BullMQ

- Built and deployed a real-time project management platform with multi-workspace role-based access, Kanban boards, task assignment, comments and synchronized drag-and-drop updates.
- Implemented concurrent task movement using PostgreSQL transactions and position constraints, Redis revision-based caching, and cross-server collaboration through Socket.IO and Redis Pub/Sub.
- Designed a durable BullMQ notification pipeline with PostgreSQL delivery tracking, automatic retries and recovery. Documented 49 REST operations and achieved 84.35% statement coverage with Jest/Supertest integration and cache tests.

For a one-page resume, the three bullets above capture the product, the backend engineering and the reliability work. Add the live link beside the project heading using the resume's existing layout.

## Backend-oriented variation

- Designed 49 documented REST operations using Express, TypeScript and Prisma, enforcing workspace/project membership, JWT authentication and Redis-backed rate limits.
- Maintained consistent task ordering under concurrent writes using PostgreSQL row locks, transactions and deferred uniqueness; prevented stale cache reuse with transaction-scoped revision keys.
- Built a BullMQ worker with persistent delivery tracking, five-attempt exponential retries and Redis Pub/Sub, verifying cross-server authorization and failure recovery through integration scenarios.

## Full-stack-oriented variation

- Developed a responsive React/TypeScript dashboard with workspace navigation, Kanban and list views, task filters, assignments, deadlines, live comments and notification inbox.
- Integrated authenticated Socket.IO rooms with transactional REST APIs and Redis Pub/Sub, enabling synchronized task and comment updates across separate browser sessions.
- Containerized application services and deployed the web/API, notification worker, PostgreSQL and Redis on Railway; configured automated checks and container image publication through GitHub Actions.

## Portfolio card

FlowBoard is a multi-workspace project management application with customizable Kanban boards, live task movement, comments and in-app notifications. I built a TypeScript frontend and Express backend and implemented a transactional PostgreSQL model, Redis caching and distributed events, plus a BullMQ worker with durable delivery records and retries. The application runs on Railway with a public HTTPS demo and interactive Swagger documentation.

## Evidence behind each claim

| Resume claim | Evidence |
| --- | --- |
| Live application | Railway web service and HTTPS smoke check |
| 49 REST operations | Validated OpenAPI definition |
| Real-time synchronization | Two-browser workflow and Redis integration scenarios |
| Concurrent task movement | Integration tests for simultaneous moves and position constraints |
| Durable background processing | NotificationDelivery records, retry tests and hosted delivery verification |
| Containerization | Local Compose configuration and deployed Linux cloud image |
| CI configuration | GitHub Actions workflow with local Actionlint validation |
| 84.35% statement coverage | Local Jest report from 22 December 2026 with all 3 suites and 5 tests passing |

Use measured coverage numbers only from a dated coverage report. Avoid claiming production throughput, latency improvements, active user counts or a multi-replica production deployment. Check the hosted [GitHub Actions results](https://github.com/guptaShubh9140/FlowBoard/actions) before citing CI success. Phase 18 used the Railway CLI.

