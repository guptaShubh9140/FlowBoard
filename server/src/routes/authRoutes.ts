import { Router, RequestHandler } from "express";
import { z } from "zod";
import { register, login, refresh, logout } from "../controllers/authController";
import type { createLimits } from "../middleware/security";

const credentials = z.strictObject({
  email: z.string().trim().max(254).toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(1024),
});
const signup = credentials.extend({
  name: z.string().trim().min(1).max(100),
  password: z.string().min(8).refine(value => Buffer.byteLength(value) <= 72,
    "Password must be at most 72 bytes"),
});

function validate(schema: z.ZodType): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
    req.body = parsed.data;
    next();
  };
}

export default function authRoutes(limits: ReturnType<typeof createLimits>) {
  const router = Router();
  router.post("/register", limits.register, validate(signup), register);
  router.post("/login", limits.login, validate(credentials), limits.account, login);
  router.post("/refresh", limits.refresh, refresh);
  router.post("/logout", logout);
  return router;
}
