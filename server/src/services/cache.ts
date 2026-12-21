import { createClient } from "redis";

type Store = { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<unknown> };

export function createJsonCache(store: Store) {
  return async function cached<T>(key: string, read: () => Promise<T>): Promise<T> {
    try {
      const value = await store.get(key);
      if (value !== null) return JSON.parse(value) as T;
    } catch { /* Redis is optional. Read authoritative data on failure. */ }
    const value = await read();
    try { await store.set(key, JSON.stringify(value)); } catch { /* Best effort. */ }
    return value;
  };
}

let client: ReturnType<typeof createClient> | undefined;
let retryAt = 0;

function connection() {
  const url = process.env.REDIS_URL;
  if (!url) return undefined;
  if (client && !client.isOpen) client = undefined;
  if (!client && Date.now() >= retryAt) {
    client = createClient({ url, disableOfflineQueue: true,
      socket: { connectTimeout: 300, reconnectStrategy: false } });
    client.on("error", () => {});
    const current = client;
    void current.connect().catch(() => {
      if (client === current) client = undefined;
      retryAt = Date.now() + 5000;
    });
  }
  return client?.isReady ? client : undefined;
}

async function bounded<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Cache timeout")), 150);
    })]);
  } finally { clearTimeout(timer!); }
}

const cache = createJsonCache({
  async get(key) {
    const redis = connection();
    if (!redis) throw new Error("Cache unavailable");
    return bounded(redis.get(key));
  },
  async set(key, value) {
    const redis = connection();
    if (!redis) return;
    return bounded(redis.set(key, value, { EX: 60 }));
  },
});

export function cachedJson<T>(key: string, read: () => Promise<T>) {
  // Database URL scopes caches shared by different environments/databases.
  return cache("flowboard:v1:" + namespace() + ":" + key, read);
}

import { createHash } from "node:crypto";
function namespace() {
  return createHash("sha256").update(process.env.DATABASE_URL || "").digest("hex").slice(0, 24);
}

export function closeCache() {
  if (client?.isOpen) client.destroy();
  client = undefined;
}

