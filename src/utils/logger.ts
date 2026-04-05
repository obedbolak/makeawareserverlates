import winston from "winston";
import { env, isDev } from "../config/env.js";

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
  winston.format.errors({ stack: true }),
  isDev
    ? winston.format.combine(winston.format.colorize(), winston.format.simple())
    : winston.format.json(),
);

export const logger = winston.createLogger({
  level: isDev ? "debug" : "info",
  format: logFormat,
  transports: [
    new winston.transports.Console(),
    // Add file transport for production
    ...(isDev
      ? []
      : [
          new winston.transports.File({
            filename: "logs/error.log",
            level: "error",
          }),
          new winston.transports.File({ filename: "logs/combined.log" }),
        ]),
  ],
});
