import { z } from "zod";

export const details = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(5000).nullable().optional(),
}).strict();

export const changes = details.partial().refine(
  (data) => data.name !== undefined || data.description !== undefined,
  "Provide a name or description to update",
);

const role = z.enum(["ADMIN", "PROJECT_MANAGER", "DEVELOPER"]);
export const addMember = z.object({
  email: z.string().trim().max(254).toLowerCase().pipe(z.email()),
  role: role.default("DEVELOPER"),
}).strict();
export const changeRole = z.object({ role }).strict();
export const userIdBody = z.object({ userId: z.uuid() }).strict();
export const memberSelect = {
  userId: true, role: true, createdAt: true,
  user: { select: { id: true, name: true, email: true } },
} as const;

