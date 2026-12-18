import { initializeAdmin } from '@/firebase/admin';
import { isPermissionDeniedError, restGetDoc } from '@/firebase/firestore-rest';

export interface AuthTenantResult {
  authorized: boolean;
  uid?: string;
  email?: string;
  businessId?: string;
  role?: string;
  isPlatformOwner?: boolean;
  useRestFallback?: boolean;
  error?: string;
}

export const PLATFORM_OWNER_EMAILS = [
  "skillmatrix24@gmail.com",
  "gw7infra@gmail.com",
];

export const PLATFORM_OWNER_UIDS = [
  "sEM5J1HuMCW8RbBTbvnJ5EwaDYA2",
  "jA4htunMjSVcMBpRuzfSx8yooHC2",
];

/**
 * Hardened Server-Side Authentication & Tenant Isolation Engine
 * 
 * 1. Requires valid Firebase ID token by default for protected operations.
 * 2. Cryptographically verifies token via Firebase Admin SDK (never trusts client assertions).
 * 3. Derives caller UID and email strictly from the verified token payload.
 * 4. Strictly prevents caller UID forgery (rejects mismatch if client passes userId).
 * 5. Enforces server-side tenant isolation and RBAC role validation.
 */
export async function authenticateMerchantServer(options: {
  userId?: string;
  requestedBusinessId?: string;
  idToken?: string;
  allowedRoles?: string[];
  requireIdToken?: boolean;
  checkRevoked?: boolean;
}): Promise<AuthTenantResult> {
  const {
    userId,
    requestedBusinessId,
    idToken,
    allowedRoles = ['owner', 'admin', 'manager', 'staff'],
    requireIdToken = true,
    checkRevoked = false,
  } = options;

  if (requireIdToken && (!idToken || typeof idToken !== 'string' || !idToken.trim())) {
    return { authorized: false, error: 'AUTHENTICATION_TOKEN_REQUIRED' };
  }

  const { admin, db } = initializeAdmin();

  let verifiedUid: string | undefined = undefined;
  let verifiedEmail: string | undefined = undefined;
  let emailVerified = false;

  if (idToken) {
    try {
      const decoded = await admin.auth().verifyIdToken(idToken, checkRevoked);
      
      // Prevent client-supplied UID spoofing: if client passes userId, it MUST match token's uid
      if (userId && decoded.uid !== userId) {
        return { authorized: false, error: 'TOKEN_UID_MISMATCH' };
      }
      
      // Identity derived STRICTLY from verified token
      verifiedUid = decoded.uid;
      verifiedEmail = decoded.email ? String(decoded.email).toLowerCase().trim() : undefined;
      emailVerified = decoded.email_verified === true;
    } catch (e: any) {
      const code = e?.code || '';
      if (code === 'auth/id-token-expired') {
        return { authorized: false, error: 'AUTH_TOKEN_EXPIRED' };
      }
      if (code === 'auth/id-token-revoked') {
        return { authorized: false, error: 'AUTH_TOKEN_REVOKED' };
      }
      return { authorized: false, error: `INVALID_AUTH_TOKEN: ${e?.message || 'Verification failed'}` };
    }
  } else if (!requireIdToken) {
    verifiedUid = userId;
  }

  if (!verifiedUid) {
    return { authorized: false, error: 'MISSING_AUTHENTICATION_CONTEXT' };
  }

  // Check Platform Owner privilege via verified credentials
  const isPlatformOwner = Boolean(
    // Matches firestore.rules: an email only grants owner rights once verified.
    (emailVerified && verifiedEmail && PLATFORM_OWNER_EMAILS.includes(verifiedEmail)) ||
    (verifiedUid && PLATFORM_OWNER_UIDS.includes(verifiedUid))
  );

  if (isPlatformOwner) {
    return {
      authorized: true,
      uid: verifiedUid,
      email: verifiedEmail,
      businessId: requestedBusinessId || 'platform_root',
      role: 'owner',
      isPlatformOwner: true,
      useRestFallback: false,
    };
  }

  let userData: Record<string, any> | undefined;
  let useRestFallback = false;

  try {
    const userSnap = await db.doc(`users/${verifiedUid}`).get();
    if (!userSnap.exists) {
      return { authorized: false, error: 'USER_PROFILE_NOT_FOUND' };
    }
    userData = userSnap.data();
  } catch (err: any) {
    if (isPermissionDeniedError(err)) {
      try {
        const restSnap = await restGetDoc(`users/${verifiedUid}`, idToken);
        if (!restSnap.exists) {
          return { authorized: false, error: 'USER_PROFILE_NOT_FOUND' };
        }
        userData = restSnap.data();
        useRestFallback = true;
      } catch (restErr: any) {
        return { authorized: false, error: `FIRESTORE_ACCESS_ERROR: ${restErr.message}` };
      }
    } else {
      return { authorized: false, error: `FIRESTORE_ACCESS_ERROR: ${err.message}` };
    }
  }

  const userBusinessId = userData?.businessId || userData?.tenantId;
  if (!userBusinessId) {
    return { authorized: false, error: 'NO_TENANT_LINKED' };
  }

  if (requestedBusinessId && userBusinessId !== requestedBusinessId) {
    return { authorized: false, error: 'TENANT_MISMATCH_SECURITY_VIOLATION' };
  }

  const role = String(userData?.role || 'staff').toLowerCase();
  const normalizedAllowedRoles = allowedRoles.map((r) => r.toLowerCase());
  if (!normalizedAllowedRoles.includes(role)) {
    return { authorized: false, error: 'INSUFFICIENT_ROLE_PERMISSIONS' };
  }

  return {
    authorized: true,
    uid: verifiedUid,
    email: verifiedEmail,
    businessId: userBusinessId,
    role,
    isPlatformOwner: false,
    useRestFallback,
  };
}

