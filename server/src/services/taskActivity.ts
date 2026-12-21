import { Prisma, TaskAction } from "../generated/prisma/client";
import { Context } from "../middleware/workspaceAccess";

import type { BoardEvent } from "../realtime/events";

const eventNames: Record<TaskAction, BoardEvent["name"]> = {
  CREATED: "task:created", UPDATED: "task:updated", MOVED: "task:moved",
  DELETED: "task:deleted", UNASSIGNED: "task:assigned",
  COMMENT_ADDED: "comment:created", COMMENT_EDITED: "comment:updated",
  COMMENT_DELETED: "comment:deleted",
};

export async function recordActivity(
  ctx: Context, boardId: string, taskId: string, action: TaskAction,
  details: Prisma.InputJsonObject,
) {
  const commentId = typeof details.commentId === "string" ? details.commentId : undefined;
  ctx.events.push({ name: eventNames[action], boardId, taskId, commentId });
  if (action === "UPDATED" && details.changes && typeof details.changes === "object"
      && "assigneeId" in details.changes) {
    ctx.events.push({ name: "task:assigned", boardId, taskId });
  }
  const changedAssignee = action === "UPDATED" && details.changes &&
    typeof details.changes === "object" && "assigneeId" in details.changes;
  if (action === "CREATED" || changedAssignee || action === "COMMENT_ADDED") {
    const task = await ctx.tx.task.findUniqueOrThrow({ where: { id: taskId } });
    const candidates = new Set(action === "COMMENT_ADDED"
      ? [task.assigneeId, task.reporterId] : [task.assigneeId]);
    for (const userId of candidates) {
      if (!userId || userId === ctx.userId) continue;
      const member = await ctx.tx.workspaceMember.findFirst({
        where: {
          workspaceId: ctx.workspaceId, userId,
          OR: [{ role: { in: ["OWNER", "ADMIN"] } },
            { projects: { some: { project: { boards: { some: { id: boardId } } } } } }],
        },
      });
      if (!member) continue;
      await ctx.tx.notification.create({
        data: { userId, taskId, kind: action === "COMMENT_ADDED" ? "COMMENT" : "ASSIGNMENT" },
      });
      ctx.notifyUsers.add(userId);
    }
  }
  return ctx.tx.taskActivity.create({
    data: { boardId, taskId, actorId: ctx.userId, action, details },
  });
}

// Run before deleting membership so the activity captures the former assignee.
export async function clearAssignments(ctx: Context, userId: string, projectId?: string) {
  const tasks = await ctx.tx.task.findMany({
    where: {
      assigneeId: userId,
      assigneeProjectId: projectId,
      column: { board: { project: { workspaceId: ctx.workspaceId } } },
    },
    select: { id: true, column: { select: { boardId: true } } },
  });
  if (!tasks.length) return;
  await ctx.tx.task.updateMany({
    where: { id: { in: tasks.map(task => task.id) } },
    data: { assigneeId: null, assigneeProjectId: null },
  });
  for (const task of tasks) {
    ctx.events.push({ name: "task:assigned", boardId: task.column.boardId, taskId: task.id });
  }
  await ctx.tx.taskActivity.createMany({
    data: tasks.map(task => ({
      boardId: task.column.boardId, taskId: task.id, actorId: ctx.userId,
      action: TaskAction.UNASSIGNED, details: { previousAssigneeId: userId },
    })),
  });
}


