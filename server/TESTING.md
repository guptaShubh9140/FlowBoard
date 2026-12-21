# Automated testing

FlowBoard uses Jest and Supertest. TypeScript is compiled before tests run. The test commands enable Node VM modules for Prisma's dynamic imports.

Run from the repository root:

```sh
npm --prefix server test
npm --prefix server run test:coverage
npm --prefix server run test:watch
```

The integration workflow creates a temporary local PostgreSQL database, applies all checked-in migrations, uses a unique Redis namespace, starts HTTP servers and the notification worker, and cleans up afterwards. PostgreSQL must be running and the database role must have permission to create databases. Redis must be running at REDIS_URL to exercise the distributed scenarios. If REDIS_URL is absent, those scenarios are skipped.

Supertest exercises the workspace, project, board and task endpoints. Additional workflow checks cover authentication, rate limits, notification ownership, Socket.IO delivery across servers and worker recovery. The integration workflow is grouped into one Jest test because its stages share fixtures. Cache behavior is covered separately by three Jest tests.

Coverage reports are written to server/coverage. Open server/coverage/index.html to inspect individual files. Coverage measures compiled application code and excludes generated Prisma code.

Watch mode reruns tests when test files change. Rebuild TypeScript after editing source files. The optional redis-live.cjs script restarts the local Redis instance and is intentionally outside the Jest suite.
