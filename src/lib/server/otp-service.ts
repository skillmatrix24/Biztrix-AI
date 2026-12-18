import crypto from 'node:crypto';
import { initializeAdmin } from '@/firebase/admin';
import { FieldValue } from 'firebase-admin/firestore';
import {
  hashRateLimitKey,
  normalizePhoneNumber,
  RATE_LIMIT_POLICIES,
  RateLimitResult,
  verifyOtpDispatchAllowed,
  evaluateRateLimit,
} from './rate-limit';

/**
 * ============================================================================
 * BIZTRIX STEP 3C.2 — CRYPTOGRAPHIC OTP CHALLENGE ENGINE
 * ============================================================================
 * High-security server-side OTP generation, storage, and constant-time verification.
 * 
 * CORE SECURITY INVARIANTS:
 * 1. Server-Authoritative: OTP generated exclusively using Node.js crypto.randomInt.
 *    Client input is NEVER trusted for code generation.
 * 2. Zero Plaintext Storage: Only HMAC-SHA256 hashes with per-challenge random salts
 *    are stored in Firestore. Raw OTP is never logged or written to database.
 * 3. Short Expiry (5 Minutes): Challenge documents expire automatically in 300 seconds.
 * 4. Maximum Verification Attempts: Hard cap of 5 incorrect attempts before automatic
 *    permanent challenge invalidation.
 * 5. Single-Use Replay Prevention: Challenge is immediately invalidated upon first
 *    successful verification.
 * 6. Tenant & Phone Binding: Tied cryptographically to businessId and customerPhone.
 * ============================================================================
 */

/**
 * Authoritative retrieval and validation of the OTP Challenge HMAC secret.
 * Enforces:
 * - Must be configured in process.env.OTP_HMAC_SECRET.
 * - Minimum entropy/length validation (at least 16 characters).
 * - Fails closed with descriptive exception; never prints or leaks secret values.
 * - Prohibits default or fallback hardcoded secrets.
 */
export function getOtpHmacSecret(): string {
  const secret = process.env.OTP_HMAC_SECRET;
  if (!secret || typeof secret !== 'string' || secret.trim().length < 16) {
    throw new Error('OTP_HMAC_SECRET is missing or insufficiently secure (minimum 16 characters required).');
  }
  return secret.trim();
}

export interface OtpChallengeRecord {
  id: string;
  businessId: string;
  phoneHash: string;
  otpHash: string;
  salt: string;
  purpose: string;
  status: 'pending' | 'verified' | 'consumed' | 'expired' | 'max_attempts_exceeded' | 'invalidated';
  attempts: number;
  maxAttempts: number;
  createdAt: number;
  expiresAt: number;
  expireAt?: Date;
  verifiedAt?: number | null;
  invalidated: boolean;
  consumed?: boolean;
  consumedAt?: number | null;
  membershipId?: string | null;
}

export interface CreateChallengeResult {
  success: boolean;
  challengeId?: string;
  rawOtpForDispatch?: string; // STRICTLY FOR SERVER-SIDE DISPATCH. NEVER RETURN TO BROWSER.
  expiresAt?: number;
  error?: string;
  rateLimitInfo?: RateLimitResult;
}

export interface VerifyChallengeResult {
  success: boolean;
  verified: boolean;
  error?: string;
  remainingAttempts?: number;
}

/**
 * Cryptographically hashes an OTP using HMAC-SHA256 with per-challenge salt and context binding.
 * Fails closed if OTP_HMAC_SECRET is missing or invalid.
 */
export function hashOtp(options: {
  otp: string;
  salt: string;
  businessId: string;
  phone: string;
  purpose: string;
}): string {
  const secret = getOtpHmacSecret();
  const { otp, salt, businessId, phone, purpose } = options;
  const cleanPhone = normalizePhoneNumber(phone);
  const payload = `${businessId}:${cleanPhone}:${otp.trim()}:${purpose}:${salt}`;
  return crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
}

