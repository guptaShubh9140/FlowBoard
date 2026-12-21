const request = require("supertest");
const { test } = require("@jest/globals");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync, readdirSync } = require("node:fs");
const { Client } = require("pg");
require("dotenv/config");

test("workspace permissions and project lifecycle", async () => {
  const cleanups = [];
  const t = {
    after: cleanup => cleanups.push(cleanup),
    async test(name, options, run) {
      if (typeof options === "function") run = options;
      else if (options.skip) return;
      try { await run(t); }
      catch (error) { throw new Error(name + ": " + error.message, { cause: error }); }
    },
  };
  try {
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname), "Use a local PostgreSQL instance");
  const db = "flowboard_test_" + randomUUID().replaceAll("-", "");
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  let created = false;
  let server, prisma, client, io, jobs;
  t.after(async () => {
    if (jobs) await jobs.close();
    require('../dist/services/cache').closeCache();
    if (io) await io.close();
    if (prisma) await prisma.$disconnect();
    if (client) await client.end();
    if (created) await admin.query('DROP DATABASE "' + db + '"');
    await admin.end();
  });
  await admin.query('CREATE DATABASE "' + db + '"');
  created = true;
  url.pathname = "/" + db;
  process.env.DATABASE_URL = url.href;
  process.env.JWT_ACCESS_SECRET = randomUUID();
  process.env.JWT_REFRESH_SECRET = randomUUID();
  client = new Client({ connectionString: url.href });
  await client.connect();
  for (const dir of readdirSync("prisma/migrations", { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort()) {
    await client.query(readFileSync("prisma/migrations/" + dir + "/migration.sql", "utf8"));
  }
  prisma = require("../dist/config/database").prisma;
  async function waitForDelivery(id, check) {
    for (let i = 0; i < 100; i++) {
      const row = await prisma.notificationDelivery.findUniqueOrThrow({ where: { id } });
      if (check(row)) return row;
      await new Promise(resolve => setTimeout(resolve, 75));
    }
    assert.fail("Delivery did not reach expected state");
  }
  let retryId;
  if (process.env.REDIS_URL) {
    const recipient = await prisma.user.create({
      data: { name: "Offline", email: "offline@example.com", passwordHash: "unused" },
    });
    const row = await prisma.notificationDelivery.create({ data: { userId: recipient.id } });
    retryId = row.id;
    jobs = require("../dist/jobs/runner").startJobs();
    await jobs.ready;
    await waitForDelivery(row.id, item => item.attempts > 0 && !item.completedAt);
  }
  const { createFlowServer } = require("../dist/realtime/server");
  const primary = createFlowServer();
  ({ http: server, io } = primary);
  await primary.ready;
  await t.test("Worker picks up offline deliveries and retries after API recovery",
    { skip: !retryId }, async () => {
      const result = await waitForDelivery(retryId, row => row.completedAt);
      assert.ok(result.attempts >= 2);
      assert.equal(result.lastError, null);
      assert.equal(result.failedAt, null);
    });
  const { generateAccessToken, generateRefreshToken } = require("../dist/utils/jwt");
  server.listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api/workspaces";
  await t.test("API security and session lifecycle", async t => {
    await require("./security.cjs")(t, new URL(base).origin, createFlowServer);
  });
  async function call(user, method, path, expected, body) {
    let req = request(server)[method.toLowerCase()]("/api/workspaces" + path);
    if (user) req = req.set("Authorization", "Bearer " + generateAccessToken(user.id));
    if (body !== undefined) req = req.send(body);
    const res = await req.expect(expected);
    return res.body;
  }
  const [owner, adminUser, pm, dev, outsider] = await Promise.all(
    ["owner","admin","manager","dev","outside"].map(name => prisma.user.create({
      data: { name, email: name + "@example.com", passwordHash: "private" },
    })));
  assert.notEqual(generateRefreshToken(dev.id), generateRefreshToken(dev.id));
  const create = async user => "/" + (await call(user,"POST","",201,{name:"Team"})).workspace.id;
  const w = await create(owner);
  const other = await create(owner);
  const m = w + "/members";
  await call(null,"GET",m,401);
  await call(outsider,"GET",m,404);
  await call(owner,"PATCH",w,200,{description:null});
  await call(owner,"POST",m,201,{email:adminUser.email,role:"ADMIN"});
  await call(adminUser,"POST",m,403,{email:pm.email,role:"ADMIN"});
  await call(adminUser,"POST",m,201,{email:pm.email,role:"PROJECT_MANAGER"});
  await call(owner,"POST",m,201,{email:dev.email});
  await call(owner,"POST",m,409,{email:dev.email});
  const {members} = await call(dev,"GET",m,200);
  assert.equal(members.length,4);
  assert.ok(members.every(row => !("passwordHash" in row) && row.email));
  await call(adminUser,"DELETE",m+"/"+owner.id,403);
  await call(adminUser,"PATCH",m+"/"+dev.id,403,{role:"ADMIN"});
  await call(owner,"PATCH",m+"/"+dev.id,200,{role:"PROJECT_MANAGER"});
  await call(owner,"PATCH",m+"/"+dev.id,200,{role:"DEVELOPER"});
  const projects = w + "/projects";
  await call(dev,"POST",projects,403,{name:"Hidden"});
  await call(pm,"POST",projects,400,{name:" "});
  const { project } = await call(pm,"POST",projects,201,{name:"Flow"});
  const p = projects + "/" + project.id;
  const team = p + "/members";
  assert.equal((await call(pm,"GET",team,200)).members[0].userId,pm.id);
  await call(owner,"GET",other+"/projects/"+project.id,404);
  await call(dev,"GET",p,404);
  assert.equal((await call(dev,"GET",projects,200)).projects.length,0);
  await call(pm,"POST",team,404,{userId:outsider.id});
  await call(pm,"POST",team,201,{userId:dev.id});
  await call(pm,"POST",team,409,{userId:dev.id});
  await call(dev,"GET",p,200);
  await call(dev,"PATCH",p,403,{name:"Unauthorized"});
  await call(pm,"PATCH",p,200,{name:"Updated"});
  await call(pm,"DELETE",p,403);
  await t.test("Kanban board access, ordering and deletion", async () => {
    const boards = p + "/boards";
    await call(null, "GET", boards, 401);
    await call(outsider, "GET", boards, 404);
    await call(dev, "POST", boards, 403, { name: "Blocked" });
    await call(pm, "POST", boards, 400, { name: " " });
    const { board } = await call(pm, "POST", boards, 201, { name: "Sprint" });
    const b = boards + "/" + board.id;
    const cols = b + "/columns";
    assert.deepEqual(board.columns.map(c => c.name),
      ["Backlog", "To Do", "In Progress", "Review", "Done"]);
    assert.equal((await call(dev, "GET", boards, 200)).boards.length, 1);
    await call(dev, "PATCH", b, 403, { name: "Blocked" });
    await call(dev, "POST", cols, 403, { name: "Blocked" });
    await call(pm, "DELETE", b, 403);
    await call(owner, "PATCH", b, 200, { name: "Sprint 1" });
    const second = (await call(owner, "POST", boards, 201, { name: "Other" })).board;
    const foreign = second.columns[0].id;
    await call(pm, "PATCH", cols + "/" + foreign, 404, { name: "Wrong board" });
    await call(pm, "DELETE", cols + "/" + foreign, 404);
    const sibling = (await call(owner, "POST", projects, 201, { name: "Sibling" })).project;
    const siblingPath = projects + "/" + sibling.id + "/boards";
    await call(owner, "GET", siblingPath + "/" + board.id, 404);
    await call(pm, "GET", siblingPath, 404);
    await call(owner, "GET", other + "/projects/" + project.id + "/boards", 404);

    const extra = await Promise.all(["QA", "Ready"].map(name =>
      call(pm, "POST", cols, 201, { name })));
    assert.deepEqual(extra.map(r => r.column.position).sort(), [5, 6]);
    const current = (await call(dev, "GET", b, 200)).board;
    assert.equal(current.name, "Sprint 1");
    const ids = current.columns.map(c => c.id).reverse();
    await call(pm, "PATCH", cols + "/" + ids[0], 200, { name: "Release" });
    const reorder = columnIds => call(pm, "PATCH", cols + "/reorder", 400, { columnIds });
    await reorder(ids.slice(1));
    await reorder([ids[1], ...ids.slice(1)]);
    await reorder([foreign, ...ids.slice(1)]);
    await call(pm, "PATCH", cols + "/reorder", 200, { columnIds: ids });
    const saved = (await call(dev, "GET", b, 200)).board.columns;
    assert.deepEqual(saved.map(c => c.id), ids);
    assert.equal(saved[0].name, "Release");
    for (const id of ids.slice(1)) {
      const { columns } = await call(pm, "DELETE", cols + "/" + id, 200);
      assert.deepEqual(columns.map(c => c.position), columns.map((_, i) => i));
    }
    await call(pm, "DELETE", cols + "/" + ids[0], 409);
    await call(adminUser, "DELETE", b, 200);
    await call(dev, "GET", b, 404);
    assert.equal(await prisma.boardColumn.count({ where: { boardId: board.id } }), 0);
  });

  await t.test("Tasks and comments", async (t) => {
    await require("./tasks.cjs")({ t, call, p, owner, adminUser, pm, dev, outsider, other, prisma });
  });

  await t.test("Socket.IO board collaboration", async t => {
    await require("./realtime.cjs")({
      t, call, p, owner, pm, dev, outsider, generateAccessToken,
      origin: new URL(base).origin, io,
    });
  });
  await t.test("Redis delivers between separate HTTP servers", async () => {
    if (!process.env.REDIS_URL) return;
    const secondary = createFlowServer();
    await secondary.ready;
    secondary.http.listen(0, "127.0.0.1");
    await require("node:events").once(secondary.http, "listening");
    const socket = require("socket.io-client").io("http://127.0.0.1:" + secondary.http.address().port, {
      auth: { token: generateAccessToken(dev.id) }, transports: ["websocket"],
    });
    try {
      await require("node:events").once(socket, "connect");
      const board = (await call(pm, "POST", p + "/boards", 201, { name: "Distributed" })).board;
      assert.ok((await socket.timeout(3000).emitWithAck("board:join", { boardId: board.id })).ok);
      function event(name) {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error("Missing " + name)), 4000);
          socket.once(name, data => { clearTimeout(timer); resolve(data); });
        });
      }
      const received = event("task:created");
      const notification = event("notifications:changed");
      const { task } = await call(pm, "POST", p + "/boards/" + board.id + "/tasks", 201, {
        title: "Across servers", columnId: board.columns[0].id, assigneeId: dev.id,
      });
      assert.equal((await received).taskId, task.id);
      await notification;
      const revoked = event("board:unavailable");
      await call(pm, "DELETE", p + "/members/" + dev.id, 200);
      await revoked;
      assert.equal((await socket.timeout(3000).emitWithAck("board:join", { boardId: board.id })).ok, false);
      await call(pm, "POST", p + "/members", 201, { userId: dev.id });
    } finally { socket.disconnect(); await secondary.io.close(); }
  });
  await t.test("Notification ownership, persistence and access", async () => {
    const endpoint = new URL(base).origin + "/api/notifications";
    async function inbox(user, suffix = "", method = "GET", expected = 200) {
      const r = await fetch(endpoint + suffix, {
        method, headers: user ? { Authorization: "Bearer " + generateAccessToken(user.id) } : {},
      });
      assert.equal(r.status, expected);
      return r.json();
    }
    await inbox(null, "", "GET", 401);
    const board = (await call(pm, "POST", p + "/boards", 201, { name: "Alerts" })).board;
    const tasks = p + "/boards/" + board.id + "/tasks";
    const { task } = await call(pm, "POST", tasks, 201, {
      title: "Notification task", columnId: board.columns[0].id, assigneeId: dev.id,
    });
    const mine = await inbox(dev);
    const n = mine.notifications.find(n => n.taskId === task.id);
    assert.ok(n);
    assert.equal(n.kind, "ASSIGNMENT");
    await inbox(outsider, "/" + n.id + "/read", "PATCH", 404);
    await inbox(dev, "/" + n.id + "/read", "PATCH");
    await inbox(dev, "/" + n.id + "/read", "PATCH");
    assert.ok((await inbox(dev)).notifications.find(x => x.id === n.id).readAt);
    await call(dev, "POST", tasks + "/" + task.id + "/comments", 201, { content: "Hello" });
    assert.ok((await inbox(pm)).notifications.some(n => n.taskId === task.id && n.kind === "COMMENT"));
    assert.equal((await inbox(dev)).notifications.filter(n => n.taskId === task.id).length, 1);
    await inbox(pm, "/read-all", "PATCH");
    assert.equal((await inbox(pm)).unreadCount, 0);
    await call(pm, "DELETE", p + "/members/" + dev.id, 200);
    assert.ok(!(await inbox(dev)).notifications.some(n => n.taskId === task.id));
    await call(pm, "POST", p + "/members", 201, { userId: dev.id });
  });
  await call(pm,"DELETE",team+"/"+dev.id,200);
  await call(dev,"GET",p,404);
  await call(dev,"GET",p+"/boards",404);
  await call(adminUser,"POST",team,201,{userId:dev.id});
  await call(owner,"DELETE",m+"/"+dev.id,200);
  assert.equal((await call(owner,"GET",team,200)).members.length,1);
  await call(owner,"POST",w+"/leave",403);
  await call(owner,"POST",w+"/transfer-ownership",404,{userId:outsider.id});
  await call(owner,"POST",w+"/transfer-ownership",200,{userId:adminUser.id});
  await call(owner,"DELETE",w,403);
  await call(owner,"POST",w+"/leave",200);
  await call(owner,"GET",w,404);
  await call(adminUser,"DELETE",p,200);
  await call(adminUser,"GET",p,404);
  assert.equal(await prisma.board.count({ where: { projectId: project.id } }), 0);
  await call(adminUser,"DELETE",w,200);
  } finally {
    for (const cleanup of cleanups.reverse()) await cleanup();
  }
});
