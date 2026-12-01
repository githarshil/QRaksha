import { Router } from "express";
import { AppointmentReminderSchema, GuardianAlertSchema } from "@qraksha/shared";

import { requireAuth } from "../middleware/auth.middleware.js";
import { validateBody } from "../middleware/validate.middleware.js";
import {
  sendAppointmentReminderHandler,
  sendGuardianAlertHandler,
} from "../controllers/notification.controller.js";

export const notificationsRouter = Router();

/**
 * POST /api/notifications/whatsapp/appointment-reminder
 * Auth: authenticated user (merchant or admin via requireAuth)
 */
notificationsRouter.post(
  "/whatsapp/appointment-reminder",
  requireAuth,
  validateBody(AppointmentReminderSchema),
  sendAppointmentReminderHandler,
);

/**
 * POST /api/notifications/whatsapp/guardian-alert
 * Auth: authenticated user (merchant or admin via requireAuth)
 */
notificationsRouter.post(
  "/whatsapp/guardian-alert",
  requireAuth,
  validateBody(GuardianAlertSchema),
  sendGuardianAlertHandler,
);
