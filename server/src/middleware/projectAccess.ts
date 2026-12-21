import { z } from "zod";
import { Context } from "./workspaceAccess";

export function visibleProjects({ workspaceId, userId, role }: Context) {
  if (role === "OWNER" || role === "ADMIN") return { workspaceId };
  return { workspaceId, members: { some: { userId } } };
}

export async function getVisibleProject(ctx: Context) {
  const id = z.uuid().parse(ctx.req.params.projectId);
  return ctx.tx.project.findFirstOrThrow({ where: { id, ...visibleProjects(ctx) } });
}

