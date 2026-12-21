import { z } from "zod";
import { loadTask } from "../middleware/taskAccess";
import { ApiError, Context, workspaceAction } from "../middleware/workspaceAccess";
import { recordActivity } from "../services/taskActivity";
import { commentInput } from "../validators/task";

const include = { author: { select: { id: true, name: true } } } as const;

export const listComments = workspaceAction(async (ctx) => {
  const { task } = await loadTask(ctx);
  const comments = await ctx.tx.comment.findMany({
    where: { taskId: task.id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], include,
  });
  return { comments };
});

export const addComment = workspaceAction(async (ctx) => {
  const { board, task } = await loadTask(ctx);
  const { content } = commentInput.parse(ctx.req.body);
  const comment = await ctx.tx.comment.create({
    data: { content, taskId: task.id, authorId: ctx.userId }, include,
  });
  await recordActivity(ctx, board.id, task.id, "COMMENT_ADDED", { commentId: comment.id });
  return { comment };
}, 201);

async function ownComment(ctx: Context) {
  const { board, task } = await loadTask(ctx);
  const id = z.uuid().parse(ctx.req.params.commentId);
  const comment = await ctx.tx.comment.findFirstOrThrow({ where: { id, taskId: task.id } });
  if (comment.authorId !== ctx.userId) throw new ApiError(403, "Only the author can change this comment");
  return { board, task, id };
}

export const editComment = workspaceAction(async (ctx) => {
  const { board, task, id } = await ownComment(ctx);
  const comment = await ctx.tx.comment.update({
    where: { id }, data: commentInput.parse(ctx.req.body), include,
  });
  await recordActivity(ctx, board.id, task.id, "COMMENT_EDITED", { commentId: id });
  return { comment };
});

export const deleteComment = workspaceAction(async (ctx) => {
  const { board, task, id } = await ownComment(ctx);
  await ctx.tx.comment.delete({ where: { id } });
  await recordActivity(ctx, board.id, task.id, "COMMENT_DELETED", { commentId: id });
  return { message: "Comment deleted" };
});
