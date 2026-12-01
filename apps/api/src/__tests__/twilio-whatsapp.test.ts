import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import request from "supertest";

const { mockMessagesCreate, mockValidateRequest, mockTwilioFactory } = vi.hoisted(() => {
  const createFn = vi.fn();
  const validateFn = vi.fn();
  const factoryFn = Object.assign(
    vi.fn(() => ({
      messages: {
        create: createFn,
      },
    })),
    {
      validateRequest: validateFn,
    },
  );
  return {
    mockMessagesCreate: createFn,
    mockValidateRequest: validateFn,
    mockTwilioFactory: factoryFn,
  };
});

vi.mock("twilio", () => ({
  default: mockTwilioFactory,
}));

import { app } from "../app.js";
import { loadTwilioConfig, resetTwilioConfigCache } from "../config/twilio.js";
import { twilioService } from "../services/twilio.service.js";
import { logger } from "../middleware/logger.middleware.js";

const TEST_ENV = {
  TWILIO_ACCOUNT_SID: "AC_TEST_ACCOUNT_SID_MOCK",
  TWILIO_AUTH_TOKEN: "test-auth-token-mock-value",
  TWILIO_WHATSAPP_FROM: "whatsapp:+14155238886",
  TWILIO_CONTENT_SID_APPOINTMENT_REMINDER: "HX_TEST_CONTENT_SID_MOCK",
};

