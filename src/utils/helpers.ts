import { Response } from "express";
import { ApiResponse, PaginationParams } from "../types/index.js";

// ============ CUSTOM ERROR CLASS ============
export class AppError extends Error {
  constructor(
    public message: string,
    public statusCode: number = 400,
    public isOperational: boolean = true,
  ) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

// Generate unique patient code
export function generateUniqueCode(prefix: string = "PT"): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${timestamp}-${random}`;
}

// Parse pagination from query params
export function parsePagination(query: any): PaginationParams {
  const page = Math.max(1, parseInt(query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit) || 20));
  const skip = (page - 1) * limit;

  return { page, limit, skip };
}

// Standard API response
export function sendResponse<T>(
  res: Response,
  statusCode: number,
  data: ApiResponse<T>,
): Response {
  return res.status(statusCode).json(data);
}

// Success response
export function sendSuccess<T>(
  res: Response,
  data: T,
  message?: string,
  statusCode: number = 200,
): Response {
  return sendResponse(res, statusCode, {
    success: true,
    message,
    data,
  });
}

// Error response
export function sendError(
  res: Response,
  message: string,
  statusCode: number = 400,
): Response {
  return sendResponse(res, statusCode, {
    success: false,
    error: message,
  });
}

// Format date to ISO string (YYYY-MM-DD)
export function formatDate(date: Date | string): string {
  const d = new Date(date);
  return d.toISOString().split("T")[0];
}

// Check if date is in the past
export function isPastDate(date: string): boolean {
  return new Date(date) < new Date(formatDate(new Date()));
}

// Get days until date
export function daysUntil(date: string): number {
  const target = new Date(date);
  const today = new Date(formatDate(new Date()));
  const diff = target.getTime() - today.getTime();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

// Mask phone number for privacy
export function maskPhone(phone: string): string {
  if (phone.length < 6) return phone;
  return phone.slice(0, 3) + "****" + phone.slice(-3);
}

// Convert enum to client format
export function formatEnumValue(value: string): string {
  return value.toLowerCase().replace(/_/g, "_");
}

// Convert client format to enum
export function parseEnumValue(value: string): string {
  return value.toUpperCase().replace(/-/g, "_");
}
