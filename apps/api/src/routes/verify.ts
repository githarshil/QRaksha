import { Router, Request, Response, NextFunction } from "express";
import type { VerifyCredentialResult } from "@qraksha/shared";
import { supabaseAdmin } from "../db/client.js";
import { NotFoundError, ValidationError } from "../middleware/error.middleware.js";
import {
  blockchainService,
  computeCanonicalCredentialHash,
  CanonicalCredentialData,
} from "../services/blockchain.service.js";

export const verifyRouter = Router();

const VERIFY_CACHE_TTL_MS = 15_000;
const verifyCache = new Map<string, { data: VerifyCredentialResult; expiresAt: number }>();

/**
 * GET /api/v1/verify/:credentialId
 * Public endpoint: Returns public credential summary + on-chain anchor verification.
 * Per ARCHITECTURE.md Section 6 and TASKS.md Task 6.
 */
verifyRouter.get(
  "/:credentialId",
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawCredentialId = req.params.credentialId;
      const credentialId = Array.isArray(rawCredentialId) ? rawCredentialId[0] : rawCredentialId;

      if (!credentialId || credentialId.trim().length === 0) {
        throw new ValidationError("credentialId parameter is required");
      }

      if (process.env.NODE_ENV !== "test") {
        const cached = verifyCache.get(credentialId);
        if (cached && cached.expiresAt > Date.now()) {
          res.setHeader("Cache-Control", "public, max-age=15, stale-while-revalidate=60");
          res.status(200).json({ data: cached.data });
          return;
        }
      }

      // 1. Fetch credential by credentialId and merchantId fallback in parallel (1 RTT instead of 2)
      const [byIdRes, byMerchantRes] = await Promise.all([
        supabaseAdmin
          .schema("comparison")
          .from("merchant_credential")
          .select("id, merchant_id, status, trust_tier, trust_score, activated_at, voice_clips")
          .eq("id", credentialId)
          .maybeSingle(),
        supabaseAdmin
          .schema("comparison")
          .from("merchant_credential")
          .select("id, merchant_id, status, trust_tier, trust_score, activated_at, voice_clips")
          .eq("merchant_id", credentialId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (byIdRes.error) {
        throw byIdRes.error;
      }
      const cred = byIdRes.data || byMerchantRes.data;
      if (!cred) {
        if (byMerchantRes.error) throw byMerchantRes.error;
        throw new NotFoundError(`Merchant credential ${credentialId} not found`);
      }

      // 2. Fetch merchant display name, primary registered QR, and latest blockchain anchor in parallel (1 RTT instead of 3)
      const [merchantRes, qrRes, anchor] = await Promise.all([
        supabaseAdmin
          .from("merchant")
          .select("display_name")
          .eq("id", cred.merchant_id)
          .maybeSingle(),
        supabaseAdmin
          .schema("comparison")
          .from("registered_qr")
          .select("qr_payload_hash, bound_lat, bound_lng, bound_radius_m")
          .eq("credential_id", cred.id)
          .maybeSingle(),
        blockchainService.getLatestAnchor(cred.id),
      ]);

      const merchant = merchantRes.data;
      const qr = qrRes.data;

      // 5. Recompute canonical credential hash locally
      const canonicalData: CanonicalCredentialData = {
        credentialId: cred.id,
        merchantId: cred.merchant_id,
        qrPayloadHash: qr?.qr_payload_hash || "none",
        boundLocation: {
          latitude: qr?.bound_lat ?? 0,
          longitude: qr?.bound_lng ?? 0,
          boundRadiusM: qr?.bound_radius_m ?? 100,
        },
        status: cred.status,
        activatedAt: cred.activated_at || null,
      };

      const canonicalCredentialHash = computeCanonicalCredentialHash(canonicalData);

      // 6. Check on-chain hash match
      const verifiedOnChain =
        anchor?.status === "confirmed" &&
        Boolean(anchor.credentialHash) &&
        anchor.credentialHash.toLowerCase() === canonicalCredentialHash.toLowerCase();

      const result: VerifyCredentialResult = {
        credentialId: cred.id,
        merchantId: cred.merchant_id,
        displayName: merchant?.display_name || "Registered Merchant",
        status: cred.status,
        trustTier: cred.trust_tier,
        trustScore: cred.trust_score,
        activatedAt: cred.activated_at,
        boundLocation: qr
          ? {
              latitude: qr.bound_lat,
              longitude: qr.bound_lng,
              boundRadiusM: qr.bound_radius_m,
            }
          : undefined,
        canonicalCredentialHash,
        anchor,
        verifiedOnChain,
        voiceClips: cred.voice_clips || undefined,
      };

      if (process.env.NODE_ENV !== "test") {
        verifyCache.set(credentialId, {
          data: result,
          expiresAt: Date.now() + VERIFY_CACHE_TTL_MS,
        });
        res.setHeader("Cache-Control", "public, max-age=15, stale-while-revalidate=60");
      }

      res.status(200).json({
        data: result,
      });
    } catch (err) {
      next(err);
    }
  },
);
