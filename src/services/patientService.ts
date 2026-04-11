//app/services/patientService.ts

import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { CreatePatientInput, UpdatePatientInput } from "../utils/validators.js";
import { generateUniqueCode, parsePagination } from "../utils/helpers.js";
import { emitToRole } from "../config/socket.js";
import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";

const SALT_ROUNDS = 12;
const DEFAULT_PATIENT_PASSWORD = "11111111";

function generateDefaultEmail(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return `${digits}@gmail.com`;
}

function mapTreatmentLine(value?: string): "LINE1" | "LINE2" | "LINE3" {
  const normalized = value?.toUpperCase();
  if (normalized === "LINE2") return "LINE2";
  if (normalized === "LINE3") return "LINE3";
  return "LINE1";
}

export const patientService = {
  async getAll(query: any) {
    const { page, limit, skip } = parsePagination(query);
    const { search, status } = query;

    const where: Prisma.PatientWhereInput = {};

    if (search) {
      where.OR = [
        { fullName: { contains: search, mode: "insensitive" } },
        { uniqueCode: { contains: search, mode: "insensitive" } },
        { phone: { contains: search } },
      ];
    }

    if (status) {
      where.artStatus = status.toUpperCase();
    }

    const [patients, total] = await Promise.all([
      prisma.patient.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          viralLoads: {
            orderBy: { testDate: "desc" },
            take: 1,
          },
        },
      }),
      prisma.patient.count({ where }),
    ]);

    // Transform to client format
    const formattedPatients = patients.map((p) => ({
      id: p.id,
      uniqueCode: p.uniqueCode,
      fullName: p.fullName,
      dateOfBirth: p.dateOfBirth,
      gender: p.gender.toLowerCase(),
      phone: p.phone,
      alternatePhone: p.alternatePhone,
      address: p.address,
      treatmentLine: p.treatmentLine.toLowerCase(),
      artStartDate: p.artStartDate,
      currentRegimen: p.currentRegimen,
      artStatus: p.artStatus.toLowerCase(),
      nextAppointmentDate: p.nextAppointmentDate,
      lastViralLoad: p.viralLoads[0]
        ? {
            date: p.viralLoads[0].testDate,
            result: p.viralLoads[0].result,
            status: p.viralLoads[0].status.toLowerCase(),
          }
        : null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));

    return {
      patients: formattedPatients,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  },

  async getById(id: string) {
    const patient = await prisma.patient.findUnique({
      where: { id },
      include: {
        appointments: {
          orderBy: { scheduledDate: "desc" },
          take: 10,
        },
        viralLoads: {
          orderBy: { testDate: "desc" },
        },
        reminders: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
    });

    if (!patient) {
      throw new AppError("Patient not found", 404);
    }

    return {
      id: patient.id,
      uniqueCode: patient.uniqueCode,
      fullName: patient.fullName,
      dateOfBirth: patient.dateOfBirth,
      gender: patient.gender.toLowerCase(),
      phone: patient.phone,
      alternatePhone: patient.alternatePhone,
      address: patient.address,
      treatmentLine: patient.treatmentLine.toLowerCase(),
      artStartDate: patient.artStartDate,
      currentRegimen: patient.currentRegimen,
      artStatus: patient.artStatus.toLowerCase(),
      nextAppointmentDate: patient.nextAppointmentDate,
      lastViralLoad: patient.viralLoads[0]
        ? {
            date: patient.viralLoads[0].testDate,
            result: patient.viralLoads[0].result,
            status: patient.viralLoads[0].status.toLowerCase(),
          }
        : null,
      appointments: patient.appointments.map((a) => ({
        id: a.id,
        type: a.type.toLowerCase(),
        scheduledDate: a.scheduledDate,
        status: a.status.toLowerCase(),
        notes: a.notes,
      })),
      viralLoads: patient.viralLoads.map((v) => ({
        id: v.id,
        testDate: v.testDate,
        result: v.result,
        status: v.status.toLowerCase(),
      })),
      createdAt: patient.createdAt.toISOString(),
      updatedAt: patient.updatedAt.toISOString(),
    };
  },

  async create(
    data: CreatePatientInput & { email?: string; password?: string },
    createdById?: string,
  ) {
    const uniqueCode = generateUniqueCode("PT");
    const artNumber = generateUniqueCode("ART");

    // Use provided password or default to static patient password
    const rawPassword = data.password || DEFAULT_PATIENT_PASSWORD;
    const hashedPassword = await bcrypt.hash(rawPassword, SALT_ROUNDS);

    // Email is optional - generate email from phone if not provided
    const email = data.email?.toLowerCase() || generateDefaultEmail(data.phone);

    // Check if email or phone already exists in User table
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email }, { phone: data.phone }],
      },
    });

    if (existingUser) {
      throw new AppError(
        existingUser.email === email
          ? "A user with this email already exists"
          : "A user with this phone number already exists",
        400,
      );
    }

    // Check if patient with same phone exists
    const existingPatient = await prisma.patient.findFirst({
      where: { phone: data.phone },
    });

    if (existingPatient) {
      throw new AppError(
        "A patient with this phone number already exists",
        400,
      );
    }

    // Use transaction to create both User and Patient atomically
    const result = await prisma.$transaction(async (tx) => {
      // 1. Create User account for the patient
      const user = await tx.user.create({
        data: {
          email,
          password: hashedPassword,
          fullName: data.fullName,
          phone: data.phone,
          role: "PATIENT",
          artNumber,
          dateOfBirth: data.dateOfBirth,
          isActive: true,
        },
      });

      // 2. Create Patient clinical record
      const patient = await tx.patient.create({
        data: {
          uniqueCode,
          fullName: data.fullName,
          dateOfBirth: data.dateOfBirth,
          gender: data.gender.toUpperCase() as any,
          phone: data.phone,
          alternatePhone: data.alternatePhone,
          address: data.address,
          treatmentLine: mapTreatmentLine(data.treatmentLine),
          artStartDate: data.artStartDate,
          currentRegimen: data.currentRegimen,
          createdById,
        },
      });

      return { patient, user };
    });

    // Determine if password was auto-generated
    const isAutoGeneratedPassword = !data.password;

    const formattedPatient = {
      id: result.patient.id,
      uniqueCode: result.patient.uniqueCode,
      fullName: result.patient.fullName,
      dateOfBirth: result.patient.dateOfBirth,
      gender: result.patient.gender.toLowerCase(),
      phone: result.patient.phone,
      alternatePhone: result.patient.alternatePhone,
      address: result.patient.address,
      treatmentLine: result.patient.treatmentLine.toLowerCase(),
      artStartDate: result.patient.artStartDate,
      currentRegimen: result.patient.currentRegimen,
      artStatus: result.patient.artStatus.toLowerCase(),
      nextAppointmentDate: result.patient.nextAppointmentDate,
      createdAt: result.patient.createdAt.toISOString(),
      updatedAt: result.patient.updatedAt.toISOString(),
      // Login credentials for healthcare worker to give to patient
      credentials: {
        userId: result.user.id,
        artNumber: result.user.artNumber,
        loginIdentifier: data.email?.toLowerCase() || email,
        loginMethod: data.email ? "email" : "email",
        temporaryPassword: rawPassword,
      },
    };

    // Emit real-time event
    emitToRole("DATA_CLERK", "patient:created", formattedPatient);
    emitToRole("CLINICIAN", "patient:created", formattedPatient);
    emitToRole("ADMIN", "patient:created", formattedPatient);

    return formattedPatient;
  },

  async update(id: string, data: UpdatePatientInput) {
    const existing = await prisma.patient.findUnique({ where: { id } });

    if (!existing) {
      throw new AppError("Patient not found", 404);
    }

    const updateData: any = { ...data };

    // Convert enums to uppercase
    if (data.gender) updateData.gender = data.gender.toUpperCase();
    if (data.artStatus) updateData.artStatus = data.artStatus.toUpperCase();

    // Use transaction to update both Patient and User
    const result = await prisma.$transaction(async (tx) => {
      // Update patient
      const patient = await tx.patient.update({
        where: { id },
        data: updateData,
      });

      // Also update the linked User record if name or phone changed
      if (data.fullName || data.phone) {
        await tx.user.updateMany({
          where: {
            phone: existing.phone, // Find by original phone
            role: "PATIENT",
          },
          data: {
            ...(data.fullName && { fullName: data.fullName }),
            ...(data.phone && { phone: data.phone }),
          },
        });
      }

      return patient;
    });

    const formattedPatient = {
      id: result.id,
      uniqueCode: result.uniqueCode,
      fullName: result.fullName,
      dateOfBirth: result.dateOfBirth,
      gender: result.gender.toLowerCase(),
      phone: result.phone,
      alternatePhone: result.alternatePhone,
      address: result.address,
      artStartDate: result.artStartDate,
      currentRegimen: result.currentRegimen,
      artStatus: result.artStatus.toLowerCase(),
      nextAppointmentDate: result.nextAppointmentDate,
      createdAt: result.createdAt.toISOString(),
      updatedAt: result.updatedAt.toISOString(),
    };

    // Emit real-time event
    emitToRole("DATA_CLERK", "patient:updated", formattedPatient);
    emitToRole("CLINICIAN", "patient:updated", formattedPatient);
    emitToRole("ADMIN", "patient:updated", formattedPatient);

    return formattedPatient;
  },

  async delete(id: string) {
    const existing = await prisma.patient.findUnique({ where: { id } });

    if (!existing) {
      throw new AppError("Patient not found", 404);
    }

    // Use transaction to delete both Patient and associated User
    await prisma.$transaction(async (tx) => {
      // Delete the user account (by phone + role match)
      await tx.user.deleteMany({
        where: {
          phone: existing.phone,
          role: "PATIENT",
        },
      });

      // Delete patient (this will cascade delete appointments, reminders, viral loads)
      await tx.patient.delete({ where: { id } });
    });

    // Emit real-time event
    emitToRole("DATA_CLERK", "patient:deleted", id);
    emitToRole("CLINICIAN", "patient:deleted", id);
    emitToRole("ADMIN", "patient:deleted", id);

    return {
      message: "Patient and associated user account deleted successfully",
    };
  },

  async getStats() {
    const [total, active, defaulters, lostToFollowUp] = await Promise.all([
      prisma.patient.count(),
      prisma.patient.count({ where: { artStatus: "ACTIVE" } }),
      prisma.patient.count({ where: { artStatus: "DEFAULTER" } }),
      prisma.patient.count({ where: { artStatus: "LOST_TO_FOLLOW_UP" } }),
    ]);

    // Get viral load suppression rate
    const patientsWithViralLoad = await prisma.patient.findMany({
      include: {
        viralLoads: {
          orderBy: { testDate: "desc" },
          take: 1,
        },
      },
    });

    const suppressed = patientsWithViralLoad.filter(
      (p) => p.viralLoads[0]?.status === "SUPPRESSED",
    ).length;

    const suppressionRate =
      patientsWithViralLoad.length > 0
        ? Math.round((suppressed / patientsWithViralLoad.length) * 100)
        : 0;

    return {
      total,
      active,
      defaulters,
      lostToFollowUp,
      suppressionRate,
    };
  },
};
