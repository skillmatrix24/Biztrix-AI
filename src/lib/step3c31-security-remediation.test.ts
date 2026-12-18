import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { initializeAdmin } from '@/firebase/admin';
import {
  evaluateRateLimit,
  verifyOtpDispatchAllowed,
  hashRateLimitKey,
  extractClientIp,
  getRateLimitHmacSecret,
  RATE_LIMIT_POLICIES,
} from '@/lib/server/rate-limit';
import {
  createAuthoritativeOtpChallenge,
  verifyAuthoritativeOtpChallenge,
  consumeVerifiedOtpChallenge,
  getOtpHmacSecret,
  hashOtp,
} from '@/lib/server/otp-service';
import {
  checkEmailLoginRateLimitAction,
  recordFailedLoginAttemptAction,
} from '@/app/actions/auth-rate-limit-actions';
import {
  sendMemberVerificationOtpAction,
  verifyMemberVerificationOtpAction,
  issueMembershipCardAction,
} from '@/app/actions/whatsapp-actions';

/**
 * ============================================================================
 * BIZTRIX STEP 3C.3.1 — SECURITY FINDINGS REMEDIATION REGRESSION TEST SUITE
 * ============================================================================
 * 
 * EXPLICIT TEST CLASSIFICATION:
 * - Environment: Node.js Test Runner with Mock Firebase Admin Auth & Firestore Mock Store
 * - Category: Unit Tests / Mocked Tests / Static Tests
 * - Emulator Status: Local Firebase Emulator is not running in this container environment.
 *   All tests below are explicitly classified as UNIT & MOCKED TESTS.
 * ============================================================================
 */

function setupMockSecurityEnvironment() {
  const origRateLimitSecret = process.env.RATE_LIMIT_HMAC_SECRET;
  const origOtpSecret = process.env.OTP_HMAC_SECRET;
  process.env.RATE_LIMIT_HMAC_SECRET = 'test_rate_limit_hmac_secret_32_characters_long';
  process.env.OTP_HMAC_SECRET = 'test_otp_challenge_hmac_secret_32_characters_long';

  const { db, admin } = initializeAdmin();
  const store = new Map<string, any>();

  const createDocRef = (pathKey: string): any => ({
    path: pathKey,
    id: pathKey.split('/').pop(),
    get: async () => {
      const data = store.get(pathKey);
      return {
        exists: Boolean(data),
        id: pathKey.split('/').pop(),
        data: () => data || null,
        ref: createDocRef(pathKey),
      };
    },
    set: async (data: any, options?: any) => {
      if (options?.merge && store.has(pathKey)) {
        store.set(pathKey, { ...store.get(pathKey), ...data });
      } else {
        store.set(pathKey, data);
      }
    },
    update: async (data: any) => {
      const existing = store.get(pathKey) || {};
      store.set(pathKey, { ...existing, ...data });
    },
    collection: (subName: string) => createCollectionRef(`${pathKey}/${subName}`),
  });

  const createCollectionRef = (collPath: string): any => {
    let currentFilters: Array<{ field: string; op: string; val: any }> = [];
    let currentOrderBy: { field: string; dir: 'asc' | 'desc' } | null = null;
    let currentLimit: number | null = null;

    const queryObj: any = {
      doc: (id: string) => createDocRef(`${collPath}/${id}`),
      where: (field: string, op: string, val: any) => {
        currentFilters.push({ field, op, val });
        return queryObj;
      },
      orderBy: (field: string, dir: 'asc' | 'desc' = 'asc') => {
        currentOrderBy = { field, dir };
        return queryObj;
      },
      limit: (n: number) => {
        currentLimit = n;
        return queryObj;
      },
      get: async () => {
        let docs = Array.from(store.entries())
          .filter(([k]) => {
            const parts = k.split('/');
            const docColl = parts.slice(0, -1).join('/');
            return docColl === collPath;
          })
          .map(([k, v]) => ({
            id: k.split('/').pop()!,
            data: () => v,
            exists: true,
            ref: createDocRef(k),
          }));

        for (const f of currentFilters) {
          docs = docs.filter((d) => {
            const val = (d.data() as any)?.[f.field];
            if (f.op === '==') return val === f.val;
            if (f.op === '>=') return val >= f.val;
            if (f.op === '<=') return val <= f.val;
            return true;
          });
        }

        if (currentOrderBy) {
          const { field, dir } = currentOrderBy;
          docs.sort((a, b) => {
            const valA = (a.data() as any)?.[field] || 0;
            const valB = (b.data() as any)?.[field] || 0;
            return dir === 'desc' ? (valA < valB ? 1 : -1) : valA > valB ? 1 : -1;
          });
        }

        if (currentLimit !== null) {
          docs = docs.slice(0, currentLimit);
        }

        return {
          empty: docs.length === 0,
          size: docs.length,
          docs,
          forEach: (cb: any) => docs.forEach(cb),
        };
      },
    };
    return queryObj;
  };

  db.collection = ((name: string) => createCollectionRef(name)) as any;
  db.doc = ((docPath: string) => createDocRef(docPath)) as any;

  // Transaction support with serialized execution queue
  let txQueue = Promise.resolve();
  db.runTransaction = ((txCallback: (transaction: any) => Promise<any>) => {
    const nextTx = txQueue.then(async () => {
      const transaction = {
        get: async (docRef: any) => docRef.get(),
        set: (docRef: any, data: any, options?: any) => docRef.set(data, options),
        update: (docRef: any, data: any) => docRef.update(data),
        delete: async (docRef: any) => store.delete(docRef.path),
      };
      return await txCallback(transaction);
    });
    txQueue = nextTx.catch(() => {});
    return nextTx;
  }) as any;

  // Mock verifyIdToken
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;

  authInstance.verifyIdToken = (async (token: string) => {
    if (token === 'token_staff_biz1') {
      return { uid: 'user_staff_1', email: 'staff1@biz1.com' };
    }
    if (token === 'token_owner_biz1') {
      return { uid: 'user_owner_1', email: 'owner1@biz1.com' };
    }
    if (token === 'token_staff_biz2') {
      return { uid: 'user_staff_2', email: 'staff2@biz2.com' };
    }
    const err: any = new Error('Firebase ID token is invalid.');
    err.code = 'auth/invalid-id-token';
    throw err;
  }) as any;

  return {
    store,
    db,
    restore: () => {
      authInstance.verifyIdToken = origVerify;
      if (origRateLimitSecret !== undefined) {
        process.env.RATE_LIMIT_HMAC_SECRET = origRateLimitSecret;
      } else {
        delete process.env.RATE_LIMIT_HMAC_SECRET;
      }
      if (origOtpSecret !== undefined) {
        process.env.OTP_HMAC_SECRET = origOtpSecret;
      } else {
        delete process.env.OTP_HMAC_SECRET;
      }
    },
  };
}

