import { ViralLoad as PrismaViralLoad, ViralLoadStatus } from "@prisma/client";

export type ViralLoad = PrismaViralLoad;

export interface CreateViralLoadInput {
  patientId: string;
  testDate: string;
  result: number;
  status?: ViralLoadStatus;
}

// Thresholds (copies/mL)
export const VIRAL_LOAD_THRESHOLD = 1000;

// Format viral load for API response
export function formatViralLoadResponse(viralLoad: PrismaViralLoad) {
  return {
    id: viralLoad.id,
    patientId: viralLoad.patientId,
    testDate: viralLoad.testDate,
    result: viralLoad.result,
    status: viralLoad.status.toLowerCase(),
    createdAt: viralLoad.createdAt,
  };
}

// Determine status from result
export function determineStatus(result: number): ViralLoadStatus {
  return result < VIRAL_LOAD_THRESHOLD ? "SUPPRESSED" : "UNSUPPRESSED";
}

// Check if suppressed
export function isSuppressed(viralLoad: PrismaViralLoad): boolean {
  return viralLoad.status === "SUPPRESSED";
}
