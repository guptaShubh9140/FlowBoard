
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";

function getSecret(name: string): string {
  const secret = process.env[name];

  if (!secret) {
    throw new Error(`${name} is not defined`);
  }

  return secret;
}

const accessSecret = getSecret("JWT_ACCESS_SECRET");
const refreshSecret = getSecret("JWT_REFRESH_SECRET");

if (accessSecret === refreshSecret) throw new Error("JWT secrets must be distinct");

export function generateAccessToken(userId: string) {
  return jwt.sign(
    { userId },
    accessSecret,
    { expiresIn: "15m" },
  );
}

export function generateRefreshToken(userId: string) {
  return jwt.sign(
    { userId },
    refreshSecret,
    { expiresIn: "7d", jwtid: randomUUID() },
  );
}

export function verifyAccessToken(token: string) {
  return jwt.verify(token, accessSecret, { algorithms: ["HS256"] });
}

export function verifyRefreshToken(token: string) {
  return jwt.verify(token, refreshSecret, { algorithms: ["HS256"] });
}