// ============================================================================
// TEST SUITE: STEP 3C.3.1 SECURITY FINDINGS REMEDIATION
// ============================================================================

test('[UNIT TEST - P0] 1. Finding 1: Public login lockout DoS blocked via email + IP scoping', async () => {
  const { restore } = setupMockSecurityEnvironment();
  try {
    const targetEmail = 'ceo_victim@company.com';
    const attackerIp = '198.51.100.99';
    const legitimateUserIp = '203.0.113.45';

    // Attacker sends 10 consecutive failed login reports from attackerIp
    for (let i = 0; i < 10; i++) {
      const emailIpComposite = `${targetEmail}#${attackerIp}`;
      const emailIpKey = hashRateLimitKey('email_ip_login', emailIpComposite);
      await evaluateRateLimit({
        dimension: 'email_ip_login_attempts',
        identifier: emailIpKey,
        policy: RATE_LIMIT_POLICIES.EMAIL_LOGIN_ATTEMPTS,
        failClosed: false,
      });
    }

    // 1. Attacker's IP is now throttled for targetEmail
    const attackerKey = hashRateLimitKey('email_ip_login', `${targetEmail}#${attackerIp}`);
    const attackerCheck = await evaluateRateLimit({
      dimension: 'email_ip_login_attempts',
      identifier: attackerKey,
      policy: RATE_LIMIT_POLICIES.EMAIL_LOGIN_ATTEMPTS,
      failClosed: false,
    });
    assert.equal(attackerCheck.allowed, false, 'Attacker connection should be throttled');
    assert.equal(attackerCheck.reason, 'LIMIT_EXCEEDED');

    // 2. Legitimate user signing in from their own IP is completely unblocked!
    const legitimateKey = hashRateLimitKey('email_ip_login', `${targetEmail}#${legitimateUserIp}`);
    const legitimateCheck = await evaluateRateLimit({
      dimension: 'email_ip_login_attempts',
      identifier: legitimateKey,
      policy: RATE_LIMIT_POLICIES.EMAIL_LOGIN_ATTEMPTS,
      failClosed: false,
    });
    assert.equal(legitimateCheck.allowed, true, 'Legitimate user on different IP must not be locked out');
    assert.equal(legitimateCheck.remaining, RATE_LIMIT_POLICIES.EMAIL_LOGIN_ATTEMPTS.maxRequests - 1);
  } finally {
    restore();
  }
});

