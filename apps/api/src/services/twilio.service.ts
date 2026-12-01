import twilio from "twilio";
import { GuardianAlertInput, GuardianAlertVerdict } from "@qraksha/shared";

import { getTwilioConfig, TwilioConfig } from "../config/twilio.js";
import { AppError } from "../middleware/error.middleware.js";
import { logger } from "../middleware/logger.middleware.js";

export interface SendAppointmentReminderResult {
  messageSid: string;
  status: string;
}

export interface SendGuardianAlertResult {
  messageSid: string;
  status: string;
  body: string;
}

export interface TwilioClientLike {
  messages: {
    create(
      params:
        | {
            from: string;
            to: string;
            contentSid: string;
            contentVariables: string;
          }
        | {
            from: string;
            to: string;
            body: string;
          },
    ): Promise<{ sid: string; status: string }>;
  };
}

export function formatGuardianAlertBody(
  shopName: string | undefined,
  verdict: GuardianAlertVerdict,
  reason?: string,
): string {
  const shop = shopName?.trim() || "Unknown Merchant";

  switch (verdict) {
    case "VERIFIED":
      return `QRaksha Guardian Alert: Paying at "${shop}". Status: VERIFIED QR — this merchant sticker is registered and verified at its physical storefront.`;
    case "RECENTLY_REGISTERED":
      return `QRaksha Guardian Alert: Paying at "${shop}". Status: TRUST BUILDING QR — this merchant recently registered with QRaksha and is still building verification history.`;
    case "WARNING": {
      const reasonSuffix =
        reason && reason !== "OK" ? ` (${reason.replace(/_/g, " ").toLowerCase()})` : "";
      return `QRaksha Guardian Alert: WARNING at "${shop}"! Status: UNSAFE / SUSPICIOUS QR${reasonSuffix} — this sticker may be swapped, cloned, or relocated. Please advise them NOT to pay.`;
    }
    case "UNVERIFIED":
    default:
      return `QRaksha Guardian Alert: Paying at "${shop}". Status: UNVERIFIED QR — this QR sticker is not yet registered with QRaksha. Ask them to confirm the shop name before paying.`;
  }
}

interface TwilioErrorShape {
  code?: number | string;
  status?: number;
  message?: string;
}

const INVALID_CONTENT_SID_CODES = new Set([20404, 63027, 63019, 21656]);
const SANDBOX_OR_WINDOW_CODES = new Set([63015, 63016, 63007]);

function mapTwilioError(err: unknown): AppError {
  const twilioErr = (err ?? {}) as TwilioErrorShape;
  const numericCode =
    typeof twilioErr.code === "string" ? Number.parseInt(twilioErr.code, 10) : twilioErr.code;
  const rawMessage = typeof twilioErr.message === "string" ? twilioErr.message : "";

  if (numericCode === 21211) {
    return new AppError(
      "The recipient phone number is invalid. Please provide a valid WhatsApp-enabled E.164 phone number.",
      400,
      "INVALID_PHONE_NUMBER",
    );
  }

  if (numericCode === 20003) {
    return new AppError(
      "WhatsApp messaging service authentication failed. Please verify server credentials.",
      502,
      "TWILIO_AUTH_ERROR",
    );
  }

  if (numericCode !== undefined && SANDBOX_OR_WINDOW_CODES.has(numericCode)) {
    return new AppError(
      "Recipient cannot receive this WhatsApp message. Ensure they have joined the Twilio WhatsApp sandbox or are within the allowed messaging window.",
      422,
      "WHATSAPP_RECIPIENT_UNREACHABLE",
    );
  }

  if (
    (numericCode !== undefined && INVALID_CONTENT_SID_CODES.has(numericCode)) ||
    /content\s*sid|content\s*template/i.test(rawMessage)
  ) {
    return new AppError(
      "The configured WhatsApp message template (ContentSid) is invalid or could not be found.",
      422,
      "INVALID_CONTENT_SID",
    );
  }

  if (numericCode === 20429 || twilioErr.status === 429) {
    return new AppError(
      "WhatsApp messaging rate limit exceeded. Please try again shortly.",
      429,
      "RATE_LIMITED",
    );
  }

  return new AppError(
    "Failed to send WhatsApp message via messaging provider. Please try again later.",
    502,
    "TWILIO_ERROR",
  );
}

