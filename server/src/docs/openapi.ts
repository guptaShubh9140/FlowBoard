type Schema = Record<string, unknown>;
const str = (maxLength?: number): Schema => ({ type: "string", ...(maxLength ? { maxLength } : {}) });
const uuid = { type: "string", format: "uuid" };
const date = { type: "string", format: "date-time" };
const nullable = (schema: Schema) => ({ ...schema, nullable: true });
const integer = { type: "integer", minimum: 0 };
const arr = (items: Schema) => ({ type: "array", items });
const obj = (properties: Record<string, Schema>, required: string[] = Object.keys(properties)): Schema =>
  ({ type: "object", properties, ...(required.length ? { required } : {}) });
const input = (properties: Record<string, Schema>, required: string[]) =>
  ({ ...obj(properties, required), additionalProperties: false, minProperties: 1 });
const ref = (name: string) => ({ $ref: "#/components/schemas/" + name });
const role = { type: "string", enum: ["OWNER", "ADMIN", "PROJECT_MANAGER", "DEVELOPER"] };
const assignable = { type: "string", enum: ["ADMIN", "PROJECT_MANAGER", "DEVELOPER"] };
const priority = { type: "string", enum: ["LOW", "MEDIUM", "HIGH", "URGENT"] };
const named = { name: { ...str(120), minLength: 1 } };
const details = { ...named, description: nullable(str(5000)) };
const taskFields = {
  title: { ...str(200), minLength: 1 }, description: nullable(str(10000)),
  priority, dueDate: { type: "string", nullable: true, description: "ISO date or date-time with offset" },
  assigneeId: nullable(uuid),
};
const base = { id: uuid, createdAt: date, updatedAt: date };
const schemas = {
  Message: obj({ message: str() }),
  User: obj({ id: uuid, name: str(), email: { type: "string", format: "email" } }),
  Workspace: obj({ ...base, name: str(), description: nullable(str()), cacheRevision: str() }),
  Member: obj({ userId: uuid, role, createdAt: date, name: str(), email: str() }, ["userId", "role"]),
  Project: obj({ ...base, workspaceId: uuid, name: str(), description: nullable(str()) }),
  Board: obj({ ...base, projectId: uuid, name: str(), columns: arr(ref("Column")) }, ["id", "name", "projectId"]),
  Column: obj({ id: uuid, boardId: uuid, name: str(), position: integer, tasks: arr(ref("Task")) }, ["id", "boardId", "name", "position"]),
  Task: obj({ ...base, ...taskFields, dueDate: nullable(date), columnId: uuid, reporterId: uuid, position: integer }),
  Comment: obj({ ...base, taskId: uuid, authorId: uuid, content: str(), author: obj({ id: uuid, name: str() }) }),
  Activity: obj({ id: uuid, boardId: uuid, taskId: uuid, actorId: uuid, action: str(), details: { type: "object", additionalProperties: true }, createdAt: date }),
  Notification: obj({ id: uuid, userId: uuid, taskId: uuid, kind: { type: "string", enum: ["ASSIGNMENT", "COMMENT"] }, createdAt: date, readAt: nullable(date), task: obj({ title: str() }) }),
};
const json = (schema: Schema) => ({ "application/json": { schema } });
const message = ref("Message");
const wrap = (key: string, schema: Schema) => obj({ [key]: schema });
const list = (key: string, name: string) => wrap(key, arr(ref(name)));
const paths: Record<string, Record<string, unknown>> = {};
type Options = { body?: Schema; result?: Schema; status?: number; public?: boolean; cookie?: boolean; query?: { name: string; schema: Schema }[]; description?: string };
function add(method: string, path: string, tag: string, summary: string, options: Options = {}) {
  const responses: Record<string, unknown> = {
    [options.status ?? 200]: { description: "Success", content: json(options.result ?? message) },
    "400": { description: "Invalid input", content: json(message) },
    "401": { description: "Authentication required or invalid credentials", content: json(message) },
    "403": { description: "Access denied", content: json(message) },
    "404": { description: "Resource unavailable or not found", content: json(message) },
    "409": { description: "Conflict with existing state", content: json(message) },
    "413": { description: "Request body too large", content: json(message) },
    "429": { description: "Rate limit exceeded", headers: { "Retry-After": { schema: integer } }, content: json(message) },
    "500": { description: "Internal server error", content: json(message) },
  };
  const parameters = [...path.matchAll(/\{(\w+)\}/g)].map(match => ({ name: match[1], in: "path", required: true, schema: uuid }));
  const query = (options.query ?? []).map(q => ({ ...q, in: "query", required: false }));
  (paths[path] ??= {})[method] = {
    tags: [tag], summary, description: options.description,
    operationId: method + path.replace(/[^a-zA-Z0-9]+/g, "_"),
    security: options.cookie ? [{ refreshCookie: [] }] : options.public ? [] : [{ bearerAuth: [] }],
    parameters: [...parameters, ...query],
    ...(options.body ? { requestBody: { required: true, content: json(options.body) } } : {}),
    responses,
  };
}
const auth = "/api/auth";
const credentials = { email: { type: "string", format: "email", maxLength: 254 }, password: { ...str(1024), format: "password", minLength: 1 } };
add("get", "/api/health", "System", "Health check", { public: true });
add("post", auth + "/register", "Authentication", "Register", { public: true, status: 201, body: input({ ...credentials, name: str(100), password: { ...str(72), minLength: 8, format: "password", description: "At most 72 UTF-8 bytes" } }, ["email", "password", "name"]), result: obj({ message: str(), user: ref("User") }) });
add("post", auth + "/login", "Authentication", "Login", { public: true, body: input(credentials, ["email", "password"]), result: obj({ message: str(), user: ref("User"), accessToken: str() }), description: "Returns a bearer access token and sets the HTTP-only refreshToken cookie." });
add("post", auth + "/refresh", "Authentication", "Refresh access token", { cookie: true, result: obj({ message: str(), accessToken: str() }), description: "The browser sends the refresh cookie obtained during login." });
add("post", auth + "/logout", "Authentication", "Revoke refresh session", { cookie: true, result: obj({ message: str(), sessionsDeleted: integer }) });
add("get", auth + "/me", "Authentication", "Verify access token", { result: obj({ message: str(), userId: uuid }) });

