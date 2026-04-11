import { z } from "zod";

// ============ AUTH VALIDATORS ============

// Login - accepts email OR phone
export const loginSchema = z.object({
  identifier: z
    .string()
    .min(1, "Email or phone number is required")
    .refine(
      (val) => {
        // Check if it's a valid email OR a valid phone number
        const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
        const isPhone = /^[\d+\-\s()]{10,}$/.test(val.replace(/\s/g, ""));
        return isEmail || isPhone;
      },
      { message: "Must be a valid email or phone number" },
    ),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const registerSchema = z
  .object({
    fullName: z.string().min(2, "Name must be at least 2 characters"),
    email: z.string().email("Invalid email address").optional(),
    phone: z.string().min(10, "Phone must be at least 10 digits").optional(),
    password: z.string().min(6, "Password must be at least 6 characters"),
    role: z
      .string()
      .transform((val) => val.toUpperCase())
      .pipe(z.enum(["PATIENT", "DATA_CLERK", "CLINICIAN", "ADMIN"])),
    artNumber: z.string().optional(),
    dateOfBirth: z.string().optional(),
    gender: z // ← add this
      .string()
      .transform((val) => val.toUpperCase())
      .pipe(z.enum(["MALE", "FEMALE"]))
      .optional(),
    artStartDate: z.string().optional(), // ← add this too (used in patient create)
    currentRegimen: z.string().optional(), // ← add this too
  })
  .refine((data) => data.email || data.phone, {
    message: "Either email or phone number is required",
    path: ["email"],
  });
// ============ PATIENT VALIDATORS ============

export const createPatientSchema = z
  .object({
    // Required fields
    fullName: z.string().min(2, "Name must be at least 2 characters"),
    dateOfBirth: z.string().min(1, "Date of birth is required"),
    gender: z
      .string()
      .transform((val) => val.toUpperCase())
      .pipe(z.enum(["MALE", "FEMALE"])),
    phone: z.string().min(10, "Phone must be at least 10 digits"),
    artStartDate: z.string().min(1, "ART start date is required"),
    currentRegimen: z.string().min(1, "Current regimen is required"),
    treatmentLine: z
      .string()
      .transform((val) => val.toUpperCase())
      .pipe(z.enum(["LINE1", "LINE2", "LINE3"])),

    // Optional patient fields
    alternatePhone: z.string().optional(),
    address: z.string().optional(),

    // Optional account credentials (for patient login)
    email: z
      .string()
      .email("Invalid email address")
      .optional()
      .or(z.literal("")),
    password: z
      .string()
      .min(6, "Password must be at least 6 characters")
      .optional()
      .or(z.literal("")),
  })
  .transform((data) => ({
    ...data,
    // Convert empty strings to undefined
    email: data.email || undefined,
    password: data.password || undefined,
  }));

export const updatePatientSchema = z.object({
  fullName: z.string().min(2).optional(),
  dateOfBirth: z.string().optional(),
  gender: z
    .string()
    .transform((val) => val.toUpperCase())
    .pipe(z.enum(["MALE", "FEMALE"]))
    .optional(),
  phone: z.string().min(10).optional(),
  alternatePhone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  artStartDate: z.string().optional(),
  currentRegimen: z.string().optional(),
  treatmentLine: z
    .string()
    .transform((val) => val.toUpperCase())
    .pipe(z.enum(["LINE1", "LINE2", "LINE3"]))
    .optional(),
  artStatus: z
    .string()
    .transform((val) => val.toUpperCase())
    .pipe(
      z.enum([
        "ACTIVE",
        "DEFAULTER",
        "LOST_TO_FOLLOW_UP",
        "TRANSFERRED",
        "DECEASED",
      ]),
    )
    .optional(),
  nextAppointmentDate: z.string().optional().nullable(),
});

// ============ APPOINTMENT VALIDATORS ============

export const createAppointmentSchema = z.object({
  patientId: z.string().uuid("Invalid patient ID"),
  type: z
    .string()
    .transform((val) => val.toUpperCase())
    .pipe(
      z.enum(["DRUG_PICKUP", "VIRAL_LOAD", "CLINICAL_REVIEW", "COUNSELING"]),
    ),
  scheduledDate: z.string().min(1, "Scheduled date is required"),
  notes: z.string().optional(),
});

export const updateAppointmentSchema = z.object({
  type: z
    .string()
    .transform((val) => val.toUpperCase())
    .pipe(
      z.enum(["DRUG_PICKUP", "VIRAL_LOAD", "CLINICAL_REVIEW", "COUNSELING"]),
    )
    .optional(),
  scheduledDate: z.string().optional(),
  status: z
    .string()
    .transform((val) => val.toUpperCase())
    .pipe(z.enum(["SCHEDULED", "COMPLETED", "MISSED", "CANCELLED"]))
    .optional(),
  notes: z.string().optional().nullable(),
});

// ============ REMINDER VALIDATORS ============

export const createReminderSchema = z.object({
  patientId: z.string().uuid("Invalid patient ID"),
  appointmentId: z.string().uuid().optional(),
  phone: z.string().min(10, "Phone must be at least 10 digits"),
  message: z
    .string()
    .min(10, "Message must be at least 10 characters")
    .max(500, "Message must be less than 500 characters"),
  type: z
    .string()
    .transform((val) => val.toUpperCase())
    .pipe(z.enum(["APPOINTMENT", "DRUG_PICKUP", "ADHERENCE", "CUSTOM"])),
  scheduledAt: z.string().min(1, "Scheduled time is required"),
});

// ============ VIRAL LOAD VALIDATORS ============

export const createViralLoadSchema = z.object({
  patientId: z.string().uuid("Invalid patient ID"),
  testDate: z.string().min(1, "Test date is required"),
  result: z.number().min(0, "Result must be a positive number"),
});

// ============ TYPE EXPORTS ============

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;
export type CreateReminderInput = z.infer<typeof createReminderSchema>;
export type CreateViralLoadInput = z.infer<typeof createViralLoadSchema>;
