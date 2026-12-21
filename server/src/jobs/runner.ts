import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import { prisma } from "../config/database";
import { deliveryChannel, jobNamespace } from "./config";

const attempts = 5;
const pending = { completedAt: null, failedAt: null };

export function startJobs() {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is required for the notification worker");
  const name = "inbox-" + jobNamespace();
  const publisher = new Redis(url, { maxRetriesPerRequest: 1, commandTimeout: 3000 });
  const queue = new Queue(name, {
    connection: { url, maxRetriesPerRequest: 1 },
    defaultJobOptions: {
      attempts, backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: true, removeOnFail: true,
    },
  });

  const worker = new Worker<{ id: string }>(name, async job => {
    const { id } = job.data;
    const row = await prisma.notificationDelivery.findFirst({ where: { id, ...pending } });
    if (!row) return;
    try {
      // A repeat publish only refreshes the inbox. It never inserts a second alert.
      const subscribers = await publisher.publish(deliveryChannel(), row.userId);
      if (!subscribers) throw new Error("No API subscriber");
      await prisma.notificationDelivery.updateMany({
        where: { id, ...pending },
        data: { completedAt: new Date(), attempts: { increment: 1 }, lastError: null },
      });
    } catch (error) {
      await prisma.notificationDelivery.updateMany({
        where: { id, ...pending },
        data: {
          attempts: { increment: 1 }, lastError: "Inbox refresh publish failed",
          failedAt: job.attemptsMade + 1 >= attempts ? new Date() : null,
        },
      });
      throw error;
    }
  }, { connection: { url, maxRetriesPerRequest: null }, concurrency: 5 });

  let lastWarning = 0;
  function warn() {
    if (Date.now() - lastWarning > 30000) {
      console.warn("Notification worker connection or dispatch failed. Retrying.");
      lastWarning = Date.now();
    }
  }
  publisher.on("error", warn);
  queue.on("error", warn);
  worker.on("error", warn);
  worker.on("failed", job => console.warn("Inbox job failed", job?.id, job?.attemptsMade));

  async function dispatch() {
    // Revisit unfinished jobs after a minute in case Redis lost its queue.
    const rows = await prisma.notificationDelivery.findMany({
      where: { ...pending, OR: [{ queuedAt: null }, { queuedAt: { lt: new Date(Date.now() - 60000) } }] },
      orderBy: { createdAt: "asc" }, take: 100, select: { id: true },
    });
    if (!rows.length) return;
    await queue.addBulk(rows.map(({ id }) => ({ name: "refresh", data: { id }, opts: { jobId: id } })));
    await prisma.notificationDelivery.updateMany({
      where: { id: { in: rows.map(row => row.id) } }, data: { queuedAt: new Date() },
    });
  }

  let inflight: Promise<void> | undefined;
  function poll() {
    if (!inflight) inflight = dispatch().catch(warn).finally(() => { inflight = undefined; });
  }
  const timer = setInterval(poll, 500);
  poll();
  return {
    ready: Promise.all([queue.waitUntilReady(), worker.waitUntilReady()]),
    async close() {
      clearInterval(timer);
      await inflight;
      await worker.close();
      await queue.close();
      publisher.disconnect();
    },
  };
}
