// src/controllers/syncController.ts

import { Response, NextFunction } from "express";
import { syncService } from "../services/syncService.js";
import { AuthRequest } from "../types/index.js";
import { sendSuccess } from "../utils/helpers.js";

export const syncController = {
  async getChanges(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { since } = req.query;
      const userId = req.user?.userId;

      if (!userId) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized",
        });
      }

      const changes = await syncService.getChanges(since as string);
      sendSuccess(res, changes);
    } catch (error) {
      next(error);
    }
  },

  async pushChanges(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.userId;

      if (!userId) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized",
        });
      }

      const result = await syncService.pushChanges(req.body);
      sendSuccess(res, result, "Changes pushed successfully");
    } catch (error) {
      next(error);
    }
  },

  async performSync(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { lastSyncedAt, changes } = req.body;
      const userId = req.user?.userId;

      if (!userId) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized",
        });
      }

      const result = await syncService.performSync({
        userId,
        lastSyncedAt,
        changes,
      });

      sendSuccess(res, result, "Sync completed successfully");
    } catch (error) {
      next(error);
    }
  },
};
