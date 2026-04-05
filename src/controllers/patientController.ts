// src/controllers/patientController.ts

import { Request, Response, NextFunction } from "express";
import { patientService } from "../services/patientService.js";
import { AuthRequest } from "../types/index.js";
import { sendSuccess } from "../utils/helpers.js";

export const patientController = {
  async getAll(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await patientService.getAll(req.query);
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const patient = await patientService.getById(req.params.id);
      sendSuccess(res, patient);
    } catch (error) {
      next(error);
    }
  },

  async create(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const patient = await patientService.create(req.body, req.user?.userId);
      sendSuccess(res, patient, "Patient created successfully", 201);
    } catch (error) {
      next(error);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const patient = await patientService.update(req.params.id, req.body);
      sendSuccess(res, patient, "Patient updated successfully");
    } catch (error) {
      next(error);
    }
  },

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await patientService.delete(req.params.id);
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async getStats(req: Request, res: Response, next: NextFunction) {
    try {
      const stats = await patientService.getStats();
      sendSuccess(res, stats);
    } catch (error) {
      next(error);
    }
  },
};
