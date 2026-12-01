import {
  RegisterIdentityInput,
  RegisterIdentityResult,
  RegisterReferenceInput,
  RegisterReferenceResult,
  ProofOfPossessionInput,
  ProofOfPossessionResult,
  VerifyCredentialResult,
  FileDisputeResult,
  Dispute,
  AdminDisputeItem,
  AdminDisputesListResult,
  ResolveDisputeResult,
  AdminCredentialItem,
  AdminCredentialsListResult,
  SeedRegistryResult,
  VoiceVerdictInput,
  VoiceVerdictResponse,
  MerchantStatsResult,
  VerdictReason,
  AppointmentReminderInput,
  AppointmentReminderResponse,
  GuardianAlertInput,
  GuardianAlertResponse,
} from "@qraksha/shared";
import { getActiveMerchantId } from "./constants";

export type {
  MerchantStatsResult,
  FileDisputeResult,
  Dispute,
  AdminDisputeItem,
  AdminDisputesListResult,
  ResolveDisputeResult,
  AdminCredentialItem,
  AdminCredentialsListResult,
  SeedRegistryResult,
  VoiceVerdictInput,
  VoiceVerdictResponse,
};

/**
 * Normalizes backend API base URL:
 * - Uses NEXT_PUBLIC_API_URL (or legacy NEXT_PUBLIC_API_BASE_URL)
 * - Strips any trailing slashes
 * - Appends /api/v1 if not already present
 * - Prevents double slashes and double /api/v1
 */
export function normalizeApiBaseUrl(rawUrl?: string): string {
  const url = (rawUrl || "").trim();
  if (!url) {
    return typeof window !== "undefined" ? "/api/v1" : "http://localhost:4000/api/v1";
  }
  const trimmed = url.replace(/\/+$/, "");
  if (trimmed.endsWith("/api/v1")) {
    return trimmed;
  }
  return `${trimmed}/api/v1`;
}

export const API_BASE_URL = normalizeApiBaseUrl(
  process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE_URL,
);

let warmUpAttempted = false;

const readCache = new Map<string, { data: unknown; expiresAt: number }>();
const inflightReads = new Map<string, Promise<unknown>>();

/**
 * Clears the client-side read cache (called after mutations or stats invalidation).
 */
export function invalidateApiReadCache(): void {
  readCache.clear();
}

/**
 * Lightweight client-side TTL cache + in-flight request deduplication for GET endpoints.
 * Skipped during SSR and unit tests to keep test behavior deterministic.
 */
async function withReadCache<T>(
  cacheKey: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
): Promise<T> {
  if (typeof window === "undefined" || process.env.NODE_ENV === "test") {
    return fetcher();
  }

  const cached = readCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data as T;
  }

  const existing = inflightReads.get(cacheKey);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = fetcher()
    .then((data) => {
      readCache.set(cacheKey, { data, expiresAt: Date.now() + ttlMs });
      return data;
    })
    .finally(() => {
      inflightReads.delete(cacheKey);
    });

  inflightReads.set(cacheKey, promise);
  return promise;
}

/**
 * Fires a lightweight non-blocking warm-up call to wake sleeping Render free-tier instances.
 * Non-blocking, short timeout (3s), all errors/timeouts swallowed silently.
 */
export function warmUpBackend(): void {
  if (typeof window === "undefined" || warmUpAttempted) return;
  warmUpAttempted = true;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    const healthUrl = `${API_BASE_URL}/health`;

    fetch(healthUrl, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    })
      .then(() => clearTimeout(timeoutId))
      .catch(() => {
        // Silently swallow; warm-up must never block or degrade UI
      });
  } catch {
    // Silently swallow
  }
}

export class ApiError extends Error {
  code: string;
  statusCode: number;
  details?: unknown;

  constructor(message: string, code: string, statusCode: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export async function registerIdentity(
  input: RegisterIdentityInput,
): Promise<RegisterIdentityResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/merchants/register/identity`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to connect to QRaksha server. Please check your connection and try again.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);

  if (!response.ok) {
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || "Registration failed",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
      errorPayload?.details,
    );
  }

  return json.data as RegisterIdentityResult;
}

export async function registerReference(
  input: RegisterReferenceInput,
): Promise<RegisterReferenceResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/merchants/register/reference`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to connect to QRaksha server. Please check your connection and try again.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);

  if (!response.ok) {
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || "Reference registration failed",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
      errorPayload?.details,
    );
  }

  return json.data as RegisterReferenceResult;
}