describe("Twilio WhatsApp Appointment Reminder", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetTwilioConfigCache();
    twilioService.resetClient();

    process.env.TWILIO_ACCOUNT_SID = TEST_ENV.TWILIO_ACCOUNT_SID;
    process.env.TWILIO_AUTH_TOKEN = TEST_ENV.TWILIO_AUTH_TOKEN;
    process.env.TWILIO_WHATSAPP_FROM = TEST_ENV.TWILIO_WHATSAPP_FROM;
    process.env.TWILIO_CONTENT_SID_APPOINTMENT_REMINDER =
      TEST_ENV.TWILIO_CONTENT_SID_APPOINTMENT_REMINDER;
    delete process.env.ADMIN_BYPASS;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetTwilioConfigCache();
    twilioService.resetClient();
  });

  describe("loadTwilioConfig", () => {
    it("loads all required environment variables when present", () => {
      const config = loadTwilioConfig();
      expect(config).toEqual({
        accountSid: TEST_ENV.TWILIO_ACCOUNT_SID,
        authToken: TEST_ENV.TWILIO_AUTH_TOKEN,
        whatsappFrom: TEST_ENV.TWILIO_WHATSAPP_FROM,
        contentSidAppointmentReminder: TEST_ENV.TWILIO_CONTENT_SID_APPOINTMENT_REMINDER,
      });
    });

    it("throws a clear fail-fast error listing missing variables", () => {
      expect(() =>
        loadTwilioConfig({
          TWILIO_ACCOUNT_SID: TEST_ENV.TWILIO_ACCOUNT_SID,
        }),
      ).toThrowError(
        /Missing required Twilio environment variable\(s\): TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM, TWILIO_CONTENT_SID_APPOINTMENT_REMINDER/,
      );
    });
  });

  describe("twilioService unit tests", () => {
    it("sends a template message with whatsapp: prefix and serialized ContentVariables", async () => {
      mockMessagesCreate.mockResolvedValueOnce({
        sid: "SM1234567890abcdef1234567890abcdef",
        status: "queued",
      });

      const result = await twilioService.sendAppointmentReminder(
        "+919876543210",
        "12/1",
        "3pm",
        "corr-test-1",
      );

      expect(mockTwilioFactory).toHaveBeenCalledWith(
        TEST_ENV.TWILIO_ACCOUNT_SID,
        TEST_ENV.TWILIO_AUTH_TOKEN,
      );
      expect(mockMessagesCreate).toHaveBeenCalledWith({
        from: TEST_ENV.TWILIO_WHATSAPP_FROM,
        to: "whatsapp:+919876543210",
        contentSid: TEST_ENV.TWILIO_CONTENT_SID_APPOINTMENT_REMINDER,
        contentVariables: JSON.stringify({ "1": "12/1", "2": "3pm" }),
      });
      expect(result).toEqual({
        messageSid: "SM1234567890abcdef1234567890abcdef",
        status: "queued",
      });
    });

    it("validates webhook signatures via twilio.validateRequest", () => {
      mockValidateRequest.mockReturnValueOnce(true);

      const isValid = twilioService.verifyWebhookSignature(
        "sig-123",
        "https://api.example.com/api/webhooks/twilio/whatsapp-status",
        { MessageSid: "SM123", MessageStatus: "delivered" },
      );

      expect(isValid).toBe(true);
      expect(mockValidateRequest).toHaveBeenCalledWith(
        TEST_ENV.TWILIO_AUTH_TOKEN,
        "sig-123",
        "https://api.example.com/api/webhooks/twilio/whatsapp-status",
        { MessageSid: "SM123", MessageStatus: "delivered" },
      );
    });
  });

  describe("POST /api/notifications/whatsapp/appointment-reminder", () => {
    const endpoint = "/api/notifications/whatsapp/appointment-reminder";
    const authHeader = "Bearer mock-merchant-token";

    it("returns 401 when unauthenticated", async () => {
      const res = await request(app).post(endpoint).send({
        to: "+919876543210",
        date: "12/1",
        time: "3pm",
      });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
      expect(mockMessagesCreate).not.toHaveBeenCalled();
    });

    it("returns 200 with { success: true, messageSid, status } on success", async () => {
      mockMessagesCreate.mockResolvedValueOnce({
        sid: "SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        status: "queued",
      });

      const res = await request(app).post(endpoint).set("Authorization", authHeader).send({
        to: "+919876543210",
        date: "12/1",
        time: "3pm",
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        messageSid: "SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        status: "queued",
      });
    });

    it("returns 400 with field details when `to` is not E.164", async () => {
      const res = await request(app).post(endpoint).set("Authorization", authHeader).send({
        to: "whatsapp:+919876543210",
        date: "12/1",
        time: "3pm",
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: "to" })]),
      );
      expect(mockMessagesCreate).not.toHaveBeenCalled();
    });

    it("returns 400 with field details when date or time is empty or too long", async () => {
      const res = await request(app)
        .post(endpoint)
        .set("Authorization", authHeader)
        .send({
          to: "+919876543210",
          date: "   ",
          time: "x".repeat(51),
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: "date" }),
          expect.objectContaining({ field: "time" }),
        ]),
      );
      expect(mockMessagesCreate).not.toHaveBeenCalled();
    });

    const mappedErrorCases: Array<{
      name: string;
      twilioError: { code?: number; status?: number; message: string };
      expectedStatus: number;
      expectedCode: string;
    }> = [
      {
        name: "invalid phone number (21211)",
        twilioError: { code: 21211, status: 400, message: "The 'To' number is not valid." },
        expectedStatus: 400,
        expectedCode: "INVALID_PHONE_NUMBER",
      },
      {
        name: "authentication failure (20003)",
        twilioError: {
          code: 20003,
          status: 401,
          message: `Authenticate failed with token ${TEST_ENV.TWILIO_AUTH_TOKEN}`,
        },
        expectedStatus: 502,
        expectedCode: "TWILIO_AUTH_ERROR",
      },
      {
        name: "recipient not joined sandbox (63015)",
        twilioError: {
          code: 63015,
          status: 400,
          message: "Channel Sandbox can only send to joined numbers",
        },
        expectedStatus: 422,
        expectedCode: "WHATSAPP_RECIPIENT_UNREACHABLE",
      },
      {
        name: "outside allowed messaging window (63016)",
        twilioError: {
          code: 63016,
          status: 400,
          message: "Failed to send freeform message outside window",
        },
        expectedStatus: 422,
        expectedCode: "WHATSAPP_RECIPIENT_UNREACHABLE",
      },
      {
        name: "channel not found (63007)",
        twilioError: {
          code: 63007,
          status: 400,
          message: "Twilio could not find a Channel with the specified From address",
        },
        expectedStatus: 422,
        expectedCode: "WHATSAPP_RECIPIENT_UNREACHABLE",
      },
      {
        name: "invalid/unknown ContentSid (20404)",
        twilioError: {
          code: 20404,
          status: 404,
          message: "The requested ContentSid resource was not found",
        },
        expectedStatus: 422,
        expectedCode: "INVALID_CONTENT_SID",
      },
      {
        name: "invalid ContentSid template error (63027)",
        twilioError: { code: 63027, status: 400, message: "Template does not exist" },
        expectedStatus: 422,
        expectedCode: "INVALID_CONTENT_SID",
      },
      {
        name: "rate limiting (20429)",
        twilioError: { code: 20429, status: 429, message: "Too Many Requests" },
        expectedStatus: 429,
        expectedCode: "RATE_LIMITED",
      },
    ];

    it.each(mappedErrorCases)(
      "maps Twilio error: $name -> HTTP $expectedStatus ($expectedCode) without leaking secrets",
      async ({ twilioError, expectedStatus, expectedCode }) => {
        const err = Object.assign(new Error(twilioError.message), twilioError);
        mockMessagesCreate.mockRejectedValueOnce(err);

        const res = await request(app).post(endpoint).set("Authorization", authHeader).send({
          to: "+919876543210",
          date: "12/1",
          time: "3pm",
        });

        expect(res.status).toBe(expectedStatus);
        expect(res.body.error.code).toBe(expectedCode);
        expect(res.body.error.message).toBeTruthy();

        const serialized = JSON.stringify(res.body);
        expect(serialized).not.toContain(TEST_ENV.TWILIO_AUTH_TOKEN);
        expect(serialized).not.toContain("at ");
      },
    );
  });

  describe("POST /api/webhooks/twilio/whatsapp-status", () => {
    const webhookEndpoint = "/api/webhooks/twilio/whatsapp-status";

    it("returns 403 when X-Twilio-Signature header is missing", async () => {
      const res = await request(app)
        .post(webhookEndpoint)
        .type("form")
        .send({ MessageSid: "SM123", MessageStatus: "delivered" });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
      expect(mockValidateRequest).not.toHaveBeenCalled();
    });

    it("returns 403 when X-Twilio-Signature is invalid", async () => {
      mockValidateRequest.mockReturnValueOnce(false);

      const res = await request(app)
        .post(webhookEndpoint)
        .set("X-Twilio-Signature", "invalid-signature")
        .type("form")
        .send({ MessageSid: "SM123", MessageStatus: "delivered" });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
      expect(mockValidateRequest).toHaveBeenCalledTimes(1);
    });

    it("returns 200 and logs delivery status when signature is valid", async () => {
      mockValidateRequest.mockReturnValueOnce(true);
      const infoSpy = vi.spyOn(logger, "info");

      const res = await request(app)
        .post(webhookEndpoint)
        .set("X-Twilio-Signature", "valid-signature")
        .type("form")
        .send({
          MessageSid: "SM99999999999999999999999999999999",
          MessageStatus: "delivered",
          To: "whatsapp:+919876543210",
        });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ received: true });
      expect(infoSpy).toHaveBeenCalledWith(
        "Twilio WhatsApp status callback received",
        expect.any(String),
        expect.objectContaining({
          type: "twilio_whatsapp_status",
          messageSid: "SM99999999999999999999999999999999",
          status: "delivered",
        }),
      );
    });

    it("logs a warning when status callback reports a failed delivery", async () => {
      mockValidateRequest.mockReturnValueOnce(true);
      const warnSpy = vi.spyOn(logger, "warn");

      const res = await request(app)
        .post(webhookEndpoint)
        .set("X-Twilio-Signature", "valid-signature")
        .type("form")
        .send({
          MessageSid: "SM88888888888888888888888888888888",
          MessageStatus: "failed",
          ErrorCode: "63016",
        });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ received: true });
      expect(warnSpy).toHaveBeenCalledWith(
        "Twilio WhatsApp status callback reported delivery failure",
        expect.any(String),
        expect.objectContaining({
          type: "twilio_whatsapp_status",
          messageSid: "SM88888888888888888888888888888888",
          status: "failed",
          errorCode: "63016",
        }),
      );
    });
  });

  describe("POST /api/notifications/whatsapp/guardian-alert", () => {
    const guardianEndpoint = "/api/notifications/whatsapp/guardian-alert";
    const authHeader = "Bearer mock-merchant-token";

    it.each([
      {
        verdict: "VERIFIED",
        shopName: "Sharma Tea Stall",
        expectedSnippet: "VERIFIED QR",
      },
      {
        verdict: "RECENTLY_REGISTERED",
        shopName: "New Chai Corner",
        expectedSnippet: "TRUST BUILDING QR",
      },
      {
        verdict: "UNVERIFIED",
        shopName: "Local Stall",
        expectedSnippet: "UNVERIFIED QR",
      },
      {
        verdict: "WARNING",
        shopName: "Sharma Tea Stall",
        expectedSnippet: "UNSAFE / SUSPICIOUS QR",
      },
    ])(
      "sends tailored guardian message for $verdict verdict with shop name",
      async ({ verdict, shopName, expectedSnippet }) => {
        mockMessagesCreate.mockResolvedValueOnce({
          sid: "SMguardian1234567890abcdef12345678",
          status: "queued",
        });

        const res = await request(app)
          .post(guardianEndpoint)
          .set("Authorization", authHeader)
          .send({
            to: "+919876543210",
            shopName,
            verdict,
          });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.messageSid).toBe("SMguardian1234567890abcdef12345678");
        expect(res.body.body).toContain(shopName);
        expect(res.body.body).toContain(expectedSnippet);
        expect(mockMessagesCreate).toHaveBeenCalledWith({
          from: TEST_ENV.TWILIO_WHATSAPP_FROM,
          to: "whatsapp:+919876543210",
          body: expect.stringContaining(expectedSnippet),
        });
      },
    );
  });
});
