# API limits and security

The API applies these fixed windows. Successful and rejected attempts count against the applicable limits.

| Scope | Allowance | Key |
| --- | --- | --- |
| API except health and CORS preflight | 600 per minute | IP |
| Registration | 10 per 15 minutes | IP |
| Login | 30 per 15 minutes | IP |
| Login with valid input | 10 per 15 minutes | IP and normalized email |
| Refresh | 30 per minute | IP |
| Socket.IO board joins | 60 per minute | Signed-in user |

HTTP limits return 429 with Retry-After in seconds. The last applicable limiter sets RateLimit-Limit and RateLimit-Remaining. Excessive board joins disconnect the socket. IPv4 uses the direct peer address and IPv6 groups addresses by /64. Login keys hash the email and network together.

Redis shares counters across instances using the database namespace. During a Redis failure the limiter falls back to separate process-local counters. These counters are independent and reset on restart. The existing Socket.IO adapter requires Redis at startup when REDIS_URL is configured.

Express uses the direct connection address. Before deploying behind a reverse proxy, configure trusted proxy addresses for your actual network and verify the client address seen by the API. Otherwise users behind the proxy share a quota.

Set CLIENT_ORIGIN to the exact browser origin. Browser requests with another Origin are denied. Non-browser requests without an Origin still require authentication on protected routes. Production requires HTTPS and distinct access and refresh token secrets.

The REST API accepts uncompressed JSON up to 64 KiB. Socket.IO messages are capped at 16 KiB. Registration requires a valid email, a name of 1–100 characters and a password of at least eight characters and at most 72 UTF-8 bytes. Workspace and project names allow 120 characters and descriptions allow 5,000.

Run npm --prefix server test from the repository root with the local PostgreSQL and Redis services running.
