
import { Request, Response } from "express";
import { Prisma } from "../generated/prisma/client";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";

import { prisma } from "../config/database";
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from "../utils/jwt";

const dummyHash = bcrypt.hashSync(crypto.randomUUID(), 12);
const REFRESH_TOKEN_LIFETIME = 7 * 24 * 60 * 60 * 1000;

const refreshCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  maxAge: REFRESH_TOKEN_LIFETIME,
  path: "/api/auth",
};

const clearRefreshCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api/auth",
};

function hashRefreshToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// REGISTER
export async function register(req: Request, res: Response) {
  try {
    const { name, email, password } = req.body ?? {};

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      return res.status(409).json({
        message: "Email is already registered",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
      },
    });

    return res.status(201).json({
      message: "User registered successfully",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ message: "Email is already registered" });
    }
    console.error("Registration error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

// LOGIN
export async function login(req: Request, res: Response) {
  try {
    const { email, password } = req.body ?? {};

    const normalizedEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    // Keep the same bcrypt cost for unknown and registered addresses.
    const passwordMatch = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
    if (!user || !passwordMatch) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const accessToken = generateAccessToken(user.id);
    const refreshToken = generateRefreshToken(user.id);
    const tokenHash = hashRefreshToken(refreshToken);

    await prisma.refreshToken.create({
      data: {
        tokenHash,
        userId: user.id,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_LIFETIME),
      },
    });

    res.cookie("refreshToken", refreshToken, refreshCookieOptions);

    return res.status(200).json({
      message: "Login successful",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      accessToken,
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

// REFRESH ACCESS TOKEN
export async function refresh(req: Request, res: Response) {
  try {
    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) {
      return res.status(401).json({
        message: "Refresh token is required",
      });
    }

    let decoded: unknown;

    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      res.clearCookie("refreshToken", clearRefreshCookieOptions);

      return res.status(401).json({
        message: "Invalid or expired refresh token",
      });
    }

    if (
      typeof decoded !== "object" ||
      decoded === null ||
      !("userId" in decoded) ||
      typeof decoded.userId !== "string"
    ) {
      res.clearCookie("refreshToken", clearRefreshCookieOptions);

      return res.status(401).json({
        message: "Invalid refresh token payload",
      });
    }

    const tokenHash = hashRefreshToken(refreshToken);

    const session = await prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!session || session.userId !== decoded.userId) {
      res.clearCookie("refreshToken", clearRefreshCookieOptions);

      return res.status(401).json({
        message: "Refresh session not found",
      });
    }

    if (session.expiresAt <= new Date()) {
      await prisma.refreshToken.deleteMany({
        where: { tokenHash },
      });

      res.clearCookie("refreshToken", clearRefreshCookieOptions);

      return res.status(401).json({
        message: "Refresh session has expired",
      });
    }

    const accessToken = generateAccessToken(session.userId);

    return res.status(200).json({
      message: "Access token refreshed successfully",
      accessToken,
    });
  } catch (error) {
    console.error("Refresh token error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

// LOGOUT
export async function logout(req: Request, res: Response) {
  try {
    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) {
      res.clearCookie("refreshToken", clearRefreshCookieOptions);

      return res.status(401).json({
        message: "Refresh token cookie is missing",
      });
    }

    const tokenHash = hashRefreshToken(refreshToken);

    const result = await prisma.refreshToken.deleteMany({
      where: { tokenHash },
    });

    res.clearCookie("refreshToken", clearRefreshCookieOptions);

    if (result.count === 0) {
      return res.status(401).json({
        message: "No matching refresh-token session was found",
      });
    }

    return res.status(200).json({
      message: "Logout successful",
      sessionsDeleted: result.count,
    });
  } catch (error) {
    console.error("Logout error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}


