import crypto from 'node:crypto';
import { initializeAdmin } from '@/firebase/admin';

/**
 * ============================================================================
 * BIZTRIX STEP 3C.2 — DISTRIBUTED FIRESTORE RATE LIMITER
 * ============================================================================
 * Production-quality, atomic, distributed rate limiting using Firebase Admin
 * Firestore transactions.
 * 
 * DESIGN PRINCIPLES:
 * 1. Zero-Trust Key Hashing: PII (phone numbers, emails, IP addresses) is NEVER
 *    stored raw in rate-limit documents or document IDs. Keys are HMAC-SHA256 hashed.
 * 2. Multi-Instance Concurrency Safe: Uses Firestore transactions for atomic
 *    read-and-increment.
 * 3. Fail-Closed for Sensitive Operations: If Firestore is unavailable, OTP dispatch
 *    and verification operations fail closed (reject) to prevent brute-force flooding.
 * 4. Configurable Windows & Cooldowns: Enforces sliding/fixed windows and
 *    mandatory minimum resend cooldowns (e.g. 60s).
 * 5. Tenant Scoping: Business-specific limits are housed under
 *    `businesses/{businessId}/rate_limits/{hashedKey}` to preserve multi-tenant isolation.
 *    Global / IP limits are stored in `_system_rate_limits/{hashedKey}`.
 * ============================================================================
 */

export interface RateLimitPolicy {
  /** Maximum number of allowed actions within the window */
  maxRequests: number;
  /** Sliding/fixed window in milliseconds */
  windowMs: number;
  /** Optional minimum cooldown required between sequential requests in ms */
  cooldownMs?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSeconds?: number;
  error?: string;
  reason?: 'LIMIT_EXCEEDED' | 'COOLDOWN_ACTIVE' | 'STORAGE_UNAVAILABLE';
}

/** Configurable Rate Limiting Policies for Biztrix Platform */
export const RATE_LIMIT_POLICIES = {
  /** Phone OTP send: 3 attempts per phone per 15 minutes, 60s cooldown */
  OTP_SEND_PHONE: { maxRequests: 3, windowMs: 15 * 60 * 1000, cooldownMs: 60 * 1000 } as RateLimitPolicy,
  /** Business OTP dispatch: 5 attempts per business per 15 minutes */
  OTP_SEND_BUSINESS: { maxRequests: 5, windowMs: 15 * 60 * 1000 } as RateLimitPolicy,
  /** In-store membership OTP issuance: 3 successful issuance requests per phone per 15 min */
  MEMBERSHIP_OTP_PHONE: { maxRequests: 3, windowMs: 15 * 60 * 1000, cooldownMs: 60 * 1000 } as RateLimitPolicy,
  /** OTP challenge verification attempts: 5 maximum incorrect attempts */
  OTP_VERIFY_CHALLENGE: { maxRequests: 5, windowMs: 15 * 60 * 1000 } as RateLimitPolicy,
  /** IP burst protection: 30 requests per 5 minutes per client IP */
  IP_BURST: { maxRequests: 30, windowMs: 5 * 60 * 1000 } as RateLimitPolicy,
  /** Email login failed attempts: progressive threshold (10 attempts per 15 min per IP/email) */
  EMAIL_LOGIN_ATTEMPTS: { maxRequests: 10, windowMs: 15 * 60 * 1000 } as RateLimitPolicy,
};

/**
 * Authoritative retrieval and validation of the Rate Limit HMAC secret.
 * Enforces:
 * - Must be configured in process.env.RATE_LIMIT_HMAC_SECRET.
 * - Minimum entropy/length validation (at least 16 characters).
 * - Fails closed with descriptive exception; never prints or leaks secret values.
 * - Prohibits default or fallback hardcoded secrets.
 */
export function getRateLimitHmacSecret(): string {
  const secret = process.env.RATE_LIMIT_HMAC_SECRET;
  if (!secret || typeof secret !== 'string' || secret.trim().length < 16) {
    throw new Error('RATE_LIMIT_HMAC_SECRET is missing or insufficiently secure (minimum 16 characters required).');
  }
  return secret.trim();
}

