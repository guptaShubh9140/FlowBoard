import { z } from "zod";
import { TaskPriority } from "../generated/prisma/client";

const fields = z.strictObject({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(10000).nullable().optional(),
  priority: z.enum(TaskPriority).optional(),
  dueDate: z.union([z.iso.date(), z.iso.datetime({ offset: true })])
    .transform(value => new Date(value)).pipe(z.date()).nullable().optional(),
  assigneeId: z.uuid().nullable().optional(),
});

export const createInput = fields.extend({ columnId: z.uuid() });
export const editInput = fields.partial().refine(
  input => Object.keys(input).length > 0, "Provide at least one task field",
);
export const moveInput = z.strictObject({
  columnId: z.uuid(),
  position: z.int().nonnegative(),
});
export const filters = z.strictObject({
  columnId: z.uuid().optional(),
  assigneeId: z.uuid().optional(),
  priority: z.enum(TaskPriority).optional(),
});
export const commentInput = z.strictObject({ content: z.string().trim().min(1).max(5000) });
