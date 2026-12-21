import { queueInboxRefresh } from "../jobs/outbox";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/database";
import { Prisma } from "../generated/prisma/client";
import { AuthenticatedRequest } from "../middleware/authMiddleware";

const router = Router();
function visible(userId: string): Prisma.NotificationWhereInput {
  return {
    userId,
    task: { column: { board: { project: {
      workspace: { members: { some: { userId } } },
      OR: [
        { members: { some: { userId } } },
        { workspace: { members: { some: { userId, role: { in: ["OWNER", "ADMIN"] } } } } },
      ],
    } } } },
  };
}

router.get("/", async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = z.object({
      page: z.coerce.number().int().min(1).max(10000).default(1),
    }).parse(req.query);
    const where = visible(req.userId!);
    const [notifications, unreadCount] = await prisma.$transaction([
      prisma.notification.findMany({
        where, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (input.page - 1) * 20, take: 21,
        include: { task: { select: { title: true } } },
      }),
      prisma.notification.count({ where: { ...where, readAt: null } }),
    ]);
    res.json({ notifications: notifications.slice(0,20), unreadCount, hasMore: notifications.length > 20 });
  } catch (error) {
    if (error instanceof z.ZodError) { res.status(400).json({ message: "Invalid page" }); return; }
    next(error);
  }
});

router.patch("/read-all", async (req: AuthenticatedRequest, res, next) => {
  try {
    await prisma.$transaction(async tx => {
      await tx.notification.updateMany({
        where: { ...visible(req.userId!), readAt: null }, data: { readAt: new Date() },
      });
      await queueInboxRefresh(tx, [req.userId!]);
    });
    res.json({ message: "Notifications marked as read" });
  } catch (error) { next(error); }
});

router.patch("/:id/read", async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = z.uuid().parse(req.params.id);
    const notification = await prisma.notification.findFirst({ where: { ...visible(req.userId!), id } });
    if (!notification) { res.status(404).json({ message: "Notification not found" }); return; }
    await prisma.$transaction(async tx => {
      await tx.notification.updateMany({
        where: { ...visible(req.userId!), id, readAt: null }, data: { readAt: new Date() },
      });
      await queueInboxRefresh(tx, [req.userId!]);
    });
    res.json({ message: "Notification marked as read" });
  } catch (error) {
    if (error instanceof z.ZodError) { res.status(400).json({ message: "Invalid notification ID" }); return; }
    next(error);
  }
});

export default router;

