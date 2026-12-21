# API documentation

Start the backend and open http://localhost:5000/api-docs/ in a browser. The OpenAPI JSON is available at http://localhost:5000/api-docs/openapi.json and can be imported into Postman.

## Authenticate

1. Expand Authentication and execute POST /api/auth/register if you need an account.
2. Execute POST /api/auth/login and copy accessToken from the response.
3. Select Authorize and paste the token into bearerAuth without the Bearer prefix.
4. Execute GET /api/workspaces and copy a workspace UUID into the relevant path parameters.
5. Select the project and board IDs from their list endpoints before testing tasks.

Refresh and logout use the HTTP-only cookie from login. Swagger runs on the API origin, so the browser can send this cookie automatically. Authorization is kept in memory and cleared when the page reloads.

The 49 documented operations cover health, authentication, workspaces, projects, boards, tasks, comments and notifications. Existing role permissions and rate limits apply to requests from Swagger. Socket.IO events are described in REALTIME.md. Worker administration is described in JOBS.md.

The specification lives in src/docs/openapi.ts. Update it when changing routes or schemas. npm test validates the OpenAPI document.
