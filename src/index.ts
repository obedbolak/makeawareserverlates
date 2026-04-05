//src/index.ts
import express from "express";
import { createServer } from "http";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";

import { env, isDev } from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { initializeSocket } from "./config/socket.js";
import routes from "./routes/index.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { generalLimiter } from "./middleware/rateLimiter.js";
import { logger } from "./utils/logger.js";

async function bootstrap() {
  // Create Express app
  const app = express();
  const httpServer = createServer(app);

  // Connect to database
  await connectDatabase();

  // Initialize Socket.io
  initializeSocket(httpServer);

  // Security middleware
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(","),
      credentials: true,
    }),
  );

  // Rate limiting
  app.use(generalLimiter);

  // Request parsing
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true }));

  // Logging
  if (isDev) {
    app.use(morgan("dev"));
  } else {
    app.use(morgan("combined"));
  }

  // API routes
  app.use("/api", routes);

  // Error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  // Start server
  httpServer.listen(env.PORT, () => {
    logger.info(`🚀 Server running on http://${env.HOST}:${env.PORT}`);
    logger.info(`📡 Socket.io ready`);
    logger.info(`🌍 Environment: ${env.NODE_ENV}`);
  });

  // Graceful shutdown
  const shutdown = async () => {
    logger.info("Shutting down...");
    await disconnectDatabase();
    httpServer.close(() => {
      logger.info("Server closed");
      process.exit(0);
    });
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

bootstrap().catch((error) => {
  logger.error("Failed to start server:", error);
  process.exit(1);
});