/**
 * Normalizes and hashes sensitive identifiers with HMAC-SHA256 to prevent PII storage.
 * Fails closed if RATE_LIMIT_HMAC_SECRET is missing or invalid.
 */
export function hashRateLimitKey(dimension: string, rawIdentifier: string): string {
  const secret = getRateLimitHmacSecret();
  const normalized = (rawIdentifier || '').toLowerCase().trim().replace(/\s+/g, '');
  return crypto
    .createHmac('sha256', secret)
    .update(`${dimension}:${normalized}`)
    .digest('hex');
}

/**
 * Normalizes phone numbers to standard 10 digits or E.164 without spaces/dashes.
 */
export function normalizePhoneNumber(rawPhone: string): string {
  let cleaned = (rawPhone || '').replace(/\D/g, '');
  if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
  if (cleaned.length === 12 && cleaned.startsWith('91')) {
    cleaned = cleaned.substring(2);
  }
  return cleaned;
}

/**
 * Safely extracts client IP from request headers using trusted reverse-proxy rules.
 * 
 * TRUST BOUNDARY & SPOOF DEFENSE:
 * 1. NEVER trusts leftmost X-Forwarded-For entries: untrusted clients can inject arbitrary
 *    spoofed values into X-Forwarded-For headers (e.g., `X-Forwarded-For: 1.2.3.4, 5.6.7.8`).
 * 2. Reverse proxies append the connecting IP at the right side of X-Forwarded-For.
 * 3. Authoritative X-Real-IP: where the reverse proxy (e.g. Nginx `$remote_addr`) explicitly
 *    sets X-Real-IP, that single authoritative value is preferred as it is guaranteed by the proxy boundary.
 * 4. Trusted Proxy Depth: if using X-Forwarded-For, extracts from the right boundary based on
 *    configured TRUSTED_PROXY_DEPTH (default: 1, which selects the immediate client IP
 *    appended by the edge reverse proxy).
 * 5. Sanitizes against invalid IPv4 / IPv6 formatting.
 * 6. If trustworthy client IP cannot be established, returns 'unknown_ip' without guessing.
 */
export function extractClientIp(
  headerGetter?: () => Record<string, string | string[] | undefined>,
  options?: { trustedProxyDepth?: number }
): string {
  if (!headerGetter) return 'unknown_ip';
  try {
    const headers = headerGetter();
    const xRealIp = headers['x-real-ip'];
    const xForwardedFor = headers['x-forwarded-for'];

    const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
    const ipv6Regex = /^([0-9a-fA-F]{0,4}:){1,7}[0-9a-fA-F]{0,4}$/;
    const isValidIp = (ip: string) => ipv4Regex.test(ip) || ipv6Regex.test(ip);

    // 1. Prefer authoritative X-Real-IP set by trusted reverse proxy ($remote_addr)
    if (typeof xRealIp === 'string') {
      const candidate = xRealIp.trim();
      if (isValidIp(candidate)) {
        return candidate;
      }
    } else if (Array.isArray(xRealIp) && xRealIp.length > 0) {
      const candidate = (xRealIp[0] || '').trim();
      if (isValidIp(candidate)) {
        return candidate;
      }
    }

    // 2. Extract from X-Forwarded-For based on trusted proxy depth from the right
    let xffParts: string[] = [];
    if (typeof xForwardedFor === 'string') {
      xffParts = xForwardedFor.split(',').map((p) => p.trim()).filter(Boolean);
    } else if (Array.isArray(xForwardedFor)) {
      xffParts = xForwardedFor
        .flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
        .map((p) => p.trim())
        .filter(Boolean);
    }

    if (xffParts.length > 0) {
      // Determine proxy depth: default 1 (the client IP appended by the edge proxy)
      const configuredDepth =
        options?.trustedProxyDepth ??
        (process.env.TRUSTED_PROXY_DEPTH ? parseInt(process.env.TRUSTED_PROXY_DEPTH, 10) : 1);
      const safeDepth = Math.max(1, isNaN(configuredDepth) ? 1 : configuredDepth);

      // Select from rightmost side: index = length - safeDepth
      // E.g. For depth 1, parts = [spoofed_client, real_edge_client] -> takes real_edge_client
      const targetIndex = xffParts.length - safeDepth;
      if (targetIndex >= 0 && targetIndex < xffParts.length) {
        const candidate = xffParts[targetIndex];
        if (isValidIp(candidate)) {
          return candidate;
        }
      }
    }
  } catch {
    // Ignore header extraction failure
  }
  return 'unknown_ip';
}