class TwilioService {
  private client: TwilioClientLike | null = null;
  private cachedAccountSid: string | null = null;

  /**
   * Returns a cached Twilio SDK client configured from environment variables.
   */
  getClient(config: TwilioConfig = getTwilioConfig()): TwilioClientLike {
    if (!this.client || this.cachedAccountSid !== config.accountSid) {
      this.client = twilio(config.accountSid, config.authToken);
      this.cachedAccountSid = config.accountSid;
    }
    return this.client;
  }

  /**
   * Resets the cached client instance (intended for unit tests).
   */
  resetClient(): void {
    this.client = null;
    this.cachedAccountSid = null;
  }

  /**
   * Sends an Appointment Reminder WhatsApp template message via Twilio.
   * Prefixes the validated E.164 recipient number with "whatsapp:".
   */
  async sendAppointmentReminder(
    to: string,
    date: string,
    time: string,
    correlationId?: string,
  ): Promise<SendAppointmentReminderResult> {
    const config = getTwilioConfig();
    const client = this.getClient(config);

    const whatsappTo = to.startsWith("whatsapp:") ? to : `whatsapp:${to}`;
    const contentVariables = JSON.stringify({ "1": date, "2": time });

    try {
      const message = await client.messages.create({
        from: config.whatsappFrom,
        to: whatsappTo,
        contentSid: config.contentSidAppointmentReminder,
        contentVariables,
      });

      logger.info("Twilio WhatsApp appointment reminder sent", correlationId, {
        type: "twilio_whatsapp_sent",
        messageSid: message.sid,
        status: message.status,
      });

      return {
        messageSid: message.sid,
        status: message.status,
      };
    } catch (err) {
      const twilioErr = (err ?? {}) as TwilioErrorShape;
      logger.error("Twilio WhatsApp appointment reminder failed", correlationId, {
        type: "twilio_whatsapp_error",
        twilioErrorCode: twilioErr.code ?? "UNKNOWN",
        twilioStatus: twilioErr.status,
      });
      throw mapTwilioError(err);
    }
  }

  /**
   * Sends a QRaksha Guardian WhatsApp alert with the scanned shop name
   * and QR trust status (VERIFIED, TRUST BUILDING, UNVERIFIED, or WARNING).
   */
  async sendGuardianAlert(
    input: GuardianAlertInput,
    correlationId?: string,
  ): Promise<SendGuardianAlertResult> {
    const config = getTwilioConfig();
    const client = this.getClient(config);

    const whatsappTo = input.to.startsWith("whatsapp:") ? input.to : `whatsapp:${input.to}`;
    const body = formatGuardianAlertBody(input.shopName, input.verdict, input.reason);

    try {
      const message = await client.messages.create({
        from: config.whatsappFrom,
        to: whatsappTo,
        body,
      });

      logger.info("Twilio WhatsApp guardian alert sent", correlationId, {
        type: "twilio_whatsapp_guardian_sent",
        messageSid: message.sid,
        status: message.status,
        verdict: input.verdict,
      });

      return {
        messageSid: message.sid,
        status: message.status,
        body,
      };
    } catch (err) {
      const twilioErr = (err ?? {}) as TwilioErrorShape;
      logger.error("Twilio WhatsApp guardian alert failed", correlationId, {
        type: "twilio_whatsapp_guardian_error",
        twilioErrorCode: twilioErr.code ?? "UNKNOWN",
        twilioStatus: twilioErr.status,
      });
      throw mapTwilioError(err);
    }
  }

  /**
   * Validates an incoming Twilio webhook request using X-Twilio-Signature.
   */
  verifyWebhookSignature(signature: string, url: string, params: Record<string, string>): boolean {
    const config = getTwilioConfig();
    return twilio.validateRequest(config.authToken, signature, url, params);
  }
}

export const twilioService = new TwilioService();
export { mapTwilioError };
