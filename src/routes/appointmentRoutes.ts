import { Router } from "express";
import { appointmentController } from "../controllers/appointmentController.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  createAppointmentSchema,
  updateAppointmentSchema,
} from "../utils/validators.js";

const router = Router();

router.use(authenticate);

// Special routes (before :id)
router.get("/stats", appointmentController.getStats);
router.get("/upcoming", appointmentController.getUpcoming);
router.get("/today", appointmentController.getToday);
router.get("/needs-reminder", appointmentController.getNeedingReminder);

// Patient's own appointments
router.get("/my", appointmentController.getMyAppointments);

// CRUD
router.get("/", appointmentController.getAll);
router.get("/:id", appointmentController.getById);

router.post(
  "/",
  authorize("ADMIN", "CLINICIAN", "DATA_CLERK"),
  validate(createAppointmentSchema),
  appointmentController.create,
);

router.put(
  "/:id",
  authorize("ADMIN", "CLINICIAN", "DATA_CLERK"),
  validate(updateAppointmentSchema),
  appointmentController.update,
);

router.delete(
  "/:id",
  authorize("ADMIN", "CLINICIAN"),
  appointmentController.delete,
);

export default router;
