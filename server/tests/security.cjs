const assert = require("node:assert/strict");
const { once } = require("node:events");

module.exports = async (t, origin, createFlowServer) => {
  function post(route, body, headers = {}, host = origin) {
    return fetch(host + "/api/auth/" + route, {
      method: "POST", headers: { "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  }
  const creds = { email: "security@example.com", password: "test-password-123" };
  const user = { ...creds, name: "Tester" };
  assert.equal((await post("register", { ...user, email: "invalid" })).status, 400);
  assert.equal((await post("register", { ...user, password: "é".repeat(37) })).status, 400);
  assert.equal((await post("register", { ...user, role: "ADMIN" })).status, 400);
  assert.equal((await post("register", "{")).status, 400);
  assert.equal((await post("register", { name: "a".repeat(65536) })).status, 413);
  assert.equal((await post("register", user, { Origin: "https://invalid.example" })).status, 403);
  const created = await post("register", user);
  assert.equal(created.status, 201);
  assert.equal(created.headers.get("x-content-type-options"), "nosniff");
  assert.equal(created.headers.get("cache-control"), "no-store");
  assert.equal(created.headers.get("x-powered-by"), null);
  const login = await post("login", creds);
  assert.equal(login.status, 200);
  assert.equal(login.headers.get("ratelimit-remaining"), "9");
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const refreshed = await post("refresh", {}, { cookie });
  assert.equal(refreshed.status, 200);
  const { accessToken } = await refreshed.json();
  assert.equal((await fetch(origin + "/api/auth/me", {
    headers: { Authorization: "Bearer " + accessToken },
  })).status, 200);
  assert.equal((await post("logout", {}, { cookie })).status, 200);
  assert.equal((await post("refresh", {}, { cookie })).status, 401);

  await t.test("Registration quota spans API instances", { skip: !process.env.REDIS_URL }, async () => {
    const second = createFlowServer();
    try {
      await second.ready;
      second.http.listen(0, "127.0.0.1");
      await once(second.http, "listening");
      const host = "http://127.0.0.1:" + second.http.address().port;
      for (let i = 0; i < 6; i++) {
        assert.equal((await post("register", {}, {}, i % 2 ? host : origin)).status, 400);
      }
      const blocked = await post("register", {}, {}, host);
      assert.equal(blocked.status, 429);
      assert.ok(Number(blocked.headers.get("retry-after")) > 0);
      assert.equal(blocked.headers.get("ratelimit-remaining"), "0");
    } finally { await second.io.close(); }
  });
  await t.test("Local fallback enforces a quota without Redis", async () => {
    const url = process.env.REDIS_URL;
    delete process.env.REDIS_URL;
    const { createLimits, networkKey } = require("../dist/middleware/security");
    const limits = createLimits();
    if (url) process.env.REDIS_URL = url;
    assert.equal(networkKey("::ffff:127.0.0.1"), networkKey("127.0.0.1"));
    assert.equal(networkKey("2001:db8::1"), networkKey("2001:db8::2"));
    for (let i = 0; i < 60; i++) await limits.joins.consume("test");
    await assert.rejects(limits.joins.consume("test"));
    limits.close();
  });
};