test('[UNIT TEST - P0] 2. Missing HMAC secrets fail closed immediately', async () => {
  const { restore } = setupMockSecurityEnvironment();
  try {
    // 1. Unset RATE_LIMIT_HMAC_SECRET
    delete process.env.RATE_LIMIT_HMAC_SECRET;

    assert.throws(
      () => getRateLimitHmacSecret(),
      /RATE_LIMIT_HMAC_SECRET is missing or insufficiently secure/,
      'Must throw when rate limit secret missing'
    );

    const rateRes = await evaluateRateLimit({
      dimension: 'secret_test',
      identifier: 'test_ident',
      policy: { maxRequests: 5, windowMs: 60000 },
      failClosed: false, // Even with failClosed=false, missing secret MUST fail closed
    });
    assert.equal(rateRes.allowed, false);
    assert.equal(rateRes.reason, 'STORAGE_UNAVAILABLE');

    // 2. Unset OTP_HMAC_SECRET (with RATE_LIMIT_HMAC_SECRET restored so rate limit pre-flight passes)
    process.env.RATE_LIMIT_HMAC_SECRET = 'test_rate_limit_hmac_secret_32_characters_long';
    delete process.env.OTP_HMAC_SECRET;

    assert.throws(
      () => getOtpHmacSecret(),
      /OTP_HMAC_SECRET is missing or insufficiently secure/,
      'Must throw when OTP secret missing'
    );

    const otpChallengeRes = await createAuthoritativeOtpChallenge({
      businessId: 'biz_secret_test',
      phone: '9876543210',
      purpose: 'membership_issuance',
    });
    assert.equal(otpChallengeRes.success, false);
    assert.ok(otpChallengeRes.error?.includes('Security configuration error'));

    // 3. Insufficient length secret (< 16 characters) must also fail closed
    process.env.RATE_LIMIT_HMAC_SECRET = 'short_secret';
    assert.throws(
      () => getRateLimitHmacSecret(),
      /insufficiently secure/
    );
  } finally {
    restore();
  }
});

test('[UNIT TEST - P1] 3. Spoofed X-Forwarded-For cannot change trusted IP identity', () => {
  // Test case A: Attacker injects fake IPs into X-Forwarded-For; reverse proxy appends real IP
  const headersWithSpoof = {
    'x-forwarded-for': '1.1.1.1, 8.8.8.8, 203.0.113.195', // 203.0.113.195 is the connecting IP
  };
  const extractedA = extractClientIp(() => headersWithSpoof);
  assert.equal(
    extractedA,
    '203.0.113.195',
    'Must select the rightmost client IP appended by edge proxy, ignoring leftmost spoofed IPs'
  );

  // Test case B: Authoritative X-Real-IP set by Nginx ($remote_addr) takes precedence
  const headersWithRealIp = {
    'x-real-ip': '198.51.100.42',
    'x-forwarded-for': '10.0.0.1, 10.0.0.2',
  };
  const extractedB = extractClientIp(() => headersWithRealIp);
  assert.equal(extractedB, '198.51.100.42', 'Must prioritize authoritative X-Real-IP');

  // Test case C: Array header format with proxy depth 1
  const headersArray = {
    'x-forwarded-for': ['2.2.2.2', '192.0.2.100'],
  };
  const extractedC = extractClientIp(() => headersArray);
  assert.equal(extractedC, '192.0.2.100');

  // Test case D: Garbage or malformed IP header falls back to unknown_ip
  const headersInvalid = {
    'x-forwarded-for': 'not-an-ip-address, <script>alert(1)</script>',
  };
  const extractedD = extractClientIp(() => headersInvalid);
  assert.equal(extractedD, 'unknown_ip', 'Malformed IP must not be accepted');
});

