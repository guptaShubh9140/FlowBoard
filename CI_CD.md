# GitHub Actions

The [CI workflow](.github/workflows/ci.yml) runs on pushes, pull requests and manual dispatches.

| Job | Checks |
| --- | --- |
| frontend | Clean npm install, ESLint, TypeScript and Vite build |
| backend | Clean npm install, Prisma generation and migrations, Jest and Supertest with real PostgreSQL and Redis, coverage |
| compose | Builds and starts the complete Linux container stack, checks the frontend, Swagger, login, token refresh, board writes, task movement and Socket.IO handshake |
| publish | Publishes the backend, migration and frontend container images to GitHub Container Registry after CI passes on a push to the default branch |

The workflow uses ephemeral test infrastructure and fixed credentials reserved for the isolated CI jobs. It does not require your local environment file or production credentials.

## Run on GitHub

The public repository is [guptaShubh9140/FlowBoard](https://github.com/guptaShubh9140/FlowBoard). Keep the root and server environment files private. Open the [Actions tab](https://github.com/guptaShubh9140/FlowBoard/actions) to view results and download frontend and backend coverage artifacts.

Configure branch protection or repository rules to require the frontend, backend and Compose jobs before merging.

The publish job uses GitHub's automatic token with package write permission. The repository or organization must permit GitHub Actions to create packages. Images use the full commit SHA as their version and share the repository namespace:

```text
ghcr.io/owner/repository-backend:<commit-sha>
ghcr.io/owner/repository-migrate:<commit-sha>
ghcr.io/owner/repository-frontend:<commit-sha>
```

The worker uses the backend image with its worker entry point. The live Railway deployment uses the separate cloud image and was uploaded through the Railway CLI. See [deployment details](DEPLOYMENT.md).

The workflow passed local actionlint validation. Hosted results are available through the Actions tab.
