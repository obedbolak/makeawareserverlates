import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";
import { JwtPayload } from "../types/index.js";
import { RegisterInput } from "../utils/validators.js";
import { generateUniqueCode } from "../utils/helpers.js";

const SALT_ROUNDS = 12;

export const authService = {
  async register(data: RegisterInput) {
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email: data.email?.toLowerCase() },
          { phone: data.phone },
        ].filter(Boolean),
      },
    });

    if (existingUser) {
      throw new AppError("Email or phone already registered", 400);
    }

    const hashedPassword = await bcrypt.hash(data.password, SALT_ROUNDS);

    // Use transaction for patients to create both records atomically
    if (data.role === "PATIENT") {
      const artNumber = generateUniqueCode("ART");
      const uniqueCode = generateUniqueCode("PT");

      const result = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email:
              data.email?.toLowerCase() || `user_${data.phone}@makeaware.local`,
            password: hashedPassword,
            fullName: data.fullName,
            phone: data.phone,
            role: "PATIENT",
            artNumber,
            dateOfBirth: data.dateOfBirth,
          },
          select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
            phone: true,
            artNumber: true,
            dateOfBirth: true,
            createdAt: true,
          },
        });

        // Create linked Patient clinical record
        await tx.patient.create({
          data: {
            uniqueCode, // patient record code (PT-xxx)
            fullName: data.fullName,
            dateOfBirth: data.dateOfBirth || "",
            gender: (data.gender?.toUpperCase() || "OTHER") as any,
            phone: data.phone || "",
            artStartDate: data.artStartDate || "", // ← fallback to empty string
            currentRegimen: data.currentRegimen || "", // ← fallback to empty string
          },
        });

        // Link user artNumber to patient uniqueCode so getForPatientUser works
        await tx.user.update({
          where: { id: user.id },
          data: { artNumber: uniqueCode }, // artNumber must match patient uniqueCode
        });

        return user;
      });

      return { ...result, artNumber: uniqueCode };
    }

    // Non-patient roles — just create user
    const user = await prisma.user.create({
      data: {
        email:
          data.email?.toLowerCase() || `user_${data.phone}@makeaware.local`,
        password: hashedPassword,
        fullName: data.fullName,
        phone: data.phone,
        role: data.role,
        dateOfBirth: data.dateOfBirth,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        phone: true,
        artNumber: true,
        dateOfBirth: true,
        createdAt: true,
      },
    });

    return user;
  },
  /**
   * Login with email OR phone number
   */
  async login(identifier: string, password: string) {
    // Determine if identifier is email or phone
    const isEmail = identifier.includes("@");

    // Find user by email or phone
    const user = await prisma.user.findFirst({
      where: isEmail
        ? { email: identifier.toLowerCase() }
        : { phone: identifier },
    });

    if (!user) {
      throw new AppError("Invalid credentials", 401);
    }

    if (!user.isActive) {
      throw new AppError("Account is deactivated", 401);
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password);

    if (!isValidPassword) {
      throw new AppError("Invalid credentials", 401);
    }

    // Generate tokens
    const tokens = await this.generateTokens(user.id, user.email, user.role);

    // Update last login
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    let patientData: any = {};

    if (user.role === "PATIENT" && user.artNumber) {
      const patient = await prisma.patient.findUnique({
        where: { uniqueCode: user.artNumber },
        select: {
          uniqueCode: true,
          artStartDate: true,
          currentRegimen: true,
          treatmentLine: true,
          artStatus: true,
          address: true,
          alternatePhone: true,
          dateOfBirth: true,
          gender: true,
        },
      });

      if (patient) {
        patientData = {
          uniqueCode: patient.uniqueCode,
          artStartDate: patient.artStartDate,
          currentRegimen: patient.currentRegimen,
          treatmentLine: patient.treatmentLine.toLowerCase(),
          artStatus: patient.artStatus.toLowerCase(),
          address: patient.address ?? undefined,
          alternatePhone: patient.alternatePhone ?? undefined,
          dateOfBirth: user.dateOfBirth || patient.dateOfBirth,
          gender: patient.gender.toLowerCase(),
        };
      }
    }

    return {
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role.toLowerCase(),
        phone: user.phone,
        artNumber: user.artNumber,
        dateOfBirth: user.dateOfBirth,
        ...patientData,
      },
    };
  },
  async generateTokens(userId: string, email: string, role: string) {
    const payload: JwtPayload = { userId, email, role: role as any };

    const accessToken = jwt.sign(payload, env.JWT_SECRET, {
      expiresIn: env.JWT_EXPIRES_IN,
    } as jwt.SignOptions);

    const refreshToken = jwt.sign({ userId }, env.JWT_REFRESH_SECRET, {
      expiresIn: env.JWT_REFRESH_EXPIRES_IN,
    } as jwt.SignOptions);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await prisma.refreshToken.create({
      data: {
        token: refreshToken,
        userId,
        expiresAt,
      },
    });

    return { accessToken, refreshToken };
  },

  async refreshToken(token: string) {
    // Verify refresh token
    let decoded: { userId: string };
    try {
      decoded = jwt.verify(token, env.JWT_REFRESH_SECRET) as { userId: string };
    } catch {
      throw new AppError("Invalid refresh token", 401);
    }

    // Check if token exists in database
    const storedToken = await prisma.refreshToken.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!storedToken) {
      throw new AppError("Refresh token not found", 401);
    }

    if (storedToken.expiresAt < new Date()) {
      // Delete expired token
      await prisma.refreshToken.delete({ where: { id: storedToken.id } });
      throw new AppError("Refresh token expired", 401);
    }

    if (!storedToken.user.isActive) {
      throw new AppError("User account is deactivated", 401);
    }

    // Delete old refresh token
    await prisma.refreshToken.delete({ where: { id: storedToken.id } });

    // Generate new tokens
    const tokens = await this.generateTokens(
      storedToken.user.id,
      storedToken.user.email,
      storedToken.user.role,
    );

    return {
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  },

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      // Delete specific refresh token
      await prisma.refreshToken.deleteMany({
        where: { token: refreshToken },
      });
    } else {
      // Delete all refresh tokens for user
      await prisma.refreshToken.deleteMany({
        where: { userId },
      });
    }
  },

  async getProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        phone: true,
        artNumber: true,
        dateOfBirth: true,
        createdAt: true,
        lastLoginAt: true,
      },
    });

    if (!user) {
      throw new AppError("User not found", 404);
    }

    const profile: any = {
      ...user,
      role: user.role.toLowerCase(),
    };

    if (user.role === "PATIENT" && user.artNumber) {
      const patient = await prisma.patient.findUnique({
        where: { uniqueCode: user.artNumber },
        select: {
          uniqueCode: true,
          artStartDate: true,
          currentRegimen: true,
          treatmentLine: true,
          artStatus: true,
          address: true,
          alternatePhone: true,
          dateOfBirth: true,
          gender: true,
        },
      });

      if (patient) {
        profile.uniqueCode = patient.uniqueCode;
        profile.artStartDate = patient.artStartDate;
        profile.currentRegimen = patient.currentRegimen;
        profile.treatmentLine = patient.treatmentLine.toLowerCase();
        profile.artStatus = patient.artStatus.toLowerCase();
        profile.address = patient.address ?? undefined;
        profile.alternatePhone = patient.alternatePhone ?? undefined;
        profile.dateOfBirth = profile.dateOfBirth || patient.dateOfBirth;
        profile.gender = patient.gender.toLowerCase();
      }
    }

    return profile;
  },

  async updateProfile(
    userId: string,
    updates: { fullName?: string; phone?: string },
  ) {
    const user = await prisma.user.update({
      where: { id: userId },
      data: updates,
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        phone: true,
        artNumber: true,
        dateOfBirth: true,
      },
    });

    return {
      ...user,
      role: user.role.toLowerCase(),
    };
  },

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new AppError("User not found", 404);
    }

    const isValid = await bcrypt.compare(currentPassword, user.password);
    if (!isValid) {
      throw new AppError("Current password is incorrect", 400);
    }

    const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);

    await prisma.user.update({
      where: { id: userId },
      data: { password: hashedPassword },
    });

    // Invalidate all refresh tokens
    await prisma.refreshToken.deleteMany({
      where: { userId },
    });

    return { message: "Password changed successfully" };
  },

  async forgotPassword(email: string) {
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    // Don't reveal if user exists
    if (!user) {
      return { message: "If the email exists, a reset link has been sent" };
    }

    // TODO: Implement password reset email
    // For now, just return success message
    return { message: "If the email exists, a reset link has been sent" };
  },
};