export async function confirmProofOfPossession(
  input: ProofOfPossessionInput,
): Promise<ProofOfPossessionResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/merchants/register/proof-of-possession`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to connect to QRaksha server. Please check your connection and try again.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);

  if (!response.ok) {
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || "Proof-of-possession verification failed",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
      errorPayload?.details,
    );
  }

  return json.data as ProofOfPossessionResult;
}

export async function getCredentialVerification(
  credentialId: string,
): Promise<VerifyCredentialResult> {
  const url = `${API_BASE_URL}/verify/${encodeURIComponent(credentialId)}`;
  return withReadCache(url, 20_000, async () => {
    let response: Response;
    try {
      // Omit Content-Type on GET to avoid triggering an extra CORS OPTIONS preflight
      response = await fetch(url, {
        method: "GET",
      });
    } catch (networkError) {
      throw new ApiError(
        "Unable to connect to QRaksha server. Please check your connection and try again.",
        "NETWORK_ERROR",
        0,
        networkError,
      );
    }

    const json = await response.json().catch(() => null);

    if (!response.ok) {
      const errorPayload = json?.error;
      throw new ApiError(
        errorPayload?.message || "Credential verification failed",
        errorPayload?.code || "UNKNOWN_ERROR",
        response.status,
        errorPayload?.details,
      );
    }

    return json.data as VerifyCredentialResult;
  });
}

export interface AuditResult {
  verdict: "VERIFIED" | "RECENTLY_REGISTERED" | "WARNING";
  reason: VerdictReason;
  message: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  agentOutputs: any;
  degradedCheck: boolean;
  credentialId?: string;
  auditRunId?: string;
  isUnregistered?: boolean;
  merchantDisplayName?: string;
  voiceClips?: Record<string, string>;
}

export interface AuditHistoryItem {
  id: string;
  credential_id: string;
  registered_qr_id: string | null;
  initiated_by: string;
  verdict: "VERIFIED" | "RECENTLY_REGISTERED" | "WARNING";
  verdict_reason: VerdictReason;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  agent_outputs: any;
  degraded_check: boolean;
  created_at: string;
}

export interface AuditHistoryResponse {
  items: AuditHistoryItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
}

export async function runSelfAudit(input: {
  qrPayload: string;
  latitude: number;
  longitude: number;
  photoBase64: string;
}): Promise<AuditResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/audit/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to connect to QRaksha server. Please check your connection and try again.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);

  if (!response.ok) {
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || "Audit run failed",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
      errorPayload?.details,
    );
  }

  return json.data as AuditResult;
}

export async function getAuditHistory(
  page = 1,
  limit = 10,
  credentialId?: string,
): Promise<AuditHistoryResponse> {
  let url = `${API_BASE_URL}/audit/history?page=${page}&limit=${limit}`;
  if (credentialId) {
    url += `&credentialId=${encodeURIComponent(credentialId)}`;
  }

  return withReadCache(url, 15_000, async () => {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
      });
    } catch (networkError) {
      throw new ApiError(
        "Unable to fetch audit history. Please check your connection.",
        "NETWORK_ERROR",
        0,
        networkError,
      );
    }

    const json = await response.json().catch(() => null);

    if (!response.ok) {
      const errorPayload = json?.error;
      throw new ApiError(
        errorPayload?.message || "Failed to load audit history",
        errorPayload?.code || "UNKNOWN_ERROR",
        response.status,
      );
    }

    return json.data as AuditHistoryResponse;
  });
}

export async function runCustomerCheck(input: {
  qrPayload: string;
  latitude?: number;
  longitude?: number;
  photoBase64?: string;
}): Promise<AuditResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to verify merchant sticker. Please check your network connection.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);

  if (!response.ok) {
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || "Check verification failed",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
    );
  }

  return json.data as AuditResult;
}

export async function getVoiceVerdict(input: VoiceVerdictInput): Promise<VoiceVerdictResponse> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/voice/verdict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to fetch voice verdict. Please check your network connection.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  if (response.ok) {
    const json = await response.json();
    if (json?.data) {
      return json.data as VoiceVerdictResponse;
    }
  } else {
    const json = await response.json().catch(() => null);
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || `Voice synthesis failed with HTTP ${response.status}`,
      errorPayload?.code || "VOICE_ERROR",
      response.status,
    );
  }

  throw new ApiError("Voice synthesis unavailable", "VOICE_ERROR", 500);
}

/**
 * Calls backend POST /api/tts for lazy audio misses.
 * Enforces a strict 2-second timeout (AbortController).
 */
export async function fetchLiveTts(input: {
  text: string;
  lang: string;
  voice?: string;
  timeoutMs?: number;
}): Promise<string> {
  const controller = new AbortController();
  const timeoutMs = input.timeoutMs ?? 2000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = typeof window !== "undefined" ? "/api/tts" : `${API_BASE_URL}/tts`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: input.text,
        lang: input.lang,
        voice: input.voice,
      }),
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`TTS HTTP error ${response.status}`);
    }

    const json = await response.json();
    const audioUrl = json?.data?.audio_url || json?.data?.url || json?.audio_url || json?.url;
    if (!audioUrl) {
      throw new Error("No audio URL returned from TTS");
    }
    return audioUrl;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

export async function addQrToCredential(
  credentialId: string,
  input: {
    qrPayload: string;
    latitude: number;
    longitude: number;
    boundRadiusM?: number;
    photoBase64: string;
  },
): Promise<{
  id: string;
  credentialId: string;
  qrPayloadHash: string;
  boundLocation: {
    latitude: number;
    longitude: number;
    boundRadiusM: number;
  };
  inheritedRamp: boolean;
  initialCleanAuditCount: number;
}> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/credentials/${encodeURIComponent(credentialId)}/qrs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to register additional QR. Please check your network connection.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);

  if (!response.ok) {
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || "Adding QR failed",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
      errorPayload?.details,
    );
  }

  return json.data;
}

export async function getRegisteredQrs(credentialId: string): Promise<
  Array<{
    id: string;
    qr_payload_hash: string;
    bound_lat: number;
    bound_lng: number;
    bound_radius_m: number;
    created_at: string;
  }>
> {
  const url = `${API_BASE_URL}/credentials/${encodeURIComponent(credentialId)}/qrs`;
  return withReadCache(url, 15_000, async () => {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
      });
    } catch (networkError) {
      throw new ApiError("Unable to load registered QRs.", "NETWORK_ERROR", 0, networkError);
    }

    const json = await response.json().catch(() => null);
    if (!response.ok) {
      throw new ApiError("Failed to fetch registered QRs", "UNKNOWN_ERROR", response.status);
    }

    return json.data;
  });
}

export async function fileDispute(input: {
  credentialId: string;
  evidenceSummary: string;
}): Promise<FileDisputeResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/disputes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to submit dispute. Please check your connection and try again.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);

  if (!response.ok) {
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || "Failed to file dispute",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
      errorPayload?.details,
    );
  }

  return json.data as FileDisputeResult;
}

export async function getAdminDisputes(filters?: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<AdminDisputesListResult> {
  const query = new URLSearchParams();
  if (filters?.status && filters.status !== "all") query.set("status", filters.status);
  if (filters?.page) query.set("page", filters.page.toString());
  if (filters?.limit) query.set("limit", filters.limit.toString());

  const url = `${API_BASE_URL}/admin/disputes${query.toString() ? `?${query.toString()}` : ""}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer mock-admin-token",
      },
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to fetch admin dispute queue. Please check your network.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || "Failed to fetch admin disputes",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
    );
  }

  return json.data as AdminDisputesListResult;
}

