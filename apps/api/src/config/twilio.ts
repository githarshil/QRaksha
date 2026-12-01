export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  whatsappFrom: string;
  contentSidAppointmentReminder: string;
}

const REQUIRED_TWILIO_ENV_VARS = [
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_WHATSAPP_FROM",
  "TWILIO_CONTENT_SID_APPOINTMENT_REMINDER",
] as const;

let cachedConfig: TwilioConfig | null = null;

/**
 * Loads and validates required Twilio configuration from environment variables.
 * Throws a descriptive error immediately if any required variable is missing.
 */
export function loadTwilioConfig(env: NodeJS.ProcessEnv = process.env): TwilioConfig {
  const missing = REQUIRED_TWILIO_ENV_VARS.filter((key) => !env[key]?.trim());

  if (missing.length > 0) {
    throw new Error(
      `Missing required Twilio environment variable(s): ${missing.join(", ")}. ` +
        `Please configure them in your environment (see apps/api/.env.example).`,
    );
  }

  const config: TwilioConfig = {
    accountSid: env.TWILIO_ACCOUNT_SID!.trim(),
    authToken: env.TWILIO_AUTH_TOKEN!.trim(),
    whatsappFrom: env.TWILIO_WHATSAPP_FROM!.trim(),
    contentSidAppointmentReminder: env.TWILIO_CONTENT_SID_APPOINTMENT_REMINDER!.trim(),
  };

  cachedConfig = config;
  return config;
}

/**
 * Returns the validated Twilio configuration, loading from process.env if not yet cached.
 */
export function getTwilioConfig(): TwilioConfig {
  if (cachedConfig) {
    return cachedConfig;
  }
  return loadTwilioConfig();
}

/**
 * Clears the cached Twilio configuration (intended for unit tests).
 */
export function resetTwilioConfigCache(): void {
  cachedConfig = null;
}