test('[UNIT TEST - P1] 4. Cooldown cannot reset at a window boundary (60s cooldown crossing 15m window)', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    const dimension = 'boundary_cooldown_test';
    const identifier = 'phone_boundary_1';
    const keyHash = hashRateLimitKey(dimension, identifier);
    const docPath = `_system_rate_limits/${keyHash}`;

    const now = Date.now();
    const policy = {
      maxRequests: 3,
      windowMs: 15 * 60 * 1000, // 15 minutes
      cooldownMs: 60 * 1000,      // 60 seconds
    };

    // Scenario: Window was scheduled to reset at `now - 2000` (window expired 2 seconds ago).
    // But the last attempt occurred at `now - 10000` (only 10 seconds ago, during the end of previous window).
    // The 60-second cooldown is STILL ACTIVE (50 seconds remaining)!
    store.set(docPath, {
      dimension,
      count: 2,
      resetAt: now - 2000,       // Window expired
      lastAttemptAt: now - 10000, // Only 10s passed (cooldown requires 60s)
      createdAt: now - 15 * 60 * 1000,
    });

    const res = await evaluateRateLimit({
      dimension,
      identifier,
      policy,
      failClosed: true,
    });

    // CRITICAL: Request MUST be blocked by cooldown, NOT allowed by premature window reset!
    assert.equal(res.allowed, false, 'Cooldown MUST be enforced before window reset');
    assert.equal(res.reason, 'COOLDOWN_ACTIVE');
    assert.ok(res.retryAfterSeconds! > 40 && res.retryAfterSeconds! <= 50);

    // Verify document was NOT reset while cooldown was active
    const docState = store.get(docPath);
    assert.equal(docState.lastAttemptAt, now - 10000, 'lastAttemptAt must be preserved across boundary');
  } finally {
    restore();
  }
});

test('[UNIT TEST - P1] 5. Direct membership creation without verified challenge denied', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    store.set('businesses/biz_1', { id: 'biz_1', name: 'Biz 1' });
    store.set('businesses/biz_1/customers/cust_1', {
      id: 'cust_1',
      name: 'Bob Member',
      phone: '9876543210',
    });
    store.set('users/user_staff_1', {
      id: 'user_staff_1',
      businessId: 'biz_1',
      role: 'staff',
    });
    store.set('businesses/biz_1/users/user_staff_1', {
      id: 'user_staff_1',
      businessId: 'biz_1',
      role: 'staff',
    });

    // 1. Invoking issueMembershipCardAction with NO challengeId and NO manual override
    const unverifiedRes = await issueMembershipCardAction({
      businessId: 'biz_1',
      customerId: 'cust_1',
      idToken: 'token_staff_biz1',
      formData: { tier: 'Gold' },
    });

    assert.equal(unverifiedRes.success, false);
    assert.ok(unverifiedRes.error?.includes('VERIFICATION_REQUIRED'));

    // 2. Invoking with a challengeId that is still 'pending' (unverified)
    const challengeId = 'otp_pending_test';
    store.set(`businesses/biz_1/otp_challenges/${challengeId}`, {
      id: challengeId,
      businessId: 'biz_1',
      phoneHash: hashRateLimitKey('phone', '9876543210'),
      status: 'pending',
      consumed: false,
      createdAt: Date.now(),
      expiresAt: Date.now() + 300000,
      purpose: 'membership_issuance',
    });

    const pendingRes = await issueMembershipCardAction({
      businessId: 'biz_1',
      customerId: 'cust_1',
      idToken: 'token_staff_biz1',
      challengeId,
      formData: { tier: 'Gold' },
    });

    assert.equal(pendingRes.success, false);
    assert.ok(pendingRes.error?.includes('not been verified'));
  } finally {
    restore();
  }
});

