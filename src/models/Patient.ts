import { Patient as PrismaPatient, ArtStatus, Gender } from "@prisma/client";

export type Patient = PrismaPatient;
export type TreatmentLine = "LINE1" | "LINE2" | "LINE3";

export interface CreatePatientInput {
  uniqueCode?: string;
  fullName: string;
  dateOfBirth: string;
  gender: Gender;
  phone: string;
  alternatePhone?: string;
  address?: string;
  artStartDate: string;
  treatmentLine: TreatmentLine; // ← add
  currentRegimen: string;
  artStatus?: ArtStatus;
  nextAppointmentDate?: string;
  createdById?: string;
}

export interface UpdatePatientInput {
  fullName?: string;
  phone?: string;
  alternatePhone?: string;
  address?: string;
  currentRegimen?: string;
  treatmentLine?: TreatmentLine; // ← add
  artStatus?: ArtStatus;
  nextAppointmentDate?: string;
}

// Format patient for API response
export function formatPatientResponse(patient: PrismaPatient) {
  return {
    id: patient.id,
    uniqueCode: patient.uniqueCode,
    fullName: patient.fullName,
    dateOfBirth: patient.dateOfBirth,
    gender: patient.gender.toLowerCase(),
    phone: patient.phone,
    alternatePhone: patient.alternatePhone,
    address: patient.address,
    artStartDate: patient.artStartDate,
    treatmentLine: patient.treatmentLine.toLowerCase(),
    currentRegimen: patient.currentRegimen,
    artStatus: patient.artStatus.toLowerCase().replace(/_/g, " "),
    nextAppointmentDate: patient.nextAppointmentDate,
    createdAt: patient.createdAt,
  };
}

// Check if patient is active
export function isActivePatient(patient: PrismaPatient): boolean {
  return patient.artStatus === "ACTIVE";
}

// Check if patient needs follow-up
export function needsFollowUp(patient: PrismaPatient): boolean {
  return (
    patient.artStatus === "DEFAULTER" ||
    patient.artStatus === "LOST_TO_FOLLOW_UP"
  );
}