const w = "/api/workspaces", ws = w + "/{workspaceId}";
const p = ws + "/projects", ps = p + "/{projectId}";
const b = ps + "/boards", bs = b + "/{boardId}";
const t = bs + "/tasks", ts = t + "/{taskId}";
const n = "/api/notifications";
function crud(collection: string, item: string, tag: string, name: string, model: string, fields: Record<string, Schema>, required: string[]) {
  add("get", collection, tag, "List " + name + "s", { result: list(name + "s", model) });
  add("post", collection, tag, "Create " + name, { status: 201, body: input(fields, required), result: wrap(name, ref(model)) });
  add("get", item, tag, "Get " + name, { result: wrap(name, ref(model)) });
  add("patch", item, tag, "Update " + name, { body: input(fields, []), result: wrap(name, ref(model)) });
  add("delete", item, tag, "Delete " + name);
}
crud(w, ws, "Workspaces", "workspace", "Workspace", details, ["name"]);
add("get", ws + "/members", "Workspaces", "List workspace members", { result: list("members", "Member") });
add("post", ws + "/members", "Workspaces", "Add workspace member", { status: 201, body: input({ email: credentials.email, role: assignable }, ["email"]), result: wrap("membership", ref("Member")) });
add("patch", ws + "/members/{userId}", "Workspaces", "Update member role", { body: input({ role: assignable }, ["role"]), result: wrap("membership", ref("Member")) });
add("delete", ws + "/members/{userId}", "Workspaces", "Remove member");
add("post", ws + "/leave", "Workspaces", "Leave workspace");
add("post", ws + "/transfer-ownership", "Workspaces", "Transfer ownership", { body: input({ userId: uuid }, ["userId"]) });
crud(p, ps, "Projects", "project", "Project", details, ["name"]);
add("get", ps + "/members", "Projects", "List project members", { result: list("members", "Member") });
add("post", ps + "/members", "Projects", "Add project member", { status: 201, body: input({ userId: uuid }, ["userId"]), result: wrap("membership", obj({ projectId: uuid, workspaceId: uuid, userId: uuid, createdAt: date })) });
add("delete", ps + "/members/{userId}", "Projects", "Remove project member");
crud(b, bs, "Boards", "board", "Board", named, ["name"]);
add("patch", bs, "Boards", "Rename board", { body: input(named, ["name"]), result: wrap("board", ref("Board")) });
add("post", bs + "/columns", "Boards", "Add column", { status: 201, body: input(named, ["name"]), result: wrap("column", ref("Column")) });
add("patch", bs + "/columns/{columnId}", "Boards", "Rename column", { body: input(named, ["name"]), result: wrap("column", ref("Column")) });
add("patch", bs + "/columns/reorder", "Boards", "Reorder all columns", { body: input({ columnIds: arr(uuid) }, ["columnIds"]), result: list("columns", "Column") });
add("delete", bs + "/columns/{columnId}", "Boards", "Remove empty column", { result: list("columns", "Column") });
add("get", bs + "/activity", "Boards", "Read board activity", { result: list("activity", "Activity") });
crud(t, ts, "Tasks", "task", "Task", taskFields, ["title"]);
add("get", t, "Tasks", "List tasks", { result: list("tasks", "Task"), query: [{ name: "columnId", schema: uuid }, { name: "assigneeId", schema: uuid }, { name: "priority", schema: priority }] });
add("post", t, "Tasks", "Create task", { status: 201, body: input({ ...taskFields, columnId: uuid }, ["title", "columnId"]), result: wrap("task", ref("Task")) });
add("patch", ts + "/move", "Tasks", "Move task to zero-based position", { body: input({ columnId: uuid, position: integer }, ["columnId", "position"]), result: wrap("task", ref("Task")) });
add("get", ts + "/activity", "Tasks", "Read task activity", { result: list("activity", "Activity") });
const comments = ts + "/comments";
add("get", comments, "Comments", "List comments", { result: list("comments", "Comment") });
add("post", comments, "Comments", "Add comment", { status: 201, body: input({ content: { ...str(5000), minLength: 1 } }, ["content"]), result: wrap("comment", ref("Comment")) });
add("patch", comments + "/{commentId}", "Comments", "Edit own comment", { body: input({ content: { ...str(5000), minLength: 1 } }, ["content"]), result: wrap("comment", ref("Comment")) });
add("delete", comments + "/{commentId}", "Comments", "Delete own comment");
add("get", n, "Notifications", "List own notifications", { query: [{ name: "page", schema: { type: "integer", minimum: 1, maximum: 10000, default: 1 } }], result: obj({ notifications: arr(ref("Notification")), unreadCount: integer, hasMore: { type: "boolean" } }) });
add("patch", n + "/read-all", "Notifications", "Mark all visible notifications read");
add("patch", n + "/{id}/read", "Notifications", "Mark notification read");

export const openapi = {
  openapi: "3.0.3",
  info: { title: "FlowBoard API", version: "1.0.0", description: "Register or log in, copy accessToken, and authorize with the bearer scheme. Workspace and project permissions apply to protected routes. Browser refresh and logout use the HTTP-only cookie. Socket.IO events are documented in REALTIME.md." },
  servers: [{ url: "/" }],
  paths,
  components: { schemas, securitySchemes: {
    bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    refreshCookie: { type: "apiKey", in: "cookie", name: "refreshToken" },
  } },
};
