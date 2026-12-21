import { z } from "zod";
import { getVisibleProject } from "./projectAccess";
import { Context, requireRole } from "./workspaceAccess";

export async function taskBoard(ctx: Context) {
  const project = await getVisibleProject(ctx);
  const id = z.uuid().parse(ctx.req.params.boardId);
  return ctx.tx.board.findFirstOrThrow({
    where: { id, projectId: project.id },
    select: { id: true, projectId: true },
  });
}

export async function loadTask(ctx: Context) {
  const board = await taskBoard(ctx);
  const id = z.uuid().parse(ctx.req.params.taskId);
  const task = await ctx.tx.task.findFirstOrThrow({
    where: { id, column: { boardId: board.id } },
    omit: { assigneeProjectId: true },
  });
  return { board, task };
}

export function requireTaskManager(ctx: Context) {
  requireRole(ctx.role, "OWNER", "ADMIN", "PROJECT_MANAGER");
}
