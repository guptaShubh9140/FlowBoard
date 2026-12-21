
import { Request, Response, NextFunction } from "express";
import { verifyAccessToken } from "../utils/jwt";

export interface AuthenticatedRequest extends Request {
  userId?: string;
}

export function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    // Read the Authorization header
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        message: "Access token is required",
      });
    }

    // Extract the token
    const token = authHeader.split(" ")[1];

    if (!token) {
      return res.status(401).json({
        message: "Access token is required",
      });
    }

    // Verify the token
    const decoded = verifyAccessToken(token);

    // Ensure the payload contains a valid userId
    if (
      typeof decoded !== "object" ||
      decoded === null ||
      !("userId" in decoded) ||
typeof (decoded as { userId: unknown }).userId !== "string"    ) {
      return res.status(401).json({
        message: "Invalid access token payload",
      });
    }

    // Attach the authenticated user's ID to the request
req.userId = (decoded as { userId: string }).userId;
    // Continue to the next middleware or controller
    next();
  } catch {
    return res.status(401).json({
      message: "Invalid or expired access token",
    });
  }
}
