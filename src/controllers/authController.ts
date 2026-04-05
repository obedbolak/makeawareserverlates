import { Request, Response, NextFunction } from "express";
import { authService } from "../services/authService.js";
import { sendSuccess, sendError } from "../utils/helpers.js";
import { loginSchema, registerSchema } from "../utils/validators.js";

export const authController = {
  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const data = registerSchema.parse(req.body);
      const user = await authService.register(data);
      sendSuccess(res, user, "Registration successful", 201);
    } catch (error) {
      next(error);
    }
  },

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      // ✅ Changed: Use 'identifier' instead of 'email'
      const { identifier, password } = loginSchema.parse(req.body);
      const result = await authService.login(identifier, password);
      sendSuccess(res, result, "Login successful");
    } catch (error) {
      next(error);
    }
  },

  async refresh(req: Request, res: Response, next: NextFunction) {
    try {
      const { refreshToken } = req.body;
      if (!refreshToken) {
        sendError(res, "Refresh token required", 400);
        return;
      }
      const tokens = await authService.refreshToken(refreshToken);
      sendSuccess(res, tokens, "Token refreshed");
    } catch (error) {
      next(error);
    }
  },

  async logout(req: Request, res: Response, next: NextFunction) {
    try {
      const { refreshToken } = req.body;
      await authService.logout((req as any).user.userId, refreshToken);
      sendSuccess(res, null, "Logged out successfully");
    } catch (error) {
      next(error);
    }
  },

  async getProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await authService.getProfile((req as any).user.userId);
      sendSuccess(res, user);
    } catch (error) {
      next(error);
    }
  },

  async updateProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await authService.updateProfile(
        (req as any).user.userId,
        req.body,
      );
      sendSuccess(res, user, "Profile updated");
    } catch (error) {
      next(error);
    }
  },

  async changePassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { currentPassword, newPassword } = req.body;
      const result = await authService.changePassword(
        (req as any).user.userId,
        currentPassword,
        newPassword,
      );
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async forgotPassword(req: Request, res: Response, next: NextFunction) {
    try {
      // ✅ Changed: Use 'identifier' instead of 'email'
      const { identifier } = req.body;
      const result = await authService.forgotPassword(identifier);
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },
};