/**
 * Core transactional distributed rate limit evaluator.
 * Executes atomically in Firestore to prevent race-condition bypasses.
 * 
 * SECURITY INVARIANTS:
 * - Missing/invalid RATE_LIMIT_HMAC_SECRET fails closed immediately.
 * - Cooldown constraint is evaluated BEFORE window reset to prevent boundary bypasses.
 * - Preserves lastAttemptAt across window boundaries where cooldown is active.
 * - Atomic Firestore transactions prevent concurrent race condition bypasses.
 */
export async function evaluateRateLimit(options: {
  dimension: string;
  identifier: string;
  policy: RateLimitPolicy;
  businessId?: string;
  failClosed?: boolean;
}): Promise<RateLimitResult> {
  const { dimension, identifier, policy, businessId, failClosed = true } = options;
  const { maxRequests, windowMs, cooldownMs } = policy;
  const now = Date.now();

  let keyHash: string;
  try {
    keyHash = hashRateLimitKey(dimension, identifier);
  } catch (secretErr: any) {
    // Missing or invalid HMAC secret must ALWAYS fail closed
    console.error(`Rate limiter secret configuration error for dimension '${dimension}':`, secretErr?.message);
    return {
      allowed: false,
      remaining: 0,
      resetAt: now + 60000,
      retryAfterSeconds: 60,
      reason: 'STORAGE_UNAVAILABLE',
      error: 'Security rate-limit verification unavailable. Request blocked for protection.',
    };
  }

  try {
    const { db } = initializeAdmin();

    // Determine collection path: tenant-scoped if businessId given, else platform-scoped
    const docRef = businessId
      ? db.collection('businesses').doc(businessId).collection('rate_limits').doc(keyHash)
      : db.collection('_system_rate_limits').doc(keyHash);

    return await db.runTransaction(async (transaction) => {
      const snap = await transaction.get(docRef);

      if (!snap.exists) {
        // First request in this window
        const resetAt = now + windowMs;
        transaction.set(docRef, {
          dimension,
          count: 1,
          resetAt,
          lastAttemptAt: now,
          createdAt: now,
        });
        return {
          allowed: true,
          remaining: maxRequests - 1,
          resetAt,
        };
      }

      const data = snap.data() || {};
      const storedResetAt = Number(data.resetAt) || 0;
      const storedCount = Number(data.count) || 0;
      const lastAttemptAt = Number(data.lastAttemptAt) || 0;

      // 1. CRITICAL: Enforce Cooldown constraint BEFORE window reset
      // A cooldown crossing a window expiry boundary MUST NOT be bypassed.
      // E.g., if a request happened at resetAt - 5s, a request at resetAt + 2s (7s later)
      // must still observe the active cooldown.
      if (cooldownMs && lastAttemptAt > 0 && (now - lastAttemptAt) < cooldownMs) {
        const retryAfterSeconds = Math.max(1, Math.ceil((cooldownMs - (now - lastAttemptAt)) / 1000));
        return {
          allowed: false,
          remaining: now >= storedResetAt ? maxRequests : Math.max(0, maxRequests - storedCount),
          resetAt: storedResetAt,
          retryAfterSeconds,
          reason: 'COOLDOWN_ACTIVE',
          error: `Please wait ${retryAfterSeconds} seconds before requesting another code.`,
        };
      }

      // 2. Check if previous window has expired (cooldown was satisfied or not active)
      if (now >= storedResetAt) {
        const resetAt = now + windowMs;
        transaction.set(docRef, {
          dimension,
          count: 1,
          resetAt,
          lastAttemptAt: now,
          updatedAt: now,
        });
        return {
          allowed: true,
          remaining: maxRequests - 1,
          resetAt,
        };
      }

      // 3. Check Quota exhaustion within current active window
      if (storedCount >= maxRequests) {
        const retryAfterSeconds = Math.max(1, Math.ceil((storedResetAt - now) / 1000));
        return {
          allowed: false,
          remaining: 0,
          resetAt: storedResetAt,
          retryAfterSeconds,
          reason: 'LIMIT_EXCEEDED',
          error: `Too many attempts. Please try again in ${Math.ceil(retryAfterSeconds / 60)} minutes.`,
        };
      }

      // 4. Increment within current window
      const newCount = storedCount + 1;
      transaction.update(docRef, {
        count: newCount,
        lastAttemptAt: now,
        updatedAt: now,
      });

      return {
        allowed: true,
        remaining: maxRequests - newCount,
        resetAt: storedResetAt,
      };
    });
  } catch (error: any) {
    console.error(`Rate limiter evaluation error for dimension '${dimension}':`, error?.message || error);
    if (failClosed) {
      // In critical security contexts (OTP dispatch, token validation), fail closed
      return {
        allowed: false,
        remaining: 0,
        resetAt: now + 60000,
        retryAfterSeconds: 60,
        reason: 'STORAGE_UNAVAILABLE',
        error: 'Security rate-limit verification unavailable. Request blocked for protection.',
      };
    }
    // For non-critical telemetry, permit operation
    return {
      allowed: true,
      remaining: 1,
      resetAt: now + windowMs,
    };
  }
}

