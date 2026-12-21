# FlowBoard with Docker Compose

## Local startup

Install and start Docker Desktop with Linux containers. In this workspace the engine is currently unavailable. Once Docker is running, open a terminal in the repository root.

A local .env file with generated secrets is already configured on this machine. For a new checkout, copy .env.example to .env and fill the three secret values with different random hexadecimal strings. Keep the file private and retain it with the local database. The Compose environment is separate from server/.env, which is used for running Node directly.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps -a
```

Open http://localhost:8080 for FlowBoard or http://localhost:8080/api-docs/ for Swagger. Register a new account in the container database.

## Services

| Service | Purpose |
| --- | --- |
| frontend | Nginx serves the React production build and forwards REST, Swagger and WebSocket requests |
| api | Express and Socket.IO |
| worker | BullMQ notification processing |
| migrate | Applies existing Prisma migrations before the API starts |
| postgres | PostgreSQL 18 with a named data volume |
| redis | Redis with append-only persistence and noeviction |

Only the frontend port is published on the host loopback address. PostgreSQL and Redis stay on the Compose network. The API and worker share one runtime image. The migration image contains the Prisma CLI. The service dependency checks wait for healthy PostgreSQL and Redis, then for successful migrations before starting the API and worker.

The local stack uses HTTP with NODE_ENV=development so authentication cookies work on localhost. For an HTTPS deployment, configure the public origin, cookie security and proxy trust for the deployed network. The API trusts one proxy hop in Compose because Nginx is the sole published service and replaces the forwarded client address.

## Operations

```sh
docker compose logs -f api worker
docker compose stop
docker compose up -d
docker compose down
```

Named volumes persist data when containers are removed. The Docker database starts fresh and does not import the existing Windows PostgreSQL records. To change the browser port, update APP_PORT and CLIENT_ORIGIN together in .env.

## Verification

The standalone Docker Compose CLI validated the service definitions. The backend TypeScript build and same-origin React build and lint passed locally. Docker Engine and WSL are unavailable, so Linux image builds and container startup still need to be verified on a working Docker installation.
