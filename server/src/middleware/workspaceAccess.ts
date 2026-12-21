import { queueInboxRefresh } from "../jobs/outbox";
import { randomUUID } from "node:crypto";
import type { BoardEvent, Publish } from "../realtime/events";
import { RequestHandler } from "express";
import { ZodError } from "zod";
import { prisma } from "../config/database";
import { Prisma, WorkspaceRole } from "../generated/prisma/client";
import { AuthenticatedRequest } from "./authMiddleware";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type Context = {
  tx: Prisma.TransactionClient;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  req: AuthenticatedRequest;
  events: BoardEvent[];
  notifyUsers: Set<string>;
};

export function requireRole(role: WorkspaceRole, ...allowed: WorkspaceRole[]) {
  if (!allowed.includes(role)) throw new ApiError(403, "Insufficient permissions");
}

export function workspaceAction(
  action: (context: Context) => Promise<unknown>,
  status = 200,
): RequestHandler {
  return async (req: AuthenticatedRequest, res) => {
    const userId = req.userId;
    const workspaceId = req.params.workspaceId;
    if (!userId) return res.status(401).json({ message: "Authentication required" });
    if (typeof workspaceId !== "string" || !workspaceId.trim()) {
      return res.status(400).json({ message: "A valid workspace ID is required" });
    }
    try {
      const events: BoardEvent[] = [];
      const notifyUsers = new Set<string>();
      const writing = !["GET", "HEAD"].includes(req.method);
      const result = await prisma.$transaction(async (tx) => {
        // Serialize membership changes and writes before checking the current role.
        if (writing) {
          await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${workspaceId} FOR UPDATE`;
        }
        const membership = await tx.workspaceMember.findUnique({
          where: { userId_workspaceId: { userId, workspaceId } },
        });
        if (!membership) throw new ApiError(404, "Workspace not found");
        if (writing) {
          await tx.workspace.update({ where: { id: workspaceId }, data: { cacheRevision: randomUUID() } });
        }
        const result = await action({ tx, workspaceId, userId, role: membership.role, req, events, notifyUsers });
        await queueInboxRefresh(tx, notifyUsers);
        return result;
      });
      // Only committed writes can reach sockets. A delivery failure must never
      // turn a successful mutation into a retryable HTTP error.
      const publish: Publish | undefined = req.app.locals.publish;
      if (writing && publish) {
        void publish(workspaceId, events, !req.params.boardId || req.method === "DELETE" && !events.length)
          .catch(error => console.error("Board notification failed", error));
      }

      return res.status(status).json(result);
    } catch (error) {
      if (error instanceof ApiError) return res.status(error.status).json({ message: error.message });
      if (error instanceof ZodError) return res.status(400).json({ message: error.issues[0]?.message });
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2002") return res.status(409).json({ message: "A record with these values already exists" });
        if (error.code === "P2025") return res.status(404).json({ message: "Record not found" });
      }
      console.error("Workspace request failed", error);
      return res.status(500).json({ message: "Internal server error" });
    }
  };
}





