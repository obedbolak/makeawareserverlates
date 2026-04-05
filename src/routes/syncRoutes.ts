// src/routes/syncRoutes.ts (create new file)

import { Router } from "express";
import { syncController } from "../controllers/syncController";
import { authenticate } from "../middleware/auth";

const router = Router();

// All sync routes require authentication
router.use(authenticate);

router.get("/changes", syncController.getChanges);
router.post("/push", syncController.pushChanges);
router.post("/", syncController.performSync);

export default router;
