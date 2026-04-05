// src/services/syncService.ts

import { prisma } from "../config/database.js";
import { AppError } from "../utils/helpers.js";

export const syncService = {
  async getChanges(since?: string) {
    const sinceDate = since ? new Date(since) : new Date(0);

    // Get all changes since the given timestamp
    const [patients, appointments, reminders, viralLoads] = await Promise.all([
      prisma.patient.findMany({
        where: {
          updatedAt: { gte: sinceDate },
        },
        include: {
          createdBy: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
        },
      }),
      prisma.appointment.findMany({
        where: {
          updatedAt: { gte: sinceDate },
        },
        include: {
          patient: {
            select: {
              id: true,
              fullName: true,
              uniqueCode: true,
            },
          },
        },
      }),
      prisma.reminder.findMany({
        where: {
          createdAt: { gte: sinceDate },
        },
        include: {
          patient: {
            select: {
              id: true,
              fullName: true,
            },
          },
        },
      }),
      prisma.viralLoad.findMany({
        where: {
          createdAt: { gte: sinceDate },
        },
        include: {
          patient: {
            select: {
              id: true,
              fullName: true,
            },
          },
        },
      }),
    ]);

    // Format changes
    const changes = [
      ...patients.map((p) => ({
        table: "patients" as const,
        operation: "UPDATE" as const,
        data: {
          ...p,
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
        },
        timestamp: p.updatedAt.toISOString(),
      })),
      ...appointments.map((a) => ({
        table: "appointments" as const,
        operation: "UPDATE" as const,
        data: {
          ...a,
          createdAt: a.createdAt.toISOString(),
          updatedAt: a.updatedAt.toISOString(),
        },
        timestamp: a.updatedAt.toISOString(),
      })),
      ...reminders.map((r) => ({
        table: "reminders" as const,
        operation: "UPDATE" as const,
        data: {
          ...r,
          createdAt: r.createdAt.toISOString(),
        },
        timestamp: r.createdAt.toISOString(),
      })),
      ...viralLoads.map((v) => ({
        table: "viral_loads" as const,
        operation: "UPDATE" as const,
        data: {
          ...v,
          createdAt: v.createdAt.toISOString(),
        },
        timestamp: v.createdAt.toISOString(),
      })),
    ];

    // Sort by timestamp
    changes.sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    return { changes, timestamp: new Date().toISOString() };
  },

  async pushChanges(changeData: {
    table: string;
    operation: "CREATE" | "UPDATE" | "DELETE";
    recordId?: string;
    data: any;
  }) {
    const { table, operation, recordId, data } = changeData;

    // Validate input
    if (!table || !operation || !data) {
      throw new AppError("Missing required fields", 400);
    }

    // Remove timestamps from data (let Prisma handle them)
    const { createdAt, updatedAt, ...cleanData } = data;

    try {
      switch (table) {
        case "patients":
          return await this.syncPatient(operation, recordId, cleanData);

        case "appointments":
          return await this.syncAppointment(operation, recordId, cleanData);

        case "reminders":
          return await this.syncReminder(operation, recordId, cleanData);

        case "viral_loads":
          return await this.syncViralLoad(operation, recordId, cleanData);

        default:
          throw new AppError("Invalid table name", 400);
      }
    } catch (error: any) {
      // Handle unique constraint violations
      if (error.code === "P2002") {
        throw new AppError("Record already exists", 409);
      }

      // Handle foreign key violations
      if (error.code === "P2003") {
        throw new AppError("Related record not found", 404);
      }

      throw error;
    }
  },

  async syncPatient(
    operation: "CREATE" | "UPDATE" | "DELETE",
    recordId: string | undefined,
    data: any,
  ) {
    if (operation === "CREATE") {
      return await prisma.patient.create({ data });
    } else if (operation === "UPDATE" && recordId) {
      return await prisma.patient.update({
        where: { id: recordId },
        data,
      });
    } else if (operation === "DELETE" && recordId) {
      return await prisma.patient.delete({
        where: { id: recordId },
      });
    }
    throw new AppError("Invalid operation or missing recordId", 400);
  },

  async syncAppointment(
    operation: "CREATE" | "UPDATE" | "DELETE",
    recordId: string | undefined,
    data: any,
  ) {
    if (operation === "CREATE") {
      return await prisma.appointment.create({ data });
    } else if (operation === "UPDATE" && recordId) {
      return await prisma.appointment.update({
        where: { id: recordId },
        data,
      });
    } else if (operation === "DELETE" && recordId) {
      return await prisma.appointment.delete({
        where: { id: recordId },
      });
    }
    throw new AppError("Invalid operation or missing recordId", 400);
  },

  async syncReminder(
    operation: "CREATE" | "UPDATE" | "DELETE",
    recordId: string | undefined,
    data: any,
  ) {
    if (operation === "CREATE") {
      return await prisma.reminder.create({ data });
    } else if (operation === "UPDATE" && recordId) {
      return await prisma.reminder.update({
        where: { id: recordId },
        data,
      });
    } else if (operation === "DELETE" && recordId) {
      return await prisma.reminder.delete({
        where: { id: recordId },
      });
    }
    throw new AppError("Invalid operation or missing recordId", 400);
  },

  async syncViralLoad(
    operation: "CREATE" | "UPDATE" | "DELETE",
    recordId: string | undefined,
    data: any,
  ) {
    if (operation === "CREATE") {
      return await prisma.viralLoad.create({ data });
    } else if (operation === "UPDATE" && recordId) {
      return await prisma.viralLoad.update({
        where: { id: recordId },
        data,
      });
    } else if (operation === "DELETE" && recordId) {
      return await prisma.viralLoad.delete({
        where: { id: recordId },
      });
    }
    throw new AppError("Invalid operation or missing recordId", 400);
  },

  async performSync(params: {
    userId: string;
    lastSyncedAt?: string;
    changes?: any[];
  }) {
    const { lastSyncedAt, changes } = params;

    // Push local changes to server
    const pushResults = [];
    if (changes && changes.length > 0) {
      for (const change of changes) {
        try {
          const result = await this.pushChanges(change);
          pushResults.push({ success: true, change, result });
        } catch (error: any) {
          pushResults.push({ success: false, change, error: error.message });
        }
      }
    }

    // Pull server changes
    const serverChanges = await this.getChanges(lastSyncedAt);

    return {
      pushed: pushResults,
      pulled: serverChanges,
      syncedAt: new Date().toISOString(),
    };
  },
};
