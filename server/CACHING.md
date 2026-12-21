# Board caching

Set REDIS_URL in server/.env to your Redis connection URL. Without it, board reads use PostgreSQL. Connection failures, command timeouts and malformed cached JSON also fall back to PostgreSQL.

GET /api/workspaces/:workspaceId/projects/:projectId/boards/:boardId caches the board with its ordered columns and cards for 60 seconds. Workspace membership and project visibility are checked against PostgreSQL before every lookup.

Each workspace mutation updates Workspace.cacheRevision within its existing transaction. Keys include the database namespace, workspace revision, project and board IDs. Committed writes make previous cache entries unreachable. Rolled-back writes preserve the revision. This prevents a delayed cache fill or Redis outage during a write from reintroducing an old board into later reads. Old entries expire naturally.

This intentionally invalidates all board caches in a workspace on any workspace mutation. It trades cache hit rate for simpler consistency. Direct database edits bypass revision updates and can leave cached values visible for up to 60 seconds.

Run npm test from server for the API suite and cache tests. The cache tests use an in-memory store for hit and error behavior and an unreachable Redis endpoint for fallback. Live Redis verification passed using the local Windows build in .local/redis. Cache hits, revision misses, outage fallback, and recovery after a Redis restart were verified. Run node tests/redis-live.cjs from server only against this local development instance. It temporarily stops and restarts Redis on port 6379.

No cache is applied to authentication, permission checks, or user-specific project lists.

