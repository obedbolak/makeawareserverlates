import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import dotenv from "dotenv";

dotenv.config();

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("🌱 Seeding database...");

  // Create admin user
  const adminPassword = await bcrypt.hash("admin123", 12);
  const admin = await prisma.user.upsert({
    where: { email: "admin@makeaware.com" },
    update: {},
    create: {
      email: "admin@makeaware.com",
      password: adminPassword,
      fullName: "System Admin",
      role: "ADMIN",
    },
  });
  console.log("✅ Admin user created:", admin.email);

  // Create data clerk
  const clerkPassword = await bcrypt.hash("clerk123", 12);
  const clerk = await prisma.user.upsert({
    where: { email: "clerk@makeaware.com" },
    update: {},
    create: {
      email: "clerk@makeaware.com",
      password: clerkPassword,
      fullName: "Data Clerk",
      role: "DATA_CLERK",
    },
  });
  console.log("✅ Data clerk created:", clerk.email);

  // Create clinician
  const clinicianPassword = await bcrypt.hash("doctor123", 12);
  const clinician = await prisma.user.upsert({
    where: { email: "doctor@makeaware.com" },
    update: {},
    create: {
      email: "doctor@makeaware.com",
      password: clinicianPassword,
      fullName: "Dr. Kofi Mensah",
      role: "CLINICIAN",
    },
  });
  console.log("✅ Clinician created:", clinician.email);

  // Create sample patients
  const patients = [
    {
      uniqueCode: "PT-001-ABC",
      fullName: "Kwame Asante",
      dateOfBirth: "1985-03-15",
      gender: "MALE" as const,
      phone: "+233201234567",
      artStartDate: "2022-01-10",
      currentRegimen: "TDF/3TC/DTG",
      artStatus: "ACTIVE" as const,
      createdById: clerk.id,
    },
    {
      uniqueCode: "PT-002-DEF",
      fullName: "Ama Serwaa",
      dateOfBirth: "1990-07-22",
      gender: "FEMALE" as const,
      phone: "+233209876543",
      artStartDate: "2021-06-05",
      currentRegimen: "TDF/3TC/EFV",
      artStatus: "ACTIVE" as const,
      createdById: clerk.id,
    },
  ];

  for (const patientData of patients) {
    const patient = await prisma.patient.upsert({
      where: { uniqueCode: patientData.uniqueCode },
      update: {},
      create: patientData,
    });
    console.log("✅ Patient created:", patient.fullName);

    // Create sample appointment
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    await prisma.appointment.create({
      data: {
        patientId: patient.id,
        type: "DRUG_PICKUP",
        scheduledDate: tomorrow.toISOString().split("T")[0],
        status: "SCHEDULED",
      },
    });
  }

  console.log("🎉 Seeding complete!");
}

main()
  .catch((e) => {
    console.error("❌ Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
