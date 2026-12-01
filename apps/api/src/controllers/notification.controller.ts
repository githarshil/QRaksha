import { Request, Response, NextFunction } from "express";
import { AppointmentReminderInput, GuardianAlertInput } from "@qraksha/shared";

import { twilioService } from "../services/twilio.service.js";
import { ForbiddenError } from "../middleware/error.middleware.js";
import { logger } from "../middleware/logger.middleware.js";

/**
 * POST /api/notifications/whatsapp/appointment-reminder
 * Sends a WhatsApp Appointment Reminder template message via Twilio.
 */
export async function sendAppointmentReminderHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { to, date, time } = req.body as AppointmentReminderInput;
    const result = await twilioService.sendAppointmentReminder(to, date, time, req.correlationId);

    res.status(200).json({
      success: true,
      messageSid: result.messageSid,
      status: result.status,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/notifications/whatsapp/guardian-alert
 * Sends a QRaksha Guardian WhatsApp alert with the scanned shop name and QR trust status.
 */
export async function sendGuardianAlertHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = req.body as GuardianAlertInput;
    const result = await twilioService.sendGuardianAlert(input, req.correlationId);

    res.status(200).json({
      success: true,
      messageSid: result.messageSid,
      status: result.status,
      body: result.body,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Reconstructs the public request URL as seen by Twilio for signature validation,
 * accounting for reverse proxies (X-Forwarded-Proto / X-Forwarded-Host).
 */
function resolveWebhookUrl(req: Request): string {
  const forwardedProto = req.headers["x-forwarded-proto"];
  const protocol =
    typeof forwardedProto === "string" ? forwardedProto.split(",")[0].trim() : req.protocol;
  const forwardedHost = req.headers["x-forwarded-host"];
  const host =
    typeof forwardedHost === "string" ? forwardedHost.split(",")[0].trim() : req.get("host") || "";
  return `${protocol}://${host}${req.originalUrl}`;
}

/**
 * POST /api/webhooks/twilio/whatsapp-status
 * Receives Twilio WhatsApp delivery status callbacks (queued, sent, delivered, read, failed).
 * Validates X-Twilio-Signature and logs the status update (no appointment model exists to persist).
 */
export function handleTwilioWhatsappStatusWebhook(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  try {
    const signature = req.header("x-twilio-signature");
    if (!signature) {
      throw new ForbiddenError("Missing Twilio webhook signature");
    }

    const params: Record<string, string> = {};
    if (req.body && typeof req.body === "object") {
      for (const [key, value] of Object.entries(req.body as Record<string, unknown>)) {
        if (typeof value === "string") {
          params[key] = value;
        }
      }
    }

    const url = resolveWebhookUrl(req);
    const isValid = twilioService.verifyWebhookSignature(signature, url, params);
    if (!isValid) {
      throw new ForbiddenError("Invalid Twilio webhook signature");
    }

    const messageSid = params.MessageSid || params.SmsSid || "unknown";
    const messageStatus = params.MessageStatus || params.SmsStatus || "unknown";
    const errorCode = params.ErrorCode;

    if (messageStatus === "failed" || messageStatus === "undelivered" || errorCode) {
      logger.warn("Twilio WhatsApp status callback reported delivery failure", req.correlationId, {
        type: "twilio_whatsapp_status",
        messageSid,
        status: messageStatus,
        errorCode: errorCode || undefined,
      });
    } else {
      logger.info("Twilio WhatsApp status callback received", req.correlationId, {
        type: "twilio_whatsapp_status",
        messageSid,
        status: messageStatus,
      });
    }

    res.status(200).json({ received: true });
  } catch (err) {
    next(err);
  }
}
