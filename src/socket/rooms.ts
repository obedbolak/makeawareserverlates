// src/socket/rooms.ts
import { Server } from "socket.io";

// Room naming conventions
export const ROOMS = {
  user: (userId: string) => `user:${userId}`,
  role: (role: string) => `role:${role}`,
  patient: (patientId: string) => `patient:${patientId}`,
  appointment: (appointmentId: string) => `appointment:${appointmentId}`,
} as const;

// Get all sockets in a room
export async function getSocketsInRoom(
  io: Server,
  room: string,
): Promise<string[]> {
  const sockets = await io.in(room).fetchSockets();
  return sockets.map((s) => s.id);
}

// Count connections in a room
export async function countInRoom(io: Server, room: string): Promise<number> {
  const sockets = await io.in(room).fetchSockets();
  return sockets.length;
}
