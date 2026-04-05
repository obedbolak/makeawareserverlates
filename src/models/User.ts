import { User as PrismaUser, Role } from "@prisma/client";

// Safe user type (without password)
export type SafeUser = Omit<PrismaUser, "password">;

export interface UserSession {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

export interface CreateUserInput {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role?: Role;
  artNumber?: string;
  dateOfBirth?: string;
}

export interface UpdateUserInput {
  fullName?: string;
  phone?: string;
}

// Remove password from user object
export function sanitizeUser(user: PrismaUser): SafeUser {
  const { password, ...safeUser } = user;
  return safeUser;
}

// Format user for API response
export function formatUserResponse(user: PrismaUser) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role.toLowerCase(),
    phone: user.phone,
    artNumber: user.artNumber,
    dateOfBirth: user.dateOfBirth,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

// Check user role
export function hasRole(user: SafeUser, roles: Role | Role[]): boolean {
  const roleArray = Array.isArray(roles) ? roles : [roles];
  return roleArray.includes(user.role);
}

// Check if user is staff (not patient)
export function isStaff(user: SafeUser): boolean {
  return hasRole(user, ["ADMIN", "CLINICIAN", "DATA_CLERK"]);
}
