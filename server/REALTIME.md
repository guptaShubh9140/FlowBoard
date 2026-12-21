# Live boards

Run these commands from the repository root in separate terminals.

```sh
npm --prefix server run dev
npm --prefix client run dev
```

Open http://localhost:5173 in two separate browser profiles. Use accounts that can access the same project, or sign into the same test account in both profiles. Create workspaces, projects and boards through the navigation. Use Team members to add a registered user to the workspace and project, then assign a task in the task details dialog.

Wait for **Live** in both windows. Add a task, change its column using the card menu, then open Comments in both windows and send a message. The other browser should update automatically. A draft stays open when another user moves the task.

The server expects `CLIENT_ORIGIN` to match the browser origin exactly. The client uses `VITE_API_ORIGIN` for both fetch and Socket.IO, defaulting to http://localhost:5000. Use the same hostname for the two local origins so the refresh cookie works. Restart the dev servers after changing environment variables.

## Protocol

Connect to the API origin with Socket.IO v4 and `auth: { token: accessToken }`. Authenticate with the access JWT returned by login. Each connection watches one board at a time.

- Emit `board:join` with `{ boardId }` on each connect, including reconnects. Wait for the acknowledgement `{ ok: true }`, then fetch the board. Joining a different board replaces the previous subscription.
- Emit `board:leave` with `{ boardId }` to leave, or disconnect. Socket.IO cleans up rooms on disconnect.
- Continue to write via the [REST API](TASKS.md). The server verifies permissions, commits changes, then sends notifications to authorized subscribers, including the initiating browser.
- On `board:unavailable`, clear the board. The board may have been deleted or access may have changed.
- The server disconnects expired access tokens. The React client refreshes its access token before expiry and joins again. A new login is required if refresh fails.

| Events | Payload |
| --- | --- |
| `board:updated`, `board:unavailable` | boardId |
| `task:created`, `task:updated`, `task:assigned`, `task:moved`, `task:deleted` | boardId, taskId |
| `comment:created`, `comment:updated`, `comment:deleted` | boardId, taskId, commentId |

Notifications carry identifiers only. Assignment changes, including unassignment, emit `task:assigned`. A task edit can emit both `task:updated` and `task:assigned`. The client groups nearby notifications and reloads the board and open discussion. This also refreshes neighboring card positions after a move.

When REDIS_URL is configured, the Socket.IO Redis adapter shares committed board notifications across API instances. Each receiving instance checks current database permissions for its local viewers. Separate publisher and subscriber connections reconnect automatically. Startup waits for Redis when configured.

All instances must use the same PostgreSQL connection URL, Redis URL, JWT secrets and client origin. Redis channels are namespaced using the database URL. For a load balancer, enable sticky sessions when using Socket.IO HTTP polling, or configure clients to use WebSocket-only transport.

Events are best effort with no replay. During a Redis outage, REST writes and local notifications continue, but other instances can miss updates. Rejoining and fetching the latest state recovers missed changes.

To run a second server in PowerShell, use $env:PORT = "5001" followed by npm run dev from server. The integration suite tests two HTTP servers against real Redis, including task delivery and remote membership revocation.

## Tests

Run `npm --prefix server test` with a local PostgreSQL role that can create temporary databases. The suite uses real Socket.IO connections and HTTP requests, and removes the test database on completion. Run `npm --prefix client run build` and `npm --prefix client run lint` for the React checks.

