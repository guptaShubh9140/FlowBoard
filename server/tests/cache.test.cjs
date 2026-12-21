const { createJsonCache, cachedJson, closeCache } = require("../dist/services/cache");
afterEach(closeCache);

test("repeated reads reuse cached values and revised keys miss", async () => {
  const entries = new Map();
  const read = jest.fn(async () => ({ count: 1 }));
  const cached = createJsonCache({
    get: async key => entries.get(key) ?? null,
    set: async (key, value) => entries.set(key, value),
  });
  expect(await cached("a", read)).toEqual({ count: 1 });
  await cached("a", read);
  expect(read).toHaveBeenCalledTimes(1);
  await cached("b", read);
  expect(read).toHaveBeenCalledTimes(2);
  entries.set("b", "bad JSON");
  await cached("b", read);
  expect(read).toHaveBeenCalledTimes(3);
});

test("cache failures use the database and do not swallow database errors", async () => {
  const cached = createJsonCache({
    get: async () => { throw Error("offline"); },
    set: async () => { throw Error("offline"); },
  });
  expect(await cached("key", async () => ({ ok: true }))).toEqual({ ok: true });
  await expect(cached("key", async () => { throw Error("database failed"); })).rejects.toThrow("database failed");
});

test("unreachable Redis falls back to the database", async () => {
  const old = process.env.REDIS_URL;
  process.env.REDIS_URL = "redis://127.0.0.1:1";
  try {
    expect(await cachedJson("offline", async () => ({ ok: true }))).toEqual({ ok: true });
  } finally {
    if (old === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = old;
  }
});
