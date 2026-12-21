import { cachedJson } from "../services/cache";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client";
import { getVisibleProject } from "../middleware/projectAccess";
import { ApiError, Context, requireRole, workspaceAction } from "../middleware/workspaceAccess";

const defaults = ["Backlog", "To Do", "In Progress", "Review", "Done"];
const named = z.object({ name: z.string().trim().min(1).max(120) }).strict();
const order = z.object({ columnIds: z.array(z.uuid()).min(1) }).strict();
const withColumns = { columns: { orderBy: { position: "asc" } } } as const;

async function boardProject(ctx: Context) {
  const project = await getVisibleProject(ctx);
  if (!["GET", "HEAD"].includes(ctx.req.method)) {
    requireRole(ctx.role, "OWNER", "ADMIN", "PROJECT_MANAGER");
  }
  return project.id;
}

async function loadBoard(ctx: Context) {
  const projectId = await boardProject(ctx);
  const id = z.uuid().parse(ctx.req.params.boardId);
  return ctx.tx.board.findFirstOrThrow({ where: { id, projectId }, include: withColumns });
}

export const listBoards = workspaceAction(async (ctx) => {
  const projectId = await boardProject(ctx);
  const boards = await ctx.tx.board.findMany({
    where: { projectId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return { boards };
});

export const createBoard = workspaceAction(async (ctx) => {
  const projectId = await boardProject(ctx);
  const { name } = named.parse(ctx.req.body);
  const board = await ctx.tx.board.create({
    data: {
      name, projectId,
      columns: { create: defaults.map((name, position) => ({ name, position })) },
    },
    include: withColumns,
  });
  return { board };
}, 201);

export const getBoard = workspaceAction(async (ctx) => {
  const projectId = await boardProject(ctx);
  const id = z.uuid().parse(ctx.req.params.boardId);
  const { cacheRevision } = await ctx.tx.workspace.findUniqueOrThrow({
    where: { id: ctx.workspaceId }, select: { cacheRevision: true },
  });
  const board = await cachedJson(
    [ctx.workspaceId, cacheRevision, projectId, id].join(":"),
    () => ctx.tx.board.findFirstOrThrow({
    where: { id, projectId },
    include: {
      columns: {
        orderBy: { position: "asc" },
        include: {
          tasks: { orderBy: { position: "asc" }, omit: { assigneeProjectId: true } },
        },
      },
    },
  }));
  return { board };
});

export const renameBoard = workspaceAction(async (ctx) => {
  const { id } = await loadBoard(ctx);
  const board = await ctx.tx.board.update({
    where: { id }, data: named.parse(ctx.req.body), include: withColumns,
  });
  ctx.events.push({ name: "board:updated", boardId: id });
  return { board };
});

export const deleteBoard = workspaceAction(async (ctx) => {
  const { id } = await loadBoard(ctx);
  requireRole(ctx.role, "OWNER", "ADMIN");
  await ctx.tx.board.delete({ where: { id } });
  return { message: "Board deleted" };
});

export const addColumn = workspaceAction(async (ctx) => {
  const { id: boardId, columns } = await loadBoard(ctx);
  const { name } = named.parse(ctx.req.body);
  const column = await ctx.tx.boardColumn.create({
    data: { boardId, name, position: columns.length },
  });
  ctx.events.push({ name: "board:updated", boardId });
  return { column };
}, 201);

export const renameColumn = workspaceAction(async (ctx) => {
  const { id: boardId } = await loadBoard(ctx);
  const id = z.uuid().parse(ctx.req.params.columnId);
  const column = await ctx.tx.boardColumn.update({
    where: { id, boardId }, data: named.parse(ctx.req.body),
  });
  ctx.events.push({ name: "board:updated", boardId });
  return { column };
});

// Move current positions above the target range to avoid unique-key collisions
// during swaps. Both writes are inside the workspace transaction.
async function setPositions(tx: Prisma.TransactionClient, boardId: string, ids: string[]) {
  await tx.boardColumn.updateMany({
    where: { boardId }, data: { position: { increment: ids.length + 1 } },
  });
  const values = ids.map((id, position) => Prisma.sql`(${id}::text, ${position}::integer)`);
  await tx.$executeRaw`
    UPDATE "BoardColumn" AS c SET position = ordering.pos
    FROM (VALUES ${Prisma.join(values)}) AS ordering(id, pos)
    WHERE c."boardId" = ${boardId} AND c.id = ordering.id
  `;
  return tx.boardColumn.findMany({ where: { boardId }, orderBy: { position: "asc" } });
}

export const reorderColumns = workspaceAction(async (ctx) => {
  const { id, columns } = await loadBoard(ctx);
  const { columnIds } = order.parse(ctx.req.body);
  const requested = new Set(columnIds);
  if (columnIds.length !== columns.length || columns.some(c => !requested.has(c.id))) {
    throw new ApiError(400, "Include every column on this board exactly once");
  }
  ctx.events.push({ name: "board:updated", boardId: id });
  return { columns: await setPositions(ctx.tx, id, columnIds) };
});

export const deleteColumn = workspaceAction(async (ctx) => {
  const { id: boardId, columns } = await loadBoard(ctx);
  const id = z.uuid().parse(ctx.req.params.columnId);
  const remaining = columns.filter(c => c.id !== id);
  if (remaining.length === columns.length) throw new ApiError(404, "Column not found");
  if (!remaining.length) throw new ApiError(409, "Keep at least one column on the board");
  if (await ctx.tx.task.findFirst({ where: { columnId: id }, select: { id: true } })) {
    throw new ApiError(409, "Move or delete all tasks before removing this column");
  }
  await ctx.tx.boardColumn.delete({ where: { id, boardId } });
  ctx.events.push({ name: "board:updated", boardId });
  return { columns: await setPositions(ctx.tx, boardId, remaining.map(c => c.id)) };
});



