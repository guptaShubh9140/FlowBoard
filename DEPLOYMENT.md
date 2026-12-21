# FlowBoard production deployment

The Railway project uses four services. Web serves the built React application and Express API from a single HTTPS origin. Worker runs BullMQ. PostgreSQL and Redis are private services with persistent volumes.

The cloud image is built from `Dockerfile.railway`. Both application services use that image. Web starts with `node dist/server.js` and runs `npm run migrate` as its Railway pre-deploy command. Worker starts with `node dist/worker.js`.

The web service is deployed at [web-production-b591c6e4.up.railway.app](https://web-production-b591c6e4.up.railway.app). The API health check is `/api/health`. Swagger is available at `/api-docs/`.

## Environment configuration

Railway supplies the internal database and Redis URLs through service references. Fresh JWT secrets are configured in Railway and shared by web and worker. The public client origin is the web service HTTPS URL. The API uses production cookie settings and trusts the Railway proxy hop.

Local development still uses the existing server and client environment configuration. The hosted database starts fresh and is separate from local PostgreSQL.

## Source deployment

The CLI is installed in the ignored local tools directory. Sign in using the existing Railway account. Deploy the secret-free source staging directory to the web service first, wait for migrations and health checks to succeed, then deploy the same source to worker.

The web and worker services are connected to the public [FlowBoard GitHub repository](https://github.com/guptaShubh9140/FlowBoard). Pushes to the main branch can trigger Railway deployments. The build uses the cloud Dockerfile and existing production variables.

## Operations

Use the [Railway project dashboard](https://railway.com/project/4eddbec7-6c27-4e17-97fd-92cf41beb697) to inspect deployments, resource usage, database volumes and logs. All four services were online on 20 December 2026. The HTTPS smoke check confirmed frontend assets, Swagger, authentication, token refresh, Kanban writes, task movement and Socket.IO. A separate account pair confirmed that the hosted BullMQ worker delivered a live notification and that the receiving user's PostgreSQL inbox contained the assignment. Disposable smoke-test accounts were used.
