import express, { Router } from "express";

import { handleTwilioWhatsappStatusWebhook } from "../controllers/notification.controller.js";

export const webhooksRouter = Router();

/**
 * POST /api/webhooks/twilio/whatsapp-status
 * Auth: public webhook endpoint authenticated via X-Twilio-Signature HMAC validation
 */
webhooksRouter.post(
  "/twilio/whatsapp-status",
  express.urlencoded({ extended: false }),
  handleTwilioWhatsappStatusWebhook,
);
