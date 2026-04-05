import { Request, Response, NextFunction } from "express";
import { appointmentService } from "../services/appointmentService.js";
import { sendSuccess } from "../utils/helpers.js";

export const appointmentController = {
  async getAll(req: Request, res: Response, next: NextFunction) {
    try {
      const user = (req as any).user;

      // If user is a PATIENT, only return their appointments
      if (user.role === "PATIENT") {
        console.log("📅 Fetching appointments for patient user:", user.userId);
        const result = await appointmentService.getForPatientUser(
          user.userId,
          req.query,
        );
        sendSuccess(res, result);
        return;
      }

      // Staff can see all appointments
      const result = await appointmentService.getAll(req.query);
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const appointment = await appointmentService.getById(req.params.id);
      sendSuccess(res, appointment);
    } catch (error) {
      next(error);
    }
  },

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const appointment = await appointmentService.create(req.body);
      sendSuccess(res, appointment, "Appointment created successfully", 201);
    } catch (error) {
      next(error);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const appointment = await appointmentService.update(
        req.params.id,
        req.body,
      );
      sendSuccess(res, appointment, "Appointment updated successfully");
    } catch (error) {
      next(error);
    }
  },

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await appointmentService.delete(req.params.id);
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async getUpcoming(req: Request, res: Response, next: NextFunction) {
    try {
      const user = (req as any).user;
      const days = parseInt(req.query.days as string) || 7;

      // If user is a PATIENT, filter to only their appointments
      if (user.role === "PATIENT") {
        try {
          const patientData = await appointmentService.getForPatientUser(
            user.userId,
            { limit: 100 },
          );
          const patientAppointmentIds = new Set(
            patientData.appointments.map((a: any) => a.id),
          );

          let appointments = await appointmentService.getUpcoming(days);
          appointments = appointments.filter((a: any) =>
            patientAppointmentIds.has(a.id),
          );

          sendSuccess(res, appointments);
          return;
        } catch (error) {
          // If patient not linked, return empty array
          console.log("Patient not linked, returning empty appointments");
          sendSuccess(res, []);
          return;
        }
      }

      const appointments = await appointmentService.getUpcoming(days);
      sendSuccess(res, appointments);
    } catch (error) {
      next(error);
    }
  },

  async getToday(req: Request, res: Response, next: NextFunction) {
    try {
      const user = (req as any).user;

      // If user is a PATIENT, filter to only their appointments
      if (user.role === "PATIENT") {
        try {
          const patientData = await appointmentService.getForPatientUser(
            user.userId,
            { limit: 100 },
          );
          const patientAppointmentIds = new Set(
            patientData.appointments.map((a: any) => a.id),
          );

          let appointments = await appointmentService.getToday();
          appointments = appointments.filter((a: any) =>
            patientAppointmentIds.has(a.id),
          );

          sendSuccess(res, appointments);
          return;
        } catch (error) {
          // If patient not linked, return empty array
          console.log("Patient not linked, returning empty appointments");
          sendSuccess(res, []);
          return;
        }
      }

      const appointments = await appointmentService.getToday();
      sendSuccess(res, appointments);
    } catch (error) {
      next(error);
    }
  },

  async getNeedingReminder(req: Request, res: Response, next: NextFunction) {
    try {
      const appointments = await appointmentService.getNeedingReminder();
      sendSuccess(res, appointments);
    } catch (error) {
      next(error);
    }
  },

  async getStats(req: Request, res: Response, next: NextFunction) {
    try {
      const stats = await appointmentService.getStats();
      sendSuccess(res, stats);
    } catch (error) {
      next(error);
    }
  },

  // Endpoint for patients to get their own appointments
  async getMyAppointments(req: Request, res: Response, next: NextFunction) {
    try {
      const user = (req as any).user;
      const result = await appointmentService.getForPatientUser(
        user.userId,
        req.query,
      );
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },
};
