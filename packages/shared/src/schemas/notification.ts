import { z } from "zod";

/**
 * E.164 international phone number format: '+' followed by 7 to 15 digits,
 * with a non-zero country code leading digit (e.g. +919876543210).
 */
export const E164_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

export const AppointmentReminderSchema = z.object({
  to: z
    .string({ required_error: "Recipient phone number (to) is required" })
    .trim()
    .regex(E164_PHONE_REGEX, "Recipient phone number must be in E.164 format (e.g. +919876543210)"),
  date: z
    .string({ required_error: "Appointment date is required" })
    .trim()
    .min(1, "Appointment date cannot be empty")
    .max(50, "Appointment date must be at most 50 characters"),
  time: z
    .string({ required_error: "Appointment time is required" })
    .trim()
    .min(1, "Appointment time cannot be empty")
    .max(50, "Appointment time must be at most 50 characters"),
});

export type AppointmentReminderInput = z.infer<typeof AppointmentReminderSchema>;

export interface AppointmentReminderResponse {
  success: true;
  messageSid: string;
  status: string;
}

export const GuardianAlertVerdictSchema = z.enum([
  "VERIFIED",
  "RECENTLY_REGISTERED",
  "UNVERIFIED",
  "WARNING",
]);

export type GuardianAlertVerdict = z.infer<typeof GuardianAlertVerdictSchema>;

export const GuardianAlertSchema = z.object({
  to: z
    .string({ required_error: "Guardian phone number (to) is required" })
    .trim()
    .regex(E164_PHONE_REGEX, "Guardian phone number must be in E.164 format (e.g. +919876543210)"),
  shopName: z.string().trim().max(120).optional(),
  verdict: GuardianAlertVerdictSchema,
  reason: z.string().trim().max(200).optional(),
});

export type GuardianAlertInput = z.infer<typeof GuardianAlertSchema>;

export interface GuardianAlertResponse {
  success: true;
  messageSid: string;
  status: string;
  body: string;
}