/**
 * Generates an unpredictable 6-digit OTP code using crypto.randomInt.
 */
export function generateCryptographicOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Creates an authoritative server-side OTP challenge with rate limiting and secure hash storage.
 */
export async function createAuthoritativeOtpChallenge(options: {
  businessId: string;
  phone: string;
  purpose: string;
  clientIp?: string;
  ttlMs?: number;
}): Promise<CreateChallengeResult> {
  const { businessId, phone, purpose, clientIp, ttlMs = 5 * 60 * 1000 } = options;
  const cleanPhone = normalizePhoneNumber(phone);

  if (!businessId || !cleanPhone || cleanPhone.length < 10) {
    return {
      success: false,
      error: 'Invalid business ID or customer phone number.',
    };
  }

  // 1. Enforce distributed rate limiting across phone, business, and IP dimensions
  const rateLimitCheck = await verifyOtpDispatchAllowed({
    phone: cleanPhone,
    businessId,
    clientIp,
    purpose,
  });

  if (!rateLimitCheck.allowed) {
    return {
      success: false,
      error: rateLimitCheck.error || 'OTP dispatch threshold exceeded. Please try again later.',
      rateLimitInfo: rateLimitCheck,
    };
  }

  // 2. Generate secure OTP and challenge parameters
  const now = Date.now();
  const expiresAt = now + ttlMs;

  let rawOtp: string;
  let salt: string;
  let challengeId: string;
  let otpHash: string;
  let phoneHash: string;

  try {
    rawOtp = generateCryptographicOtp();
    salt = crypto.randomBytes(16).toString('hex');
    challengeId = `otp_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;

    otpHash = hashOtp({
      otp: rawOtp,
      salt,
      businessId,
      phone: cleanPhone,
      purpose,
    });

    phoneHash = hashRateLimitKey('phone', cleanPhone);
  } catch (cryptoErr: any) {
    console.error('Failed to create cryptographic challenge (secret configuration error):', cryptoErr?.message);
    return {
      success: false,
      error: 'Security configuration error. Verification challenge aborted.',
    };
  }

  // 3. Persist challenge record in Firestore under protected tenant subcollection
  try {
    const { db } = initializeAdmin();
    const challengeRef = db
      .collection('businesses')
      .doc(businessId)
      .collection('otp_challenges')
      .doc(challengeId);

    await challengeRef.set({
      id: challengeId,
      businessId,
      phoneHash,
      otpHash,
      salt,
      purpose,
      status: 'pending',
      attempts: 0,
      maxAttempts: 5,
      createdAt: now,
      expiresAt,
      expireAt: new Date(expiresAt), // Firestore native TTL compatibility
      verifiedAt: null,
      invalidated: false,
      consumed: false,
      consumedAt: null,
      membershipId: null,
    });

    return {
      success: true,
      challengeId,
      rawOtpForDispatch: rawOtp, // Only to be used immediately by server dispatcher
      expiresAt,
    };
  } catch (error: any) {
    console.error('Failed to store OTP challenge record:', error?.message || error);
    return {
      success: false,
      error: 'Secure verification storage unavailable. Challenge aborted for security.',
    };
  }
}

/**
 * Atomically verifies an OTP challenge with attempt counting and replay prevention.
 */
export async function verifyAuthoritativeOtpChallenge(options: {
  businessId: string;
  phone: string;
  otp: string;
  purpose: string;
  challengeId?: string;
}): Promise<VerifyChallengeResult> {
  const { businessId, phone, otp, purpose, challengeId } = options;
  const cleanPhone = normalizePhoneNumber(phone);

  if (!businessId || !cleanPhone || !otp || typeof otp !== 'string' || otp.trim().length !== 6) {
    return {
      success: false,
      verified: false,
      error: 'Invalid verification parameters. 6-digit code required.',
    };
  }

  const phoneHash = hashRateLimitKey('phone', cleanPhone);
  const now = Date.now();

  try {
    const { db } = initializeAdmin();
    const challengesColl = db.collection('businesses').doc(businessId).collection('otp_challenges');

    // If specific challengeId not provided, look up latest pending challenge for this phone and purpose
    let targetDocRef: FirebaseFirestore.DocumentReference;

    if (challengeId) {
      targetDocRef = challengesColl.doc(challengeId);
    } else {
      const querySnap = await challengesColl
        .where('phoneHash', '==', phoneHash)
        .where('purpose', '==', purpose)
        .where('invalidated', '==', false)
        .orderBy('createdAt', 'desc')
        .limit(1)
        .get();

      if (querySnap.empty) {
        return {
          success: false,
          verified: false,
          error: 'No active verification challenge found for this phone number. Please request a new code.',
        };
      }
      targetDocRef = querySnap.docs[0].ref;
    }

    return await db.runTransaction(async (transaction) => {
      const docSnap = await transaction.get(targetDocRef);

      if (!docSnap.exists) {
        return {
          success: false,
          verified: false,
          error: 'Verification challenge not found or has been removed.',
        };
      }

      const data = docSnap.data() as OtpChallengeRecord;

      // 1. Check Purpose and Phone Hash match
      if (data.phoneHash !== phoneHash || data.purpose !== purpose) {
        return {
          success: false,
          verified: false,
          error: 'Verification context mismatch.',
        };
      }

      // 2. Check Attempt Limit
      if (data.attempts >= data.maxAttempts || data.status === 'max_attempts_exceeded') {
        transaction.update(targetDocRef, {
          status: 'max_attempts_exceeded',
          invalidated: true,
          updatedAt: now,
        });
        return {
          success: false,
          verified: false,
          error: 'Maximum verification attempts exceeded. Code invalidated for security.',
          remainingAttempts: 0,
        };
      }

      // 3. Check Expiry
      if (now > data.expiresAt || data.status === 'expired') {
        transaction.update(targetDocRef, {
          status: 'expired',
          invalidated: true,
          updatedAt: now,
        });
        return {
          success: false,
          verified: false,
          error: 'Verification code has expired. Please request a fresh code.',
        };
      }

      // 4. Check Replay / Previously Verified
      if (data.status === 'verified' || data.invalidated) {
        return {
          success: false,
          verified: false,
          error: 'This verification code has already been used. Please request a new code.',
        };
      }

      // 5. Constant-time hash comparison
      const computedHash = hashOtp({
        otp: otp.trim(),
        salt: data.salt,
        businessId,
        phone: cleanPhone,
        purpose,
      });

      const computedBuf = Buffer.from(computedHash, 'hex');
      const storedBuf = Buffer.from(data.otpHash, 'hex');

      const isMatch =
        computedBuf.length === storedBuf.length &&
        crypto.timingSafeEqual(computedBuf, storedBuf);

      if (isMatch) {
        // Successful verification -> Invalidate immediately against replay
        transaction.update(targetDocRef, {
          status: 'verified',
          invalidated: true,
          verifiedAt: now,
          updatedAt: now,
        });
        return {
          success: true,
          verified: true,
        };
      }

      // Failed attempt -> Increment attempt counter
      const newAttempts = data.attempts + 1;
      const isExceeded = newAttempts >= data.maxAttempts;

      transaction.update(targetDocRef, {
        attempts: newAttempts,
        status: isExceeded ? 'max_attempts_exceeded' : 'pending',
        invalidated: isExceeded,
        lastFailedAttemptAt: now,
        updatedAt: now,
      });

      const remaining = Math.max(0, data.maxAttempts - newAttempts);
      return {
        success: false,
        verified: false,
        remainingAttempts: remaining,
        error: isExceeded
          ? 'Too many incorrect attempts. Verification code has been locked.'
          : `Invalid verification code. ${remaining} attempt(s) remaining.`,
      };
    });
  } catch (error: any) {
    console.error('OTP verification transaction error:', error?.message || error);
    return {
      success: false,
      verified: false,
      error: 'Verification service error. Please try again.',
    };
  }
}

/**
 * Atomically validates that an OTP challenge was successfully verified, has not been
 * consumed, and belongs to the specified business, phone, and purpose.
 * Marks the challenge as consumed within the provided Firestore transaction or creates one.
 * Prevents challenge replay across multiple membership issuances.
 */
export async function consumeVerifiedOtpChallenge(options: {
  businessId: string;
  phone: string;
  challengeId: string;
  purpose: string;
  membershipId?: string;
  transaction?: FirebaseFirestore.Transaction;
}): Promise<{ success: boolean; error?: string }> {
  const { businessId, phone, challengeId, purpose, membershipId, transaction: externalTx } = options;
  const cleanPhone = normalizePhoneNumber(phone);

  if (!businessId || !cleanPhone || !challengeId) {
    return { success: false, error: 'Missing challenge verification parameters.' };
  }

  const phoneHash = hashRateLimitKey('phone', cleanPhone);
  const now = Date.now();
  const { db } = initializeAdmin();
  const docRef = db.collection('businesses').doc(businessId).collection('otp_challenges').doc(challengeId);

  const executeConsumption = async (tx: FirebaseFirestore.Transaction) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      return { success: false, error: 'Verification challenge document not found.' };
    }

    const data = snap.data() as OtpChallengeRecord;

    // 1. Verify Purpose and Phone Hash match
    if (data.phoneHash !== phoneHash || data.purpose !== purpose) {
      return { success: false, error: 'Challenge context mismatch (phone or purpose).' };
    }

    // 2. Must be in 'verified' status
    if (data.status !== 'verified') {
      return {
        success: false,
        error: data.status === 'consumed' || data.consumed === true
          ? 'Challenge has already been consumed for membership issuance.'
          : 'Challenge has not been verified with the correct OTP.',
      };
    }

    // 3. Must not have been consumed
    if (data.consumed) {
      return { success: false, error: 'Challenge has already been consumed for membership issuance.' };
    }

    // 4. Must be claimed within 10 minutes of verification
    const verifiedAt = Number(data.verifiedAt) || Number(data.createdAt) || 0;
    if (now - verifiedAt > 10 * 60 * 1000) {
      tx.update(docRef, { status: 'expired', invalidated: true, updatedAt: now });
      return { success: false, error: 'Verified challenge has expired (10-minute issuance window exceeded).' };
    }

    // Atomically mark consumed
    tx.update(docRef, {
      status: 'consumed',
      consumed: true,
      consumedAt: now,
      membershipId: membershipId || null,
      updatedAt: now,
    });

    return { success: true };
  };

  if (externalTx) {
    return await executeConsumption(externalTx);
  }

  return await db.runTransaction(executeConsumption);
}

/**
 * P2 — Expired Challenge Cleanup
 * Provides safe in-memory/batch cleanup for expired challenge documents.
 * Compatible with Firestore native TTL (`expireAt` field) or on-demand execution.
 * Requires zero paid infrastructure.
 */
export async function cleanupExpiredOtpChallenges(businessId: string): Promise<{
  deletedCount: number;
}> {
  if (!businessId) return { deletedCount: 0 };
  const now = Date.now();
  try {
    const { db } = initializeAdmin();
    const expiredSnap = await db
      .collection('businesses')
      .doc(businessId)
      .collection('otp_challenges')
      .where('expiresAt', '<', now)
      .limit(50)
      .get();

    if (expiredSnap.empty) return { deletedCount: 0 };

    const batch = db.batch();
    expiredSnap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();

    return { deletedCount: expiredSnap.size };
  } catch (err: any) {
    console.warn(`cleanupExpiredOtpChallenges notice for business ${businessId}:`, err?.message);
    return { deletedCount: 0 };
  }
}