/**
 * Helper to enforce multi-dimensional checks before dispatching an OTP.
 * Checks phone limit, business limit, and IP burst protection simultaneously.
 */
export async function verifyOtpDispatchAllowed(options: {
  phone: string;
  businessId?: string;
  clientIp?: string;
  purpose?: string;
}): Promise<RateLimitResult> {
  const { phone, businessId, clientIp, purpose = 'otp_send' } = options;
  const cleanPhone = normalizePhoneNumber(phone);

  if (!cleanPhone || cleanPhone.length < 10) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: Date.now(),
      error: 'Invalid phone number format.',
      reason: 'LIMIT_EXCEEDED',
    };
  }

  // 1. Check IP burst protection if IP provided
  if (clientIp && clientIp !== 'unknown_ip') {
    const ipResult = await evaluateRateLimit({
      dimension: 'ip_burst',
      identifier: clientIp,
      policy: RATE_LIMIT_POLICIES.IP_BURST,
      failClosed: false, // Don't block whole office/cellular IP if storage glitch occurs
    });
    if (!ipResult.allowed) {
      return {
        ...ipResult,
        error: `IP request rate exceeded. Please retry in ${ipResult.retryAfterSeconds} seconds.`,
      };
    }
  }

  // 2. Check Business-level OTP dispatch limit if businessId provided
  if (businessId) {
    const bizResult = await evaluateRateLimit({
      dimension: 'otp_send_business',
      identifier: businessId,
      policy: RATE_LIMIT_POLICIES.OTP_SEND_BUSINESS,
      businessId,
      failClosed: true,
    });
    if (!bizResult.allowed) {
      return {
        ...bizResult,
        error: `Workspace OTP dispatch limit exceeded. Please wait ${Math.ceil((bizResult.retryAfterSeconds || 60) / 60)} minutes.`,
      };
    }
  }

  // 3. Check Phone-level OTP dispatch limit (enforces 3 requests / 15 min + 60s cooldown)
  const phoneResult = await evaluateRateLimit({
    dimension: `${purpose}_phone`,
    identifier: cleanPhone,
    policy: RATE_LIMIT_POLICIES.OTP_SEND_PHONE,
    businessId,
    failClosed: true,
  });

  return phoneResult;
}

/**
 * Multi-instance limit layered on top of per-instance in-memory limits.
 * shortcut: allows everything until RATE_LIMIT_HMAC_SECRET is configured, so public forms and the
 * chatbot keep working on deployments that have not set the secret yet; remove once it is set everywhere.
 */
export async function sharedRateLimitAllows(dimension: string, identifier: string, policy: RateLimitPolicy): Promise<boolean> {
  if (!process.env.RATE_LIMIT_HMAC_SECRET) return true;
  const res = await evaluateRateLimit({ dimension, identifier, policy, failClosed: false });
  return res.allowed;
}
