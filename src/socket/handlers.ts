// src/socket/handlers.ts
import { Server, Socket } from "socket.io";
import { syncService } from "../services/syncService.js";
import { logger } from "../utils/logger.js";
import { prisma } from "../config/database.js";

interface AuthenticatedSocket extends Socket {
  userId?: string;
  userRole?: string;
  patientId?: string; // Add patient ID for PATIENT role users
}

export function setupSocketHandlers(io: Server, socket: AuthenticatedSocket) {
  const userId = socket.userId!;
  const userRole = socket.userRole!;

  // Join user's personal room
  socket.join(`user:${userId}`);
  logger.info(`User ${userId} joined personal room`);

  // Join role-based room
  socket.join(`role:${userRole}`);
  logger.info(`User ${userId} joined role room: ${userRole}`);

  // If user is a PATIENT, auto-join their patient room
  if (userRole === "PATIENT") {
    autoJoinPatientRoom(socket, userId);
  }

  // Handle manual role room joining (for staff switching views)
  socket.on("join:role", (role: string) => {
    socket.join(`role:${role}`);
    logger.info(`User ${userId} joined role room: ${role}`);
  });

  socket.on("leave:role", (role: string) => {
    socket.leave(`role:${role}`);
    logger.info(`User ${userId} left role room: ${role}`);
  });

  // Handle patient subscriptions (for staff viewing specific patient)
  socket.on("subscribe:patient", (patientId: string) => {
    socket.join(`patient:${patientId}`);
    logger.info(`User ${userId} subscribed to patient: ${patientId}`);
  });

  socket.on("unsubscribe:patient", (patientId: string) => {
    socket.leave(`patient:${patientId}`);
    logger.info(`User ${userId} unsubscribed from patient: ${patientId}`);
  });

  // Handle sync operations - FIXED VERSION
  socket.on(
    "sync:push",
    async (data: {
      table: string;
      operation: "CREATE" | "UPDATE" | "DELETE";
      recordId?: string;
      data: any;
    }) => {
      try {
        logger.info(`Sync push from ${userId}: ${data.table}`);
        const result = await syncService.pushChanges(data);
        socket.emit("sync:push:result", { success: true, data: result });
      } catch (error: any) {
        logger.error("Sync push error:", error);
        socket.emit("sync:push:result", {
          success: false,
          error: error.message,
        });
      }
    },
  );

  socket.on("sync:pull", async (data: { since?: string }) => {
    try {
      logger.info(`Sync pull from ${userId}`);
      const result = await syncService.getChanges(data.since);
      socket.emit("sync:pull:result", { success: true, data: result });
    } catch (error: any) {
      logger.error("Sync pull error:", error);
      socket.emit("sync:pull:result", {
        success: false,
        error: error.message,
      });
    }
  });

  // Handle full sync (both push and pull)
  socket.on(
    "sync:full",
    async (data: { lastSyncedAt?: string; changes?: any[] }) => {
      try {
        logger.info(`Full sync from ${userId}`);
        const result = await syncService.performSync({
          userId,
          lastSyncedAt: data.lastSyncedAt,
          changes: data.changes,
        });
        socket.emit("sync:full:result", { success: true, data: result });
      } catch (error: any) {
        logger.error("Full sync error:", error);
        socket.emit("sync:full:result", {
          success: false,
          error: error.message,
        });
      }
    },
  );

  // Handle real-time notifications
  socket.on("notification:read", async (notificationId: string) => {
    try {
      // Mark notification as read
      logger.info(`User ${userId} read notification ${notificationId}`);
      // Emit back confirmation
      socket.emit("notification:read:confirm", { notificationId });
    } catch (error: any) {
      logger.error("Notification read error:", error);
    }
  });

  // Handle ping for connection health
  socket.on("ping", () => {
    socket.emit("pong", { timestamp: Date.now() });
  });

  // Handle disconnect
  socket.on("disconnect", (reason) => {
    logger.info(`User ${userId} disconnected: ${reason}`);
  });

  // Error handling
  socket.on("error", (error) => {
    logger.error(`Socket error for user ${userId}:`, error);
  });
}

// Auto-join patient to their patient room based on artNumber
async function autoJoinPatientRoom(
  socket: AuthenticatedSocket,
  userId: string,
) {
  try {
    // Get user's artNumber
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { artNumber: true },
    });

    if (!user?.artNumber) {
      logger.warn(`Patient user ${userId} has no artNumber`);
      return;
    }

    // Find matching patient record
    const patient = await prisma.patient.findUnique({
      where: { uniqueCode: user.artNumber },
      select: { id: true },
    });

    if (patient) {
      socket.patientId = patient.id;
      socket.join(`patient:${patient.id}`);
      logger.info(
        `Patient user ${userId} auto-joined patient room: ${patient.id}`,
      );

      // Send patient their ID so frontend knows it
      socket.emit("patient:linked", { patientId: patient.id });
    } else {
      logger.warn(`No patient record found for artNumber: ${user.artNumber}`);
    }
  } catch (error) {
    logger.error(`Failed to auto-join patient room for ${userId}:`, error);
  }
}

// Broadcast functions for use in controllers/services
export function broadcastToUser(
  io: Server,
  userId: string,
  event: string,
  data: any,
) {
  io.to(`user:${userId}`).emit(event, data);
}

export function broadcastToRole(
  io: Server,
  role: string,
  event: string,
  data: any,
) {
  io.to(`role:${role}`).emit(event, data);
}

export function broadcastToPatient(
  io: Server,
  patientId: string,
  event: string,
  data: any,
) {
  io.to(`patient:${patientId}`).emit(event, data);
}

export function notifyAppointmentUpdate(
  io: Server,
  patientId: string,
  appointment: any,
) {
  // Notify the patient
  broadcastToPatient(io, patientId, "appointment:update", appointment);

  // Notify all staff (data clerks, clinicians, admins)
  broadcastToRole(io, "DATA_CLERK", "appointment:update", appointment);
  broadcastToRole(io, "CLINICIAN", "appointment:update", appointment);
  broadcastToRole(io, "ADMIN", "appointment:update", appointment);
}

export function notifyReminderSent(
  io: Server,
  patientId: string,
  reminder: any,
) {
  // Notify the patient
  broadcastToPatient(io, patientId, "reminder:sent", reminder);

  // Notify staff
  broadcastToRole(io, "DATA_CLERK", "reminder:sent", reminder);
  broadcastToRole(io, "CLINICIAN", "reminder:sent", reminder);
}
