import { deliveryChannel } from "../jobs/config";
import { createAdapter } from "@socket.io/redis-adapter";
import { createClient } from "redis";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { Server, Socket } from "socket.io";
import { z } from "zod";
import { createApp } from "../app";
import { prisma } from "../config/database";
import { verifyAccessToken } from "../utils/jwt";
import type { Publish } from "./events";

const room = (id: string) => "board:" + id;
const subscription = z.strictObject({ boardId: z.uuid() });
type Reply = (result: { ok: boolean; error?: string }) => void;

// A project assignment or workspace-wide management rights grant read access.
// Query the current membership for the connected users as a batch per board.
async function readers(boardId: string, users: string[]) {
  const project = { boards: { some: { id: boardId } } };
  const rows = await prisma.workspaceMember.findMany({
    where: {
      userId: { in: users },
      workspace: { projects: { some: project } },
      OR: [
        { role: { in: ["OWNER", "ADMIN"] } },
        { projects: { some: { project } } },
      ],
    },
    select: { userId: true, workspaceId: true },
  });
  return new Map(rows.map(row => [row.userId, row.workspaceId]));
}

function subscribe(socket: Socket) {
  socket.join("user:" + socket.data.userId);
  const timer = setTimeout(() => socket.disconnect(true), socket.data.expiresAt - Date.now());
  socket.once("disconnect", () => clearTimeout(timer));
  let generation = 0;
  function leave() {
    generation++;
    if (socket.data.boardId) socket.leave(room(socket.data.boardId));
    delete socket.data.boardId;
    delete socket.data.workspaceId;
  }

  socket.on("board:leave", (input: unknown, ack?: Reply) => {
    const parsed = subscription.safeParse(input);
    const valid = parsed.success && parsed.data.boardId === socket.data.boardId;
    if (valid) leave();
    if (typeof ack === "function") ack({ ok: valid });
  });

  socket.on("board:join", async (input: unknown, ack?: Reply) => {
    const reply = (result: Parameters<Reply>[0]) => {
      if (typeof ack === "function") ack(result);
    };
    const parsed = subscription.safeParse(input);
    if (!parsed.success) return reply({ ok: false, error: "Invalid board ID" });
    leave();
    const request = generation;
    const { boardId } = parsed.data;
    socket.data.boardId = boardId;
    try {
      const allowed = await readers(boardId, [socket.data.userId]);
      if (!socket.connected || request !== generation) return reply({ ok: false });
      const workspaceId = allowed.get(socket.data.userId);
      if (!workspaceId) {
        leave();
        return reply({ ok: false, error: "Board unavailable" });
      }
      socket.data.workspaceId = workspaceId;
      socket.join(room(boardId));
      reply({ ok: true });
    } catch {
      if (request === generation) leave();
      reply({ ok: false, error: "Subscription failed" });
    }
  });
}

export function createFlowServer() {
  const app = createApp();
  const http = createServer(app);
  const origin = process.env.CLIENT_ORIGIN || "http://localhost:5173";
  const io = new Server(http, {
    maxHttpBufferSize: 16 * 1024,
    cors: { origin, credentials: true },
    allowRequest: (req, done) => done(null, !req.headers.origin || req.headers.origin === origin),
  });

  io.use((socket, next) => {
    try {
      const { token } = socket.handshake.auth;
      const payload = verifyAccessToken(token);
      if (typeof payload === "string" || typeof payload.userId !== "string" ||
          typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) {
        throw new Error("Invalid token");
      }
      socket.data.userId = payload.userId;
      socket.data.expiresAt = payload.exp * 1000;
      next();
    } catch {
      next(new Error("Invalid or expired access token"));
    }
  });
  io.on("connection", socket => {
    socket.use(async ([event], next) => {
      if (event !== "board:join") return next();
      try {
        await app.locals.limits.joins.consume(socket.data.userId);
        next();
      } catch { socket.disconnect(true); }
    });
    subscribe(socket);
  });

  const localPublish: Publish = async (workspaceId, events, checkAccess) => {
    const boards = new Set(events.map(event => event.boardId));
    if (checkAccess) {
      for (const socket of io.sockets.sockets.values()) {
        if (socket.data.workspaceId === workspaceId) boards.add(socket.data.boardId);
      }
    }
    for (const boardId of boards) {
      const key = room(boardId);
      const viewers = await io.local.in(key).fetchSockets();
      if (!viewers.length) continue;
      const allowed = await readers(boardId, viewers.map(s => s.data.userId));
      const updates = events.filter(event => event.boardId === boardId);
      for (const socket of viewers) {
        if (!socket.rooms.has(key)) continue;
        if (socket.data.expiresAt <= Date.now()) {
          socket.disconnect(true);
          continue;
        }
        if (allowed.get(socket.data.userId) !== workspaceId) {
          socket.leave(key);
          delete socket.data.workspaceId;
          delete socket.data.boardId;
          socket.emit("board:unavailable", { boardId });
          continue;
        }
        for (const { name, ...data } of updates) socket.emit(name, data);
      }
    }
  };
  io.on("board:commit", (workspaceId, events, checkAccess) => {
    void localPublish(workspaceId, events, checkAccess)
      .catch(error => console.error("Remote board notification failed", error));
  });
  const pub = process.env.REDIS_URL ? createClient({
    url: process.env.REDIS_URL, disableOfflineQueue: true,
    socket: { connectTimeout: 2000, reconnectStrategy: retries => Math.min(100 * (retries + 1), 2000) },
  }) : undefined;
  const sub = pub?.duplicate();
  for (const client of [pub, sub]) client?.on("error", () => {});
  const ready = pub && sub ? Promise.all([pub.connect(), sub.connect()]).then(() => {
    const namespace = createHash("sha256").update(process.env.DATABASE_URL || "").digest("hex").slice(0, 24);
    io.adapter(createAdapter(pub, sub, { key: "flowboard:socket:" + namespace }));
    return sub.subscribe(deliveryChannel(), userId => {
      if (!z.uuid().safeParse(userId).success) return;
      // Each API instance delivers only to its own sockets to avoid duplicates.
      for (const socket of io.sockets.sockets.values()) {
        if (socket.data.userId === userId && socket.data.expiresAt > Date.now()) {
          socket.emit("notifications:changed");
        }
      }
    });
  }) : Promise.resolve();
  app.locals.publish = async (workspaceId: string, events: Parameters<Publish>[1], checkAccess: boolean) => {
    await localPublish(workspaceId, events, checkAccess);
    if (pub?.isReady && sub?.isReady) io.serverSideEmit("board:commit", workspaceId, events, checkAccess);
  };
  http.on("close", () => {
    app.locals.limits.close();
    if (pub?.isOpen) void pub.quit().catch(() => { if (pub.isOpen) pub.destroy(); });
    if (sub?.isOpen) void sub.quit().catch(() => { if (sub.isOpen) sub.destroy(); });
  });
  return { http, io, ready };
}