export async function resolveAdminDispute(
  disputeId: string,
  input: {
    status: "resolved_upheld" | "resolved_rejected";
    resolutionReason: string;
  },
): Promise<ResolveDisputeResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/admin/disputes/${encodeURIComponent(disputeId)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer mock-admin-token",
      },
      body: JSON.stringify(input),
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to submit dispute resolution. Please check your connection.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || "Failed to resolve dispute",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
    );
  }

  return json.data as ResolveDisputeResult;
}

export async function getAdminCredentials(filters?: {
  search?: string;
  trustTier?: string;
  status?: string;
  page?: number;
  limit?: number;
}): Promise<AdminCredentialsListResult> {
  const query = new URLSearchParams();
  if (filters?.search) query.set("search", filters.search);
  if (filters?.trustTier && filters.trustTier !== "all") query.set("trustTier", filters.trustTier);
  if (filters?.status && filters.status !== "all") query.set("status", filters.status);
  if (filters?.page) query.set("page", filters.page.toString());
  if (filters?.limit) query.set("limit", filters.limit.toString());

  const url = `${API_BASE_URL}/admin/credentials${query.toString() ? `?${query.toString()}` : ""}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer mock-admin-token",
      },
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to fetch credentials registry. Please check your network.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || "Failed to fetch credential registry",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
    );
  }

  return json.data as AdminCredentialsListResult;
}

export async function seedDemoRegistry(): Promise<SeedRegistryResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/admin/registry/seed`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer mock-admin-token",
      },
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to trigger demo registry seeding. Please check your network.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const errorPayload = json?.error;
    throw new ApiError(
      errorPayload?.message || "Failed to seed demo registry",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
    );
  }

  return json.data as SeedRegistryResult;
}

