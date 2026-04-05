import { Router } from "express";
import { patientController } from "../controllers/patientController.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  createPatientSchema,
  updatePatientSchema,
} from "../utils/validators.js";

const router = Router();

// All routes require authentication
router.use(authenticate);

// Stats (must be before :id route)
router.get("/stats", patientController.getStats);

// CRUD
router.get("/", patientController.getAll);
router.get("/:id", patientController.getById);

// Create/Update/Delete require specific roles
router.post(
  "/",
  authorize("ADMIN", "CLINICIAN", "DATA_CLERK"),
  validate(createPatientSchema),
  patientController.create,
);

router.put(
  "/:id",
  authorize("ADMIN", "CLINICIAN", "DATA_CLERK"),
  validate(updatePatientSchema),
  patientController.update,
);

router.delete("/:id", authorize("ADMIN"), patientController.delete);

export default router;
