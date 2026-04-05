// src/services/reminderService.ts
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { CreateReminderInput } from "../utils/validators.js";
import { parsePagination, formatDate } from "../utils/helpers.js";
import { smsService } from "./smsService.js";
import { emitToRole, emitToUser } from "../config/socket.js";
import { Prisma } from "@prisma/client";

export const reminderService = {
  async getAll(query: any) {
    const { page, limit, skip } = parsePagination(query);
    const { status, type, patientId } = query;

    const where: Prisma.ReminderWhereInput = {};

    if (status) {
      where.status = status.toUpperCase();
    }

    if (type) {
      where.type = type.toUpperCase();
    }

    if (patientId) {
      where.patientId = patientId;
    }

    const [reminders, total] = await Promise.all([
      prisma.reminder.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          patient: {
            select: { fullName: true, uniqueCode: true },
          },
        },
      }),
      prisma.reminder.count({ where }),
    ]);

    const formattedReminders = reminders.map((r) => ({
      id: r.id,
      patientId: r.patientId,
      patientName: r.patient.fullName,
      patientCode: r.patient.uniqueCode,
      appointmentId: r.appointmentId,
      phone: r.phone,
      message: r.message,
      type: r.type.toLowerCase(),
      status: r.status.toLowerCase(),
      scheduledAt: r.scheduledAt,
      sentAt: r.sentAt,
      createdAt: r.createdAt.toISOString(),
    }));

    return {
      reminders: formattedReminders,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  },

  async send(data: CreateReminderInput, sentById?: string) {
    // Verify patient exists
    const patient = await prisma.patient.findUnique({
      where: { id: data.patientId },
    });

    if (!patient) {
      throw new AppError("Patient not found", 404);
    }

    // Create reminder record
    const reminder = await prisma.reminder.create({
      data: {
        patientId: data.patientId,
        appointmentId: data.appointmentId,
        phone: data.phone,
        message: data.message,
        type: data.type.toUpperCase() as any,
        scheduledAt: data.scheduledAt,
        sentById,
      },
      include: {
        patient: {
          select: { fullName: true, uniqueCode: true },
        },
      },
    });

    // Send SMS
    const smsResult = await smsService.send({
      to: data.phone,
      message: data.message,
    });

    // Update reminder status based on SMS result
    const updatedReminder = await prisma.reminder.update({
      where: { id: reminder.id },
      data: {
        status: smsResult.success ? "SENT" : "FAILED",
        sentAt: smsResult.success ? new Date().toISOString() : null,
        errorMessage: smsResult.error,
      },
    });

    // If linked to appointment, mark reminder as sent
    if (data.appointmentId && smsResult.success) {
      await prisma.appointment.update({
        where: { id: data.appointmentId },
        data: { reminderSent: true },
      });
    }

    const formattedReminder = {
      id: updatedReminder.id,
      patientId: updatedReminder.patientId,
      patientName: reminder.patient.fullName,
      patientCode: reminder.patient.uniqueCode,
      appointmentId: updatedReminder.appointmentId,
      phone: updatedReminder.phone,
      message: updatedReminder.message,
      type: updatedReminder.type.toLowerCase(),
      status: updatedReminder.status.toLowerCase(),
      scheduledAt: updatedReminder.scheduledAt,
      sentAt: updatedReminder.sentAt,
      createdAt: updatedReminder.createdAt.toISOString(),
    };

    // Emit real-time event
    emitToRole("DATA_CLERK", "reminder:sent", formattedReminder);
    emitToRole("ADMIN", "reminder:sent", formattedReminder);

    return formattedReminder;
  },

  async sendBulk(reminders: CreateReminderInput[], sentById?: string) {
    let sent = 0;
    let failed = 0;

    for (const reminderData of reminders) {
      try {
        await this.send(reminderData, sentById);
        sent++;
      } catch (error) {
        console.error("Failed to send reminder:", error);
        failed++;
      }
    }

    return { sent, failed };
  },

  async getHistory(query: any) {
    const { patientId, startDate, endDate } = query;

    const where: Prisma.ReminderWhereInput = {};

    if (patientId) {
      where.patientId = patientId;
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        where.createdAt.gte = new Date(startDate);
      }
      if (endDate) {
        where.createdAt.lte = new Date(endDate);
      }
    }

    const reminders = await prisma.reminder.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        patient: {
          select: { fullName: true, uniqueCode: true },
        },
      },
    });

    return reminders.map((r) => ({
      id: r.id,
      patientId: r.patientId,
      patientName: r.patient.fullName,
      patientCode: r.patient.uniqueCode,
      phone: r.phone,
      message: r.message,
      type: r.type.toLowerCase(),
      status: r.status.toLowerCase(),
      sentAt: r.sentAt,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async retry(id: string) {
    const reminder = await prisma.reminder.findUnique({
      where: { id },
    });

    if (!reminder) {
      throw new AppError("Reminder not found", 404);
    }

    if (reminder.status !== "FAILED") {
      throw new AppError("Only failed reminders can be retried", 400);
    }

    // Retry sending
    const smsResult = await smsService.send({
      to: reminder.phone,
      message: reminder.message,
    });

    const updatedReminder = await prisma.reminder.update({
      where: { id },
      data: {
        status: smsResult.success ? "SENT" : "FAILED",
        sentAt: smsResult.success ? new Date().toISOString() : null,
        errorMessage: smsResult.error,
      },
      include: {
        patient: {
          select: { fullName: true, uniqueCode: true },
        },
      },
    });

    return {
      id: updatedReminder.id,
      patientName: updatedReminder.patient.fullName,
      status: updatedReminder.status.toLowerCase(),
      sentAt: updatedReminder.sentAt,
    };
  },

  async getStats() {
    const today = formatDate(new Date());
    const startOfMonth = new Date();
    startOfMonth.setDate(1);

    const [total, sent, failed, pending, todayCount, monthCount] =
      await Promise.all([
        prisma.reminder.count(),
        prisma.reminder.count({ where: { status: "SENT" } }),
        prisma.reminder.count({ where: { status: "FAILED" } }),
        prisma.reminder.count({ where: { status: "PENDING" } }),
        prisma.reminder.count({
          where: {
            createdAt: {
              gte: new Date(today),
            },
          },
        }),
        prisma.reminder.count({
          where: {
            createdAt: {
              gte: startOfMonth,
            },
          },
        }),
      ]);

    return {
      total,
      sent,
      failed,
      pending,
      today: todayCount,
      thisMonth: monthCount,
      successRate: total > 0 ? Math.round((sent / total) * 100) : 0,
    };
  },
};
