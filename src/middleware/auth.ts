import { Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { prisma } from "../config/database.js";
import { AuthRequest, JwtPayload } from "../types/index.js";
import { sendError } from "../utils/helpers.js";
import { Role } from "@prisma/client";

export async function authenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith("Bearer ")) {
      sendError(res, "No token provided", 401);
      return;
    }

    const token = authHeader.split(" ")[1];

    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;

    // Verify user still exists and is active
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, email: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      sendError(res, "User not found or inactive", 401);
      return;
    }

    req.user = {
      userId: user.id,
      email: user.email,
      role: user.role,
    };

    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      sendError(res, "Token expired", 401);
      return;
    }
    if (error instanceof jwt.JsonWebTokenError) {
      sendError(res, "Invalid token", 401);
      return;
    }
    sendError(res, "Authentication failed", 401);
  }
}

// Role-based authorization
export function authorize(...allowedRoles: Role[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      sendError(res, "Not authenticated", 401);
      return;
    }

    if (!allowedRoles.includes(req.user.role as Role)) {
      sendError(res, "Access denied. Insufficient permissions.", 403);
      return;
    }

    next();
  };
}

// Check if user can access patient data
export function authorizePatientAccess() {
  return async (
    req: AuthRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    if (!req.user) {
      sendError(res, "Not authenticated", 401);
      return;
    }

    // Admins and staff can access all patients
    if (["ADMIN", "CLINICIAN", "DATA_CLERK"].includes(req.user.role)) {
      next();
      return;
    }

    // Patients can only access their own data
    if (req.user.role === "PATIENT") {
      const patientId = req.params.id || req.params.patientId;

      // Find patient linked to this user
      const patient = await prisma.patient.findFirst({
        where: {
          // Assuming patient is linked via user's artNumber
          uniqueCode: req.user.email, // You may need to adjust this based on your linking strategy
        },
      });

      if (!patient || patient.id !== patientId) {
        sendError(res, "Access denied", 403);
        return;
      }
    }

    next();
  };
}
