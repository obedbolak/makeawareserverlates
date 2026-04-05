// src/services/appointmentService.ts
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import {
  CreateAppointmentInput,
  UpdateAppointmentInput,
} from "../utils/validators.js";
import { parsePagination, formatDate, daysUntil } from "../utils/helpers.js";
import {
  emitToRole,
  emitToPatientSubscribers,
  emitToUser,
} from "../config/socket.js";
import { Prisma } from "@prisma/client";

// Helper: Get the User ID for a patient (links Patient record to User account)
async function getPatientUserId(patientId: string): Promise<string | null> {
  try {
    // Get patient's unique code
    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      select: { uniqueCode: true },
    });

    if (!patient) return null;

    // Find user with matching artNumber and PATIENT role
    const user = await prisma.user.findFirst({
      where: {
        artNumber: patient.uniqueCode,
        role: "PATIENT",
        isActive: true,
      },
      select: { id: true },
    });

    return user?.id || null;
  } catch (error) {
    console.error("Error getting patient user ID:", error);
    return null;
  }
}

// Helper: Emit appointment event to all relevant parties
async function emitAppointmentEvent(
  event: "appointment:created" | "appointment:updated" | "appointment:deleted",
  data: any,
  patientId: string,
) {
  // Emit to staff roles
  emitToRole("DATA_CLERK", event, data);
  emitToRole("CLINICIAN", event, data);
  emitToRole("ADMIN", event, data);

  // Emit to anyone subscribed to this patient (staff viewing patient details)
  emitToPatientSubscribers(patientId, event, data);

  // Emit directly to patient's user account (if they have one)
  const patientUserId = await getPatientUserId(patientId);
  if (patientUserId) {
    emitToUser(patientUserId, event, data);
  }
}

