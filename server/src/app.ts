import express from "express";
import path from "node:path";
import cors from "cors";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { openapi } from "./docs/openapi";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/authRoutes";
import workspaceRoutes from "./routes/workspaceRoutes";
import notificationRoutes from "./routes/notificationRoutes";
import { authenticate, AuthenticatedRequest } from "./middleware/authMiddleware";
import { createLimits, handleError } from "./middleware/security";

export function createApp() {
  const app = express();
  if (process.env.TRUST_PROXY_HOPS === "1") app.set("trust proxy", 1);
  const limits = createLimits();
  app.locals.limits = limits;
  const origin = process.env.CLIENT_ORIGIN || "http://localhost:5173";
  app.use(helmet({ strictTransportSecurity: process.env.NODE_ENV === "production" }));
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    const sameOrigin = req.protocol + "://" + req.get("host");
    if (req.headers.origin && req.headers.origin !== origin && req.headers.origin !== sameOrigin) {
      return res.status(403).json({ message: "Origin not allowed" });
    }
    next();
  });
  app.use(cors({ origin, credentials: true, exposedHeaders: ["Retry-After", "RateLimit-Limit", "RateLimit-Remaining"] }));
  app.get("/api-docs/openapi.json", (_req, res) => res.json(openapi));
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openapi, {
    customSiteTitle: "FlowBoard API",
    swaggerOptions: { persistAuthorization: false, validatorUrl: null },
  }));
  app.get("/api/health", (_req, res) => {
    res.json({ message: "FlowBoard API is running" });
  });
  app.use("/api", limits.api);
  app.use(express.json({ limit: "64kb", inflate: false }));
  app.use(cookieParser());
  app.get("/api/auth/me", authenticate, (req: AuthenticatedRequest, res) => {
    res.json({ message: "Authentication successful", userId: req.userId });
  });
  app.use("/api/auth", authRoutes(limits));
  app.use("/api/notifications", authenticate, notificationRoutes);
  app.use("/api/workspaces", workspaceRoutes);
  const clientDir = process.env.SERVE_CLIENT_DIR;
  if (clientDir) {
    const root = path.resolve(clientDir);
    app.use(express.static(root, { index: "index.html" }));
    app.get(/^(?!\/api(?:\/|$)|\/api-docs(?:\/|$)|\/socket\.io(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(root, "index.html"));
    });
  }
  app.use(handleError);
  return app;
}