export async function getMyCredentials(merchantId?: string): Promise<{
  credentials: Array<{
    id: string;
    merchant_id: string;
    status: string;
    trust_tier: string;
    trust_score: number;
    activated_at: string | null;
    created_at: string;
  }>;
  activeCredential: {
    id: string;
    merchant_id: string;
    status: string;
    trust_tier: string;
    trust_score: number;
    activated_at: string | null;
    created_at: string;
  } | null;
  qrs: Array<{
    id: string;
    qr_payload_hash: string;
    bound_lat: number;
    bound_lng: number;
    bound_radius_m: number;
    created_at: string;
  }>;
}> {
  const url = merchantId
    ? `${API_BASE_URL}/credentials/me?merchantId=${encodeURIComponent(merchantId)}`
    : `${API_BASE_URL}/credentials/me`;

  return withReadCache(url, 15_000, async () => {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
      });
    } catch (networkError) {
      throw new ApiError("Unable to fetch merchant credentials.", "NETWORK_ERROR", 0, networkError);
    }

    const json = await response.json().catch(() => null);
    if (!response.ok) {
      const errorPayload = json?.error;
      throw new ApiError(
        errorPayload?.message || "Failed to fetch credentials",
        errorPayload?.code || "UNKNOWN_ERROR",
        response.status,
      );
    }

    return json.data;
  });
}

export async function getMerchantStats(merchantId?: string): Promise<MerchantStatsResult> {
  const activeId = merchantId || getActiveMerchantId();
  const url = `${API_BASE_URL}/merchants/${encodeURIComponent(activeId)}/stats`;

  return withReadCache(url, 15_000, async () => {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
      });
    } catch (networkError) {
      throw new ApiError("Unable to fetch merchant statistics.", "NETWORK_ERROR", 0, networkError);
    }

    const json = await response.json().catch(() => null);
    if (!response.ok) {
      const errorPayload = json?.error;
      throw new ApiError(
        errorPayload?.message || "Failed to fetch merchant stats",
        errorPayload?.code || "UNKNOWN_ERROR",
        response.status,
      );
    }

    return json.data as MerchantStatsResult;
  });
}

/**
 * Sends a WhatsApp Appointment Reminder template message via the backend Twilio endpoint.
 */
export async function sendWhatsappAppointmentReminder(
  input: AppointmentReminderInput,
  authToken: string = "mock-merchant-token",
): Promise<AppointmentReminderResponse> {
  const apiOrigin = API_BASE_URL.replace(/\/api\/v1\/?$/, "");
  const url = `${apiOrigin}/api/notifications/whatsapp/appointment-reminder`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(input),
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to reach QRaksha notification service. Ensure the API server is running.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const errorPayload = json?.error;
    const detailMsg = Array.isArray(errorPayload?.details)
      ? errorPayload.details
          .map((d: { field?: string; message?: string }) => d.message)
          .filter(Boolean)
          .join(" ")
      : "";
    throw new ApiError(
      detailMsg || errorPayload?.message || "Failed to send WhatsApp reminder.",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
      errorPayload?.details,
    );
  }

  return json as AppointmentReminderResponse;
}

/**
 * Sends a QRaksha Guardian WhatsApp alert with the scanned shop name and QR trust status.
 */
export async function sendGuardianWhatsappAlert(
  input: GuardianAlertInput,
  authToken: string = "mock-merchant-token",
): Promise<GuardianAlertResponse> {
  const apiOrigin = API_BASE_URL.replace(/\/api\/v1\/?$/, "");
  const url = `${apiOrigin}/api/notifications/whatsapp/guardian-alert`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(input),
    });
  } catch (networkError) {
    throw new ApiError(
      "Unable to reach QRaksha notification service. Ensure the API server is running.",
      "NETWORK_ERROR",
      0,
      networkError,
    );
  }

  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const errorPayload = json?.error;
    const detailMsg = Array.isArray(errorPayload?.details)
      ? errorPayload.details
          .map((d: { field?: string; message?: string }) => d.message)
          .filter(Boolean)
          .join(" ")
      : "";
    throw new ApiError(
      detailMsg || errorPayload?.message || "Failed to send Guardian WhatsApp alert.",
      errorPayload?.code || "UNKNOWN_ERROR",
      response.status,
      errorPayload?.details,
    );
  }

  return json as GuardianAlertResponse;
}
