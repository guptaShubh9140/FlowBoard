import { ApiError, Context, workspaceAction } from "../middleware/workspaceAccess";
import { loadTask, requireTaskManager, taskBoard } from "../middleware/taskAccess";
import { recordActivity } from "../services/taskActivity";
import { createInput, editInput, filters, moveInput } from "../validators/task";

const omit = { assigneeProjectId: true } as const;

async function assignment(ctx: Context, projectId: string, assigneeId?: string | null) {
  if (assigneeId === undefined) return {};
  if (assigneeId === null) return { assigneeProjectId: null, assigneeId: null };
  const member = await ctx.tx.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: assigneeId } },
  });
  if (!member) throw new ApiError(400, "Assign tasks only to members of this project");
  return { assigneeProjectId: projectId, assigneeId };
}

async function columnSize(ctx: Context, boardId: string, id: string) {
  const column = await ctx.tx.boardColumn.findFirstOrThrow({
    where: { id, boardId }, select: { _count: { select: { tasks: true } } },
  });
  return column._count.tasks;
}

export const createTask = workspaceAction(async (ctx) => {
  const board = await taskBoard(ctx);
  requireTaskManager(ctx);
  const { assigneeId, ...fields } = createInput.parse(ctx.req.body);
  const position = await columnSize(ctx, board.id, fields.columnId);
  const assigned = await assignment(ctx, board.projectId, assigneeId);
  const task = await ctx.tx.task.create({
    data: { ...fields, ...assigned, position, reporterId: ctx.userId }, omit,
  });
  await recordActivity(ctx, board.id, task.id, "CREATED", {
    title: task.title, columnId: task.columnId, position, assigneeId: task.assigneeId,
    priority: task.priority, dueDate: task.dueDate?.toISOString() ?? null,
  });
  return { task };
}, 201);

export const listTasks = workspaceAction(async (ctx) => {
  const board = await taskBoard(ctx);
  const tasks = await ctx.tx.task.findMany({
    where: { column: { boardId: board.id }, ...filters.parse(ctx.req.query) },
    orderBy: [{ column: { position: "asc" } }, { position: "asc" }], omit,
  });
  return { tasks };
});

export const getTask = workspaceAction(async (ctx) => {
  const { task } = await loadTask(ctx);
  return { task };
});

export const editTask = workspaceAction(async (ctx) => {
  const { board, task: before } = await loadTask(ctx);
  requireTaskManager(ctx);
  const { assigneeId, ...fields } = editInput.parse(ctx.req.body);
  const assigned = await assignment(ctx, board.projectId, assigneeId);
  const task = await ctx.tx.task.update({
    where: { id: before.id }, data: { ...fields, ...assigned }, omit,
  });
  const changes: Record<string, { from: string | null; to: string | null }> = {};
  for (const key of ["title", "description", "priority", "assigneeId", "dueDate"] as const) {
    const from = key === "dueDate" ? before.dueDate?.toISOString() ?? null : before[key];
    const to = key === "dueDate" ? task.dueDate?.toISOString() ?? null : task[key];
    if (from !== to) changes[key] = { from, to };
  }
  if (Object.keys(changes).length) {
    await recordActivity(ctx, board.id, task.id, "UPDATED", { changes });
  }
  return { task };
});

export const moveTask = workspaceAction(async (ctx) => {
  const { board, task: before } = await loadTask(ctx);
  if (before.assigneeId !== ctx.userId) requireTaskManager(ctx);
  const { columnId, position } = moveInput.parse(ctx.req.body);
  const same = columnId === before.columnId;
  const size = await columnSize(ctx, board.id, columnId);
  if (position > size - (same ? 1 : 0)) {
    throw new ApiError(400, "Position is outside the destination column");
  }
  if (same && position === before.position) return { task: before };

  // Workspace writes are serialized. Shift only neighbors between the old and
  // new slots. The deferred unique constraint checks the final order at commit.
  if (!same || position > before.position) {
    await ctx.tx.task.updateMany({
      where: { columnId: before.columnId, position: { gt: before.position, lte: same ? position : undefined } },
      data: { position: { decrement: 1 } },
    });
  }
  if (!same || position < before.position) {
    await ctx.tx.task.updateMany({
      where: { columnId, position: { gte: position, lt: same ? before.position : undefined } },
      data: { position: { increment: 1 } },
    });
  }
  const task = await ctx.tx.task.update({
    where: { id: before.id }, data: { columnId, position }, omit,
  });
  await recordActivity(ctx, board.id, task.id, "MOVED", {
    from: { columnId: before.columnId, position: before.position },
    to: { columnId, position },
  });
  return { task };
});

export const deleteTask = workspaceAction(async (ctx) => {
  const { board, task } = await loadTask(ctx);
  requireTaskManager(ctx);
  await ctx.tx.task.delete({ where: { id: task.id } });
  await ctx.tx.task.updateMany({
    where: { columnId: task.columnId, position: { gt: task.position } },
    data: { position: { decrement: 1 } },
  });
  await recordActivity(ctx, board.id, task.id, "DELETED", {
    title: task.title, columnId: task.columnId, position: task.position,
  });
  return { message: "Task deleted" };
});

async function history(ctx: Context, boardId: string, taskId?: string) {
  const activity = await ctx.tx.taskActivity.findMany({
    where: { boardId, taskId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { actor: { select: { id: true, name: true } } },
  });
  return { activity };
}

export const listTaskActivity = workspaceAction(async (ctx) => {
  const { board, task } = await loadTask(ctx);
  return history(ctx, board.id, task.id);
});

export const listBoardActivity = workspaceAction(async (ctx) => {
  const board = await taskBoard(ctx);
  return history(ctx, board.id);
});
