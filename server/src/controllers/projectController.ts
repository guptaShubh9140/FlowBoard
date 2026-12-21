import { clearAssignments } from "../services/taskActivity";
import { z } from "zod";
import { ApiError, Context, requireRole, workspaceAction } from "../middleware/workspaceAccess";
import { changes, details, memberSelect, userIdBody } from "../validators/workspace";

import { visibleProjects, getVisibleProject } from "../middleware/projectAccess";

export const listProjects = workspaceAction(async (ctx) => ({
  projects: await ctx.tx.project.findMany({
    where: visibleProjects(ctx), orderBy: { createdAt: "desc" },
  }),
}));

export const createProject = workspaceAction(async ({ tx, workspaceId, userId, role, req }) => {
  requireRole(role, "OWNER", "ADMIN", "PROJECT_MANAGER");
  const project = await tx.project.create({
    data: { workspaceId, ...details.parse(req.body) },
  });
  await tx.projectMember.create({ data: { workspaceId, userId, projectId: project.id } });
  return { project };
}, 201);

export const getProject = workspaceAction(async (ctx) => ({
  project: await getVisibleProject(ctx),
}));

export const updateProject = workspaceAction(async (ctx) => {
  const { id } = await getVisibleProject(ctx);
  requireRole(ctx.role, "OWNER", "ADMIN", "PROJECT_MANAGER");
  const project = await ctx.tx.project.update({ where: { id }, data: changes.parse(ctx.req.body) });
  return { project };
});

export const deleteProject = workspaceAction(async (ctx) => {
  const { id } = await getVisibleProject(ctx);
  requireRole(ctx.role, "OWNER", "ADMIN");
  await ctx.tx.project.delete({ where: { id } });
  return { message: "Project deleted" };
});

export const listProjectMembers = workspaceAction(async (ctx) => {
  const { id } = await getVisibleProject(ctx);
  const rows = await ctx.tx.projectMember.findMany({
    where: { projectId: id },
    select: { createdAt: true, member: { select: memberSelect } },
    orderBy: { createdAt: "asc" },
  });
  return { members: rows.map(({ createdAt, member: { userId, role, user } }) =>
    ({ userId, role, name: user.name, email: user.email, createdAt })) };
});

export const addProjectMember = workspaceAction(async (ctx) => {
  const { id: projectId } = await getVisibleProject(ctx);
  requireRole(ctx.role, "OWNER", "ADMIN", "PROJECT_MANAGER");
  const { userId } = userIdBody.parse(ctx.req.body);
  const { workspaceId, tx } = ctx;
  await tx.workspaceMember.findUniqueOrThrow({
    where: { userId_workspaceId: { userId, workspaceId } },
  });
  const membership = await tx.projectMember.create({ data: { projectId, workspaceId, userId } });
  return { membership };
}, 201);

export const removeProjectMember = workspaceAction(async (ctx) => {
  const { id: projectId } = await getVisibleProject(ctx);
  requireRole(ctx.role, "OWNER", "ADMIN", "PROJECT_MANAGER");
  const userId = z.uuid().parse(ctx.req.params.userId);
  const where = { projectId_userId: { projectId, userId } };
  const target = await ctx.tx.projectMember.findUniqueOrThrow({
    where, select: { member: { select: { role: true } } },
  });
  if (ctx.role === "PROJECT_MANAGER" && target.member.role !== "DEVELOPER") {
    throw new ApiError(403, "Project managers can only remove developers");
  }
  await clearAssignments(ctx, userId, projectId);
  await ctx.tx.projectMember.delete({ where });
  return { message: "Project member removed" };
});


