import {
  Appointment as PrismaAppointment,
  AppointmentStatus,
  AppointmentType,
} from "@prisma/client";

export type Appointment = PrismaAppointment;

export interface CreateAppointmentInput {
  patientId: string;
  type: AppointmentType;
  scheduledDate: string;
  notes?: string;
}

export interface UpdateAppointmentInput {
  type?: AppointmentType;
  scheduledDate?: string;
  status?: AppointmentStatus;
  reminderSent?: boolean;
  notes?: string;
}

// Format appointment for API response
export function formatAppointmentResponse(appointment: PrismaAppointment) {
  return {
    id: appointment.id,
    patientId: appointment.patientId,
    type: appointment.type.toLowerCase().replace(/_/g, " "),
    scheduledDate: appointment.scheduledDate,
    status: appointment.status.toLowerCase(),
    reminderSent: appointment.reminderSent,
    notes: appointment.notes,
    createdAt: appointment.createdAt,
  };
}

// Check if appointment is upcoming
export function isUpcoming(appointment: PrismaAppointment): boolean {
  const today = new Date().toISOString().split("T")[0];
  return (
    appointment.status === "SCHEDULED" && appointment.scheduledDate >= today
  );
}

// Check if appointment was missed
export function isMissed(appointment: PrismaAppointment): boolean {
  const today = new Date().toISOString().split("T")[0];
  return (
    appointment.status === "SCHEDULED" && appointment.scheduledDate < today
  );
}
