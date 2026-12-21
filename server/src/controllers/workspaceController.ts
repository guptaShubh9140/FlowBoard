import { clearAssignments } from "../services/taskActivity";
import { z } from "zod";
import { ApiError, Context, requireRole, workspaceAction } from "../middleware/workspaceAccess";
import { details, addMember, changeRole, changes, memberSelect, userIdBody } from "../validators/workspace";
import { Response } from "express";
import { prisma } from "../config/database";
import { AuthenticatedRequest } from "../middleware/authMiddleware";
import { WorkspaceRole } from "../generated/prisma/client";

export async function createWorkspace(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const userId = req.userId;
    const input = details.safeParse(req.body);

    // Ensure the request is authenticated.
    if (!userId) {
      return res.status(401).json({
        message: "Authentication required",
      });
    }

    if (!input.success) return res.status(400).json({ message: input.error.issues[0].message });
    const { name, description } = input.data;

    // Create the workspace and assign its creator as OWNER.
    const workspace = await prisma.$transaction(async (tx) => {
      return tx.workspace.create({
        data: {
          name: name.trim(),
          description: description?.trim() || null,
          members: {
            create: {
              userId,
              role: WorkspaceRole.OWNER,
            },
          },
        },
        include: {
          members: {
            select: {
              userId: true,
              role: true,
              createdAt: true,
            },
          },
        },
      });
    });

    return res.status(201).json({
      message: "Workspace created successfully",
      workspace,
    });
  } catch (error) {
    console.error("Workspace creation error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function getMyWorkspaces(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        message: "Authentication required",
      });
    }

    const workspaces = await prisma.workspace.findMany({
      where: {
        members: {
          some: {
            userId,
          },
        },
      },
      include: {
        members: {
          where: {
            userId,
          },
          select: {
            role: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return res.status(200).json({
      message: "Workspaces retrieved successfully",
      workspaces,
    });
  } catch (error) {
    console.error("Get workspaces error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export const getWorkspaceById = workspaceAction(async ({ tx, workspaceId }) => {
  const workspace = await tx.workspace.findUniqueOrThrow({
    where: { id: workspaceId },
    include: { members: { select: { userId: true, role: true, createdAt: true } } },
  });
  return { message: "Workspace retrieved successfully", workspace };
});

export const updateWorkspace = workspaceAction(async ({ tx, workspaceId, role, req }) => {
  requireRole(role, "OWNER");
  const data = changes.parse(req.body);
  const workspace = await tx.workspace.update({
    where: { id: workspaceId },
    data: { ...data, description: data.description === "" ? null : data.description },
  });
  return { message: "Workspace updated successfully", workspace };
});

export const deleteWorkspace = workspaceAction(async ({ tx, workspaceId, role }) => {
  requireRole(role, "OWNER");
  await tx.workspace.delete({ where: { id: workspaceId } });
  return { message: "Workspace deleted successfully" };
});

export const addWorkspaceMember = workspaceAction(async ({ tx, workspaceId, role, req }) => {
  requireRole(role, "OWNER", "ADMIN");
  const input = addMember.parse(req.body);
  if (input.role === "ADMIN") requireRole(role, "OWNER");
  const user = await tx.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (!user) throw new ApiError(404, "User not found. They must register first.");
  const membership = await tx.workspaceMember.create({
    data: { userId: user.id, workspaceId, role: input.role },
    select: { ...memberSelect, id: true, workspaceId: true, updatedAt: true },
  });
  return { message: "Workspace member added successfully", membership };
}, 201);

export const getWorkspaceMembers = workspaceAction(async ({ tx, workspaceId }) => {
  const rows = await tx.workspaceMember.findMany({
    where: { workspaceId }, select: memberSelect, orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
  });
  const members = rows.map(({ user, ...row }) => ({ ...row, name: user.name, email: user.email }));
  return { message: "Workspace members retrieved successfully", members };
});

async function editableMember({ tx, workspaceId, role, req, userId }: Context) {
  requireRole(role, "OWNER", "ADMIN");
  const target = z.uuid().parse(req.params.userId);
  if (target === userId) throw new ApiError(403, "Use leave or transfer ownership instead");
  const where = { userId_workspaceId: { userId: target, workspaceId } };
  const member = await tx.workspaceMember.findUniqueOrThrow({ where });
  if (member.role === "OWNER") throw new ApiError(403, "Cannot modify the owner");
  if (member.role === "ADMIN") requireRole(role, "OWNER");
  return where;
}

export const updateMemberRole = workspaceAction(async (ctx) => {
  const where = await editableMember(ctx);
  const data = changeRole.parse(ctx.req.body);
  if (data.role === "ADMIN") requireRole(ctx.role, "OWNER");
  const membership = await ctx.tx.workspaceMember.update({ where, data, select: memberSelect });
  return { membership };
});

export const removeWorkspaceMember = workspaceAction(async (ctx) => {
  const where = await editableMember(ctx);
  await clearAssignments(ctx, where.userId_workspaceId.userId);
  await ctx.tx.workspaceMember.delete({ where });
  return { message: "Member removed" };
});

export const leaveWorkspace = workspaceAction(async (ctx) => {
  const { tx, workspaceId, userId, role } = ctx;
  if (role === "OWNER") throw new ApiError(403, "Transfer ownership before leaving");
  await clearAssignments(ctx, userId);
  await tx.workspaceMember.delete({ where: { userId_workspaceId: { userId, workspaceId } } });
  return { message: "Left workspace" };
});

export const transferOwnership = workspaceAction(async ({ tx, workspaceId, userId, role, req }) => {
  requireRole(role, "OWNER");
  const { userId: target } = userIdBody.parse(req.body);
  if (target === userId) throw new ApiError(400, "Choose another member");
  await tx.workspaceMember.update({
    where: { userId_workspaceId: { userId, workspaceId } }, data: { role: "ADMIN" },
  });
  await tx.workspaceMember.update({
    where: { userId_workspaceId: { userId: target, workspaceId } }, data: { role: "OWNER" },
  });
  return { message: "Ownership transferred" };
});


