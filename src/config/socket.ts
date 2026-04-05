import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { env } from "./env.js";
import { prisma } from "./database.js";
import { setupSocketHandlers } from "../socket/handlers.js";

interface AuthenticatedSocket extends Socket {
  userId?: string;
  userRole?: string;
}

let io: Server;

export function initializeSocket(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN.split(","),
      methods: ["GET", "POST"],
      credentials: true,
    },
    transports: ["websocket", "polling"],
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // Authentication middleware
  io.use(async (socket: AuthenticatedSocket, next) => {
    try {
      const token = socket.handshake.auth.token;

      if (!token) {
        return next(new Error("Authentication required"));
      }

      const decoded = jwt.verify(token, env.JWT_SECRET) as {
        userId: string;
        role: string;
      };

      // Verify user exists
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { id: true, role: true, isActive: true },
      });

      if (!user || !user.isActive) {
        return next(new Error("User not found or inactive"));
      }

      socket.userId = user.id;
      socket.userRole = user.role;

      next();
    } catch (error) {
      console.error("Socket auth error:", error);
      next(new Error("Invalid token"));
    }
  });

  // Connection handler
  io.on("connection", (socket: AuthenticatedSocket) => {
    console.log(`🔌 Client connected: ${socket.id} (User: ${socket.userId})`);

    // Setup event handlers
    setupSocketHandlers(io, socket);

    socket.on("disconnect", (reason) => {
      console.log(`❌ Client disconnected: ${socket.id} - ${reason}`);
    });
  });

  console.log("✅ Socket.io initialized");
  return io;
}

export function getIO(): Server {
  if (!io) {
    throw new Error("Socket.io not initialized");
  }
  return io;
}

// Emit to specific user
export function emitToUser(userId: string, event: string, data: any): void {
  io.to(`user:${userId}`).emit(event, data);
}

// Emit to role
export function emitToRole(role: string, event: string, data: any): void {
  io.to(`role:${role}`).emit(event, data);
}

// Emit to all connected clients
export function emitToAll(event: string, data: any): void {
  io.emit(event, data);
}

// Emit to specific patient's subscribers
export function emitToPatientSubscribers(
  patientId: string,
  event: string,
  data: any,
): void {
  io.to(`patient:${patientId}`).emit(event, data);
}
