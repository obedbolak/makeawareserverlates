import { Request, Response, NextFunction } from "express";
import { reminderService } from "../services/reminderService.js";
import { AuthRequest } from "../types/index.js";
import { sendSuccess } from "../utils/helpers.js";

export const reminderController = {
  async getAll(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await reminderService.getAll(req.query);
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async send(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const reminder = await reminderService.send(req.body, req.user?.userId);
      sendSuccess(res, reminder, "Reminder sent", 201);
    } catch (error) {
      next(error);
    }
  },

  async sendBulk(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { reminders } = req.body;
      const result = await reminderService.sendBulk(
        reminders,
        req.user?.userId,
      );
      sendSuccess(res, result, `Sent ${result.sent}, Failed ${result.failed}`);
    } catch (error) {
      next(error);
    }
  },

  async getHistory(req: Request, res: Response, next: NextFunction) {
    try {
      const history = await reminderService.getHistory(req.query);
      sendSuccess(res, history);
    } catch (error) {
      next(error);
    }
  },

  async retry(req: Request, res: Response, next: NextFunction) {
    try {
      const reminder = await reminderService.retry(req.params.id);
      sendSuccess(res, reminder, "Reminder retried");
    } catch (error) {
      next(error);
    }
  },

  async getStats(req: Request, res: Response, next: NextFunction) {
    try {
      const stats = await reminderService.getStats();
      sendSuccess(res, stats);
    } catch (error) {
      next(error);
    }
  },
};