export const appointmentService = {
  // ==================
  // GET ALL APPOINTMENTS
  // ==================
  async getAll(query: any) {
    const { page, limit, skip } = parsePagination(query);
    const { status, date, patientId, type } = query;

    const where: Prisma.AppointmentWhereInput = {};

    if (status) {
      where.status = status.toUpperCase();
    }

    if (date) {
      where.scheduledDate = date;
    }

    if (patientId) {
      where.patientId = patientId;
    }

    if (type) {
      where.type = type.toUpperCase();
    }

    const [appointments, total] = await Promise.all([
      prisma.appointment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { scheduledDate: "asc" },
        include: {
          patient: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              uniqueCode: true,
            },
          },
        },
      }),
      prisma.appointment.count({ where }),
    ]);

    const formattedAppointments = appointments.map((a) => ({
      id: a.id,
      patientId: a.patientId,
      patientName: a.patient.fullName,
      patientCode: a.patient.uniqueCode,
      type: a.type.toLowerCase(),
      scheduledDate: a.scheduledDate,
      status: a.status.toLowerCase(),
      reminderSent: a.reminderSent,
      notes: a.notes,
      createdAt: a.createdAt.toISOString(),
    }));

    return {
      appointments: formattedAppointments,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  },

  // ==================
  // GET APPOINTMENT BY ID
  // ==================
  async getById(id: string) {
    const appointment = await prisma.appointment.findUnique({
      where: { id },
      include: {
        patient: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            uniqueCode: true,
          },
        },
        reminders: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!appointment) {
      throw new AppError("Appointment not found", 404);
    }

    return {
      id: appointment.id,
      patientId: appointment.patientId,
      patientName: appointment.patient.fullName,
      patientCode: appointment.patient.uniqueCode,
      patientPhone: appointment.patient.phone,
      type: appointment.type.toLowerCase(),
      scheduledDate: appointment.scheduledDate,
      status: appointment.status.toLowerCase(),
      reminderSent: appointment.reminderSent,
      notes: appointment.notes,
      reminders: appointment.reminders.map((r) => ({
        id: r.id,
        status: r.status.toLowerCase(),
        sentAt: r.sentAt,
      })),
      createdAt: appointment.createdAt.toISOString(),
    };
  },

  // ==================
  // CREATE APPOINTMENT
  // ==================
  async create(data: CreateAppointmentInput) {
    // Verify patient exists
    const patient = await prisma.patient.findUnique({
      where: { id: data.patientId },
      select: { id: true, fullName: true, uniqueCode: true },
    });

    if (!patient) {
      throw new AppError("Patient not found", 404);
    }

    // Create the appointment
    const appointment = await prisma.appointment.create({
      data: {
        patientId: data.patientId,
        type: data.type.toUpperCase() as any,
        scheduledDate: data.scheduledDate,
        notes: data.notes,
      },
      include: {
        patient: {
          select: { fullName: true, uniqueCode: true },
        },
      },
    });

    // Update patient's next appointment date
    await prisma.patient.update({
      where: { id: data.patientId },
      data: { nextAppointmentDate: data.scheduledDate },
    });

    // Format the response
    const formattedAppointment = {
      id: appointment.id,
      patientId: appointment.patientId,
      patientName: appointment.patient.fullName,
      patientCode: appointment.patient.uniqueCode,
      type: appointment.type.toLowerCase(),
      scheduledDate: appointment.scheduledDate,
      status: appointment.status.toLowerCase(),
      reminderSent: appointment.reminderSent,
      notes: appointment.notes,
      createdAt: appointment.createdAt.toISOString(),
    };

    // Emit real-time events to all relevant parties
    await emitAppointmentEvent(
      "appointment:created",
      formattedAppointment,
      data.patientId,
    );

    return formattedAppointment;
  },

  // ==================
  // UPDATE APPOINTMENT
  // ==================
  async update(id: string, data: UpdateAppointmentInput) {
    // Check if appointment exists
    const existing = await prisma.appointment.findUnique({
      where: { id },
      include: { patient: true },
    });

    if (!existing) {
      throw new AppError("Appointment not found", 404);
    }

    // Prepare update data
    const updateData: any = { ...data };
    if (data.type) updateData.type = data.type.toUpperCase();
    if (data.status) updateData.status = data.status.toUpperCase();

    // Update the appointment
    const appointment = await prisma.appointment.update({
      where: { id },
      data: updateData,
      include: {
        patient: {
          select: { fullName: true, uniqueCode: true },
        },
      },
    });

    // If date changed, update patient's next appointment
    if (data.scheduledDate) {
      // Find the patient's next upcoming appointment
      const nextAppointment = await prisma.appointment.findFirst({
        where: {
          patientId: existing.patientId,
          status: "SCHEDULED",
          scheduledDate: { gte: formatDate(new Date()) },
        },
        orderBy: { scheduledDate: "asc" },
      });

      await prisma.patient.update({
        where: { id: existing.patientId },
        data: {
          nextAppointmentDate: nextAppointment?.scheduledDate || null,
        },
      });
    }

    // Format the response
    const formattedAppointment = {
      id: appointment.id,
      patientId: appointment.patientId,
      patientName: appointment.patient.fullName,
      patientCode: appointment.patient.uniqueCode,
      type: appointment.type.toLowerCase(),
      scheduledDate: appointment.scheduledDate,
      status: appointment.status.toLowerCase(),
      reminderSent: appointment.reminderSent,
      notes: appointment.notes,
      createdAt: appointment.createdAt.toISOString(),
    };

    // Emit real-time events
    await emitAppointmentEvent(
      "appointment:updated",
      formattedAppointment,
      existing.patientId,
    );

    return formattedAppointment;
  },

  // ==================
  // DELETE APPOINTMENT
  // ==================
  async delete(id: string) {
    // Check if appointment exists
    const existing = await prisma.appointment.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new AppError("Appointment not found", 404);
    }

    // Store patientId before deletion for socket emit
    const patientId = existing.patientId;

    // Delete the appointment
    await prisma.appointment.delete({ where: { id } });

    // Update patient's next appointment date
    const nextAppointment = await prisma.appointment.findFirst({
      where: {
        patientId: patientId,
        status: "SCHEDULED",
        scheduledDate: { gte: formatDate(new Date()) },
      },
      orderBy: { scheduledDate: "asc" },
    });

    await prisma.patient.update({
      where: { id: patientId },
      data: {
        nextAppointmentDate: nextAppointment?.scheduledDate || null,
      },
    });

    // Emit real-time events
    await emitAppointmentEvent("appointment:deleted", id, patientId);

    return { message: "Appointment deleted successfully" };
  },

  // ==================
  // GET UPCOMING APPOINTMENTS
  // ==================
  async getUpcoming(days: number = 7) {
    const today = formatDate(new Date());
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + days);
    const end = formatDate(endDate);

    const appointments = await prisma.appointment.findMany({
      where: {
        scheduledDate: {
          gte: today,
          lte: end,
        },
        status: "SCHEDULED",
      },
      orderBy: { scheduledDate: "asc" },
      include: {
        patient: {
          select: { fullName: true, phone: true, uniqueCode: true },
        },
      },
    });

    return appointments.map((a) => ({
      id: a.id,
      patientId: a.patientId,
      patientName: a.patient.fullName,
      patientCode: a.patient.uniqueCode,
      patientPhone: a.patient.phone,
      type: a.type.toLowerCase(),
      scheduledDate: a.scheduledDate,
      daysUntil: daysUntil(a.scheduledDate),
      reminderSent: a.reminderSent,
    }));
  },

  // ==================
  // GET TODAY'S APPOINTMENTS
  // ==================
  async getToday() {
    const today = formatDate(new Date());

    const appointments = await prisma.appointment.findMany({
      where: {
        scheduledDate: today,
      },
      orderBy: { createdAt: "asc" },
      include: {
        patient: {
          select: { fullName: true, phone: true, uniqueCode: true },
        },
      },
    });

    return appointments.map((a) => ({
      id: a.id,
      patientId: a.patientId,
      patientName: a.patient.fullName,
      patientCode: a.patient.uniqueCode,
      type: a.type.toLowerCase(),
      status: a.status.toLowerCase(),
      notes: a.notes,
    }));
  },

  // ==================
  // GET APPOINTMENTS NEEDING REMINDER
  // ==================
  async getNeedingReminder(daysBefore: number = 2) {
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + daysBefore);
    const target = formatDate(targetDate);

    const appointments = await prisma.appointment.findMany({
      where: {
        scheduledDate: target,
        status: "SCHEDULED",
        reminderSent: false,
      },
      include: {
        patient: {
          select: { fullName: true, phone: true },
        },
      },
    });

    return appointments.map((a) => ({
      id: a.id,
      patientId: a.patientId,
      patientName: a.patient.fullName,
      patientPhone: a.patient.phone,
      type: a.type.toLowerCase(),
      scheduledDate: a.scheduledDate,
    }));
  },

  // ==================
  // MARK REMINDER AS SENT
  // ==================
  async markReminderSent(id: string) {
    const appointment = await prisma.appointment.findUnique({
      where: { id },
    });

    if (!appointment) {
      throw new AppError("Appointment not found", 404);
    }

    const updated = await prisma.appointment.update({
      where: { id },
      data: { reminderSent: true },
      include: {
        patient: {
          select: { fullName: true, uniqueCode: true },
        },
      },
    });

    const formattedAppointment = {
      id: updated.id,
      patientId: updated.patientId,
      patientName: updated.patient.fullName,
      patientCode: updated.patient.uniqueCode,
      type: updated.type.toLowerCase(),
      scheduledDate: updated.scheduledDate,
      status: updated.status.toLowerCase(),
      reminderSent: updated.reminderSent,
      notes: updated.notes,
      createdAt: updated.createdAt.toISOString(),
    };

    // Emit update event
    await emitAppointmentEvent(
      "appointment:updated",
      formattedAppointment,
      updated.patientId,
    );

    return formattedAppointment;
  },

  // ==================
  // GET APPOINTMENTS BY PATIENT ID
  // ==================
  async getByPatientId(patientId: string, query?: any) {
    const { page, limit, skip } = parsePagination(query || {});

    // Verify patient exists
    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
    });

    if (!patient) {
      throw new AppError("Patient not found", 404);
    }

    const where: Prisma.AppointmentWhereInput = { patientId };

    if (query?.status) {
      where.status = query.status.toUpperCase();
    }

    const [appointments, total] = await Promise.all([
      prisma.appointment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { scheduledDate: "desc" },
        include: {
          patient: {
            select: { fullName: true, uniqueCode: true },
          },
        },
      }),
      prisma.appointment.count({ where }),
    ]);

    const formattedAppointments = appointments.map((a) => ({
      id: a.id,
      patientId: a.patientId,
      patientName: a.patient.fullName,
      patientCode: a.patient.uniqueCode,
      type: a.type.toLowerCase(),
      scheduledDate: a.scheduledDate,
      status: a.status.toLowerCase(),
      reminderSent: a.reminderSent,
      notes: a.notes,
      createdAt: a.createdAt.toISOString(),
    }));

    return {
      appointments: formattedAppointments,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  },

  // ==================
  // GET APPOINTMENTS FOR PATIENT USER
  // (Used when a PATIENT role user fetches their own appointments)
  // ==================
  // In src/services/appointmentService.ts

  async getForPatientUser(userId: string, query?: any) {
    // Get user's phone and artNumber
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { artNumber: true, phone: true, role: true },
    });

    if (!user || user.role !== "PATIENT") {
      throw new AppError("User is not a patient", 403);
    }

    // Try to find patient by artNumber first, then by phone
    let patient = null;

    if (user.artNumber) {
      patient = await prisma.patient.findUnique({
        where: { uniqueCode: user.artNumber },
      });
    }

    // Fallback: find by phone
    if (!patient && user.phone) {
      patient = await prisma.patient.findFirst({
        where: { phone: user.phone },
      });

      // If found, update the User's artNumber to match
      if (patient) {
        await prisma.user.update({
          where: { id: userId },
          data: { artNumber: patient.uniqueCode },
        });
        console.log(`✅ Linked User ${userId} to Patient ${patient.id}`);
      }
    }

    if (!patient) {
      throw new AppError("Patient record not found", 404);
    }

    return this.getByPatientId(patient.id, query);
  },
  // ==================
  // GET STATISTICS
  // ==================
  async getStats() {
    const today = formatDate(new Date());

    const [total, todayCount, upcoming, missed, completed] = await Promise.all([
      prisma.appointment.count(),
      prisma.appointment.count({
        where: { scheduledDate: today },
      }),
      prisma.appointment.count({
        where: {
          scheduledDate: { gt: today },
          status: "SCHEDULED",
        },
      }),
      prisma.appointment.count({
        where: { status: "MISSED" },
      }),
      prisma.appointment.count({
        where: { status: "COMPLETED" },
      }),
    ]);

    return {
      total,
      today: todayCount,
      upcoming,
      missed,
      completed,
      completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    };
  },

  // ==================
  // BULK UPDATE STATUS (e.g., mark missed appointments)
  // ==================
  async markMissedAppointments() {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = formatDate(yesterday);

    // Find all scheduled appointments before today
    const missedAppointments = await prisma.appointment.findMany({
      where: {
        status: "SCHEDULED",
        scheduledDate: { lt: yesterdayStr },
      },
      include: {
        patient: {
          select: { fullName: true, uniqueCode: true },
        },
      },
    });

    // Update them to MISSED
    await prisma.appointment.updateMany({
      where: {
        status: "SCHEDULED",
        scheduledDate: { lt: yesterdayStr },
      },
      data: { status: "MISSED" },
    });

    // Emit events for each missed appointment
    for (const appointment of missedAppointments) {
      const formattedAppointment = {
        id: appointment.id,
        patientId: appointment.patientId,
        patientName: appointment.patient.fullName,
        patientCode: appointment.patient.uniqueCode,
        type: appointment.type.toLowerCase(),
        scheduledDate: appointment.scheduledDate,
        status: "missed",
        reminderSent: appointment.reminderSent,
        notes: appointment.notes,
        createdAt: appointment.createdAt.toISOString(),
      };

      await emitAppointmentEvent(
        "appointment:updated",
        formattedAppointment,
        appointment.patientId,
      );
    }

    return {
      marked: missedAppointments.length,
      appointments: missedAppointments.map((a) => a.id),
    };
  },
};
