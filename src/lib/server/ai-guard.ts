import { initializeAdmin } from '@/firebase/admin';
import { PLATFORM_OWNER_EMAILS, PLATFORM_OWNER_UIDS } from '@/lib/platform-owner';
import { isModuleUnlocked, type ModuleRequirement } from '@/lib/module-entitlement';
import { sharedRateLimitAllows } from '@/lib/server/rate-limit';

/** Each AI call costs Gemini money, so callers are capped per user. */
export const AI_LIMIT = { maxRequests: 30, windowMs: 10 * 60 * 1000 };

const localHits = new Map<string, number[]>();

/** Per-instance cap that works even before RATE_LIMIT_HMAC_SECRET is set. */
export function localAiLimitAllows(uid: string, now = Date.now()): boolean {
  const recent = (localHits.get(uid) || []).filter((t) => now - t < AI_LIMIT.windowMs);
  if (recent.length >= AI_LIMIT.maxRequests) {
    localHits.set(uid, recent);
    return false;
  }
  recent.push(now);
  localHits.set(uid, recent);
  return true;
}

/**
 * Verifies the caller's ID token, that their business has one of the needed modules
 * (`needs` empty = any signed-in business member), and the per-user AI rate limit.
 * Throws a short error code the browser can show.
 */
export async function requireAiAccess(
  idToken: string,
  needs: ModuleRequirement[],
  opts: { ownerOnly?: boolean } = {}
): Promise<void> {
  if (!idToken) throw new Error('UNAUTHORIZED');
  const { admin, db } = initializeAdmin();
  let decoded;
  try {
    decoded = await admin.auth().verifyIdToken(idToken);
  } catch {
    throw new Error('UNAUTHORIZED');
  }
  const email = decoded.email_verified ? String(decoded.email || '').toLowerCase() : '';
  const isOwner = PLATFORM_OWNER_EMAILS.includes(email) || PLATFORM_OWNER_UIDS.includes(decoded.uid);

  if (opts.ownerOnly) {
    if (!isOwner) throw new Error('FORBIDDEN');
  } else if (!isOwner) {
    const profile = (await db.collection('users').doc(decoded.uid).get()).data();
    const businessId = profile?.businessId;
    if (!businessId) throw new Error('FORBIDDEN');
    const business = (await db.collection('businesses').doc(String(businessId)).get()).data();
    if (!business) throw new Error('FORBIDDEN');
    if (needs.length && !needs.some((n) => isModuleUnlocked(business.activeAddonIds || [], business.status, n))) {
      throw new Error('MODULE_LOCKED');
    }
  }

  if (!localAiLimitAllows(decoded.uid) || !(await sharedRateLimitAllows('ai_user', decoded.uid, AI_LIMIT))) {
    throw new Error('AI_RATE_LIMITED: Too many AI requests. Please wait a few minutes.');
  }
}
