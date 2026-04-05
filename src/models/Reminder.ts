import {
  Reminder as PrismaReminder,
  ReminderStatus,
  ReminderType,
} from "@prisma/client";

export type Reminder = PrismaReminder;

export interface CreateReminderInput {
  patientId: string;
  appointmentId?: string;
  phone: string;
  message: string;
  type?: ReminderType;
  scheduledAt: string;
  sentById?: string;
}

export interface UpdateReminderInput {
  message?: string;
  status?: ReminderStatus;
  scheduledAt?: string;
  sentAt?: string;
  errorMessage?: string;
}

// Format reminder for API response
export function formatReminderResponse(reminder: PrismaReminder) {
  return {
    id: reminder.id,
    patientId: reminder.patientId,
    appointmentId: reminder.appointmentId,
    phone: reminder.phone,
    message: reminder.message,
    type: reminder.type.toLowerCase().replace(/_/g, " "),
    status: reminder.status.toLowerCase(),
    scheduledAt: reminder.scheduledAt,
    sentAt: reminder.sentAt,
    errorMessage: reminder.errorMessage,
    createdAt: reminder.createdAt,
  };
}

// Check if reminder should be sent now
export function shouldSendNow(reminder: PrismaReminder): boolean {
  const now = new Date().toISOString();
  return reminder.status === "PENDING" && reminder.scheduledAt <= now;
}

// Check if reminder can be retried
export function canRetry(reminder: PrismaReminder): boolean {
  return reminder.status === "FAILED";
}
