import { Router } from "express";
import { reminderController } from "../controllers/reminderController.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { smsLimiter } from "../middleware/rateLimiter.js";
import { createReminderSchema } from "../utils/validators.js";

const router = Router();

router.use(authenticate);

// Stats
router.get("/stats", reminderController.getStats);

// History
router.get("/history", reminderController.getHistory);

// List
router.get("/", reminderController.getAll);

// Send (with rate limiting)
router.post(
  "/send",
  authorize("ADMIN", "CLINICIAN", "DATA_CLERK"),
  smsLimiter,
  validate(createReminderSchema),
  reminderController.send,
);

// Bulk send
router.post(
  "/send/bulk",
  authorize("ADMIN", "CLINICIAN", "DATA_CLERK"),
  smsLimiter,
  reminderController.sendBulk,
);

// Retry
router.post(
  "/send/:id/retry",
  authorize("ADMIN", "CLINICIAN", "DATA_CLERK"),
  smsLimiter,
  reminderController.retry,
);

export default router;
