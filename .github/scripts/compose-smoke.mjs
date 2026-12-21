import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const origin = process.env.CLIENT_ORIGIN || "http://localhost:8080";
const get = async path => {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 200, path);
  return response;
};

const html = await (await get("/")).text();
assert.match(html, /<div id="root"/);
const asset = html.match(/src="([^"]+\.js)"/)?.[1];
assert.ok(asset, "Frontend bundle must be referenced");
await get(asset);
await get("/api/health");
const spec = await (await get("/api-docs/openapi.json")).json();
assert.ok(spec.paths["/api/auth/login"].post);
await get("/api-docs/");

let token;
async function send(path, method, body, expected = 200, extraHeaders = {}) {
  const response = await fetch(origin + path, {
    method,
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...extraHeaders,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const data = await response.json();
  assert.equal(response.status, expected, method + " " + path + " " + (data.message || ""));
  return { response, data };
}

const email = "ci-" + randomUUID() + "@example.com";
const password = randomUUID();
await send("/api/auth/register", "POST", { name: "CI test", email, password }, 201);
const login = await send("/api/auth/login", "POST", { email, password });
token = login.data.accessToken;
assert.ok(token);
const cookie = login.response.headers.get("set-cookie")?.split(";")[0];
assert.ok(cookie?.startsWith("refreshToken="));
const refreshed = await send("/api/auth/refresh", "POST", undefined, 200, { Cookie: cookie });
token = refreshed.data.accessToken;
const { data: { workspace } } = await send("/api/workspaces", "POST", { name: "CI workspace" }, 201);
const workspacePath = "/api/workspaces/" + workspace.id;
const { data: { project } } = await send(workspacePath + "/projects", "POST", { name: "CI project" }, 201);
const projectPath = workspacePath + "/projects/" + project.id;
const { data: { board } } = await send(projectPath + "/boards", "POST", { name: "CI board" }, 201);
const boardPath = projectPath + "/boards/" + board.id;
assert.equal(board.columns.length, 5);
const { data: { task } } = await send(boardPath + "/tasks", "POST", { title: "CI task", columnId: board.columns[0].id }, 201);
await send(boardPath + "/tasks/" + task.id + "/move", "PATCH", { columnId: board.columns[1].id, position: 0 });
const { data: { board: after } } = await send(boardPath, "GET", undefined);
assert.equal(after.columns[1].tasks[0].id, task.id);
const handshake = await fetch(origin + "/socket.io/?EIO=4&transport=polling", {
  headers: { Origin: origin }, signal: AbortSignal.timeout(10000),
});
assert.equal(handshake.status, 200);
assert.match(await handshake.text(), /^0\{/);
await send("/api/auth/logout", "POST", undefined, 200, { Cookie: cookie });
console.log("Compose smoke test passed: frontend, Swagger, authentication, board writes, cache reads and Socket.IO handshake.");

