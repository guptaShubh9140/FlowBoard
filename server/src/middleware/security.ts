import { createHash } from "node:crypto";
import type { RequestHandler, ErrorRequestHandler } from "express";
import Redis from "ioredis";
import ipaddr from "ipaddr.js";
import { RateLimiterMemory, RateLimiterRedis, RateLimiterRes } from "rate-limiter-flexible";
import { jobNamespace } from "../jobs/config";

export function networkKey(ip: string) {
  const address = ipaddr.process(ip);
  return address.kind() === "ipv6"
    ? address.toByteArray().slice(0, 8).join(".") + "/64"
    : address.toString();
}

export function createLimits() {
  const redis = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL, {
    maxRetriesPerRequest: 1, commandTimeout: 300, connectTimeout: 1000,
  }) : undefined;
  redis?.on("error", () => {});
  function bucket(name: string, points: number, duration: number) {
    const settings = { points, duration, keyPrefix: "flowboard:limit:" + jobNamespace() + ":" + name };
    const memory = new RateLimiterMemory(settings);
    return redis ? new RateLimiterRedis({
      ...settings, storeClient: redis, insuranceLimiter: memory, rejectIfRedisNotReady: true,
    }) : memory;
  }
  function limit(name: string, points: number, duration: number, byEmail = false): RequestHandler {
    const counter = bucket(name, points, duration);
    return async (req, res, next) => {
      const ip = networkKey(req.ip || req.socket.remoteAddress || "0.0.0.0");
      const key = byEmail ? createHash("sha256").update(ip + "|" + req.body.email).digest("hex") : ip;
      try {
        const result = await counter.consume(key);
        res.set("RateLimit-Limit", String(points));
        res.set("RateLimit-Remaining", String(result.remainingPoints));
        next();
      } catch (err) {
        if (!(err instanceof RateLimiterRes)) return next(err);
        res.set("RateLimit-Limit", String(points));
        res.set("RateLimit-Remaining", "0");
        res.set("Retry-After", String(Math.max(1, Math.ceil(err.msBeforeNext / 1000))));
        res.status(429).json({ message: "Too many requests. Please try again later." });
      }
    };
  }
  return {
    api: limit("api", 600, 60),
    register: limit("register", 10, 900),
    login: limit("login", 30, 900),
    account: limit("account", 10, 900, true),
    refresh: limit("refresh", 30, 60),
    joins: bucket("joins", 60, 60),
    close: () => redis?.disconnect(),
  };
}

export const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.status === 413) return res.status(413).json({ message: "Request body too large" });
  if (error.status === 415) return res.status(415).json({ message: "Unsupported encoding" });
  if (error.status === 400) return res.status(400).json({ message: "Invalid request body" });
  console.error("Unhandled API error", error.name);
  res.status(500).json({ message: "Internal server error" });
};