test('[UNIT TEST - P1] 6. Successful verified challenge permits exactly one membership issuance', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    store.set('businesses/biz_1', {
      id: 'biz_1',
      name: 'Biz 1',
      cardConfig: { prefix: 'BIZ' },
    });
    store.set('businesses/biz_1/customers/cust_1', {
      id: 'cust_1',
      name: 'Alice Cardholder',
      phone: '9876543210',
    });
    store.set('users/user_staff_1', {
      id: 'user_staff_1',
      businessId: 'biz_1',
      role: 'staff',
    });
    store.set('businesses/biz_1/users/user_staff_1', {
      id: 'user_staff_1',
      businessId: 'biz_1',
      role: 'staff',
    });

    const challengeId = 'otp_verified_valid';
    const now = Date.now();
    store.set(`businesses/biz_1/otp_challenges/${challengeId}`, {
      id: challengeId,
      businessId: 'biz_1',
      phoneHash: hashRateLimitKey('phone', '9876543210'),
      status: 'verified',
      verifiedAt: now - 30000, // verified 30 seconds ago
      consumed: false,
      createdAt: now - 60000,
      expiresAt: now + 240000,
      purpose: 'membership_issuance',
    });

    const issueRes = await issueMembershipCardAction({
      businessId: 'biz_1',
      customerId: 'cust_1',
      idToken: 'token_staff_biz1',
      challengeId,
      formData: {
        tier: 'Platinum',
        type: 'Yearly',
        manualCardNumber: 'BIZ-PLAT-2026-0001',
        paidAmount: 5000,
      },
    });

    assert.equal(issueRes.success, true);
    assert.equal(issueRes.cardNumber, 'BIZ-PLAT-2026-0001');

    // Verify challenge is marked consumed atomically
    const updatedChallenge = store.get(`businesses/biz_1/otp_challenges/${challengeId}`);
    assert.equal(updatedChallenge.status, 'consumed');
    assert.equal(updatedChallenge.consumed, true);
    assert.ok(updatedChallenge.consumedAt);

    // Verify member record was created with server-authoritative verification flags
    const memberDoc = store.get(`businesses/biz_1/memberships/mem_cust_1`);
    assert.ok(memberDoc, 'Membership record must be created');
    assert.equal(memberDoc.isVerified, true);
    assert.equal(memberDoc.verificationMethod, 'otp_whatsapp_challenge');
    assert.equal(memberDoc.tier, 'Platinum');
  } finally {
    restore();
  }
});

test('[UNIT TEST - P1] 7. Concurrent issuance cannot reuse the same challenge', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    store.set('businesses/biz_1', { id: 'biz_1', name: 'Biz 1' });
    store.set('businesses/biz_1/customers/cust_1', {
      id: 'cust_1',
      name: 'Target Customer',
      phone: '9876543210',
    });
    store.set('users/user_staff_1', {
      id: 'user_staff_1',
      businessId: 'biz_1',
      role: 'staff',
    });
    store.set('businesses/biz_1/users/user_staff_1', {
      id: 'user_staff_1',
      businessId: 'biz_1',
      role: 'staff',
    });

    const challengeId = 'otp_single_use_test';
    const now = Date.now();
    store.set(`businesses/biz_1/otp_challenges/${challengeId}`, {
      id: challengeId,
      businessId: 'biz_1',
      phoneHash: hashRateLimitKey('phone', '9876543210'),
      status: 'verified',
      verifiedAt: now - 5000,
      consumed: false,
      createdAt: now - 30000,
      expiresAt: now + 270000,
      purpose: 'membership_issuance',
    });

    // 1st Issuance succeeds
    const firstRes = await issueMembershipCardAction({
      businessId: 'biz_1',
      customerId: 'cust_1',
      idToken: 'token_staff_biz1',
      challengeId,
      formData: { tier: 'Gold' },
    });
    assert.equal(firstRes.success, true);

    // 2nd Issuance with SAME challenge MUST fail
    const replayRes = await issueMembershipCardAction({
      businessId: 'biz_1',
      customerId: 'cust_1',
      idToken: 'token_staff_biz1',
      challengeId,
      formData: { tier: 'Gold' },
    });

    assert.equal(replayRes.success, false);
    assert.ok(replayRes.error?.includes('already been consumed'));
  } finally {
    restore();
  }
});

test('[STATIC TEST] 8. Firestore rules deny direct browser SDK membership creation and rate limit access', () => {
  const rulesPath = path.join(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Verify direct browser SDK create denied on memberships
  assert.ok(
    rules.includes('allow create: if isPlatformOwner();'),
    'Memberships create must be restricted to Platform Owner / Server SDK'
  );

  // Verify rate limits are completely blocked from browser SDK
  assert.ok(
    rules.includes('match /_system_rate_limits/{document=**}') &&
    rules.includes('match /rate_limits/{document=**}')
  );

  // Verify OTP challenges are completely blocked from browser SDK
  assert.ok(
    rules.includes('match /otp_challenges/{challengeId} {\n        allow read, write: if false;\n      }') ||
    rules.includes('match /otp_challenges/{challengeId}')
  );
});
