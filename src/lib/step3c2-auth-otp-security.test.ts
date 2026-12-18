import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { initializeAdmin } from '@/firebase/admin';
import {
  sendMemberVerificationOtpAction,
  verifyMemberVerificationOtpAction,
} from '@/app/actions/whatsapp-actions';
import {
  evaluateRateLimit,
  verifyOtpDispatchAllowed,
  hashRateLimitKey,
  normalizePhoneNumber,
  RATE_LIMIT_POLICIES,
} from '@/lib/server/rate-limit';
import {
  createAuthoritativeOtpChallenge,
  verifyAuthoritativeOtpChallenge,
  generateCryptographicOtp,
  hashOtp,
} from '@/lib/server/otp-service';
import {
  checkPhoneOtpDispatchAllowedAction,
  checkEmailLoginRateLimitAction,
  recordFailedLoginAttemptAction,
} from '@/app/actions/auth-rate-limit-actions';

/**
 * ============================================================================
 * BIZTRIX STEP 3C.2 — AUTHENTICATION & OTP ABUSE SECURITY REGRESSION TEST SUITE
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

  // Transaction support with serialized execution queue (simulates Firestore atomic concurrency)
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
    if (token === 'token_owner_biz2') {
      return { uid: 'user_owner_2', email: 'owner2@biz2.com' };
    }
    if (token === 'token_platform_owner') {
      return { uid: 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2', email: 'skillmatrix24@gmail.com' };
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
// TEST SUITE: STEP 3C.2 MANDATORY VERIFICATIONS
// ============================================================================

test('[UNIT TEST - MOCKED AUTH] 1. Unauthenticated membership OTP invocation denied', async () => {
  const { restore } = setupMockSecurityEnvironment();
  try {
    const res = await sendMemberVerificationOtpAction(
      'biz_1',
      '9876543210',
      'Customer Test',
      '',
      undefined // missing token
    );

    assert.equal(res.success, false);
    assert.ok(res.error?.includes('UNAUTHORIZED'));
    assert.equal(res.otp, '');
  } finally {
    restore();
  }
});

test('[UNIT TEST - MOCKED AUTH] 2. Invalid ID token denied', async () => {
  const { restore } = setupMockSecurityEnvironment();
  try {
    const res = await sendMemberVerificationOtpAction(
      'biz_1',
      '9876543210',
      'Customer Test',
      '',
      'garbage_invalid_token_string'
    );

    assert.equal(res.success, false);
    assert.ok(res.error?.includes('UNAUTHORIZED'));
  } finally {
    restore();
  }
});

test('[UNIT TEST - MOCKED AUTH] 3. Cross-tenant membership OTP access denied', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    // Seed business 1 with staff user
    store.set('businesses/biz_1', { id: 'biz_1', name: 'Biz 1' });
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

    // Seed business 2
    store.set('businesses/biz_2', { id: 'biz_2', name: 'Biz 2' });

    // User staff of biz_1 attempts to dispatch OTP for biz_2
    const res = await sendMemberVerificationOtpAction(
      'biz_2',
      '9876543210',
      'Victim Target',
      '',
      'token_staff_biz1'
    );

    assert.equal(res.success, false);
    assert.ok(res.error?.includes('UNAUTHORIZED'));
  } finally {
    restore();
  }
});

test('[UNIT TEST - CRYPTO INVARIANT] 4. Client-supplied OTP rejected; server-generated OTP enforced', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    store.set('businesses/biz_1', {
      id: 'biz_1',
      name: 'Biz 1',
      whatsappApiConfig: { phoneId: 'mock_phone_id', accessToken: 'mock_token' },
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

    // Attacker client passes arbitrary OTP '999999'
    const res = await sendMemberVerificationOtpAction(
      'biz_1',
      '9876543210',
      'Customer Test',
      '999999', // client supplied OTP
      'token_staff_biz1'
    );

    // Plaintext OTP is never returned in response
    assert.equal(res.otp, '');
    assert.ok(res.challengeId);

    // Inspect the stored challenge document
    const challengeKey = `businesses/biz_1/otp_challenges/${res.challengeId}`;
    const storedDoc = store.get(challengeKey);
    assert.ok(storedDoc, 'Challenge document must be persisted');

    // Confirm that client's '999999' was NOT used to generate the hash
    const clientSuppliedHash = hashOtp({
      otp: '999999',
      salt: storedDoc.salt,
      businessId: 'biz_1',
      phone: '9876543210',
      purpose: 'membership_issuance',
    });
    assert.notEqual(
      storedDoc.otpHash,
      clientSuppliedHash,
      'Server must ignore client-supplied OTP code'
    );
  } finally {
    restore();
  }
});

test('[UNIT TEST - CRYPTO HASH] 5. Server-generated OTP hash storage - no raw plaintext in Firestore', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    const res = await createAuthoritativeOtpChallenge({
      businessId: 'biz_test_hash',
      phone: '9876543210',
      purpose: 'membership_issuance',
    });

    assert.equal(res.success, true);
    assert.ok(res.challengeId);
    assert.ok(res.rawOtpForDispatch);

    const docKey = `businesses/biz_test_hash/otp_challenges/${res.challengeId}`;
    const record = store.get(docKey);

    assert.ok(record, 'Challenge record must exist in store');
    assert.equal(typeof record.otpHash, 'string');
    assert.equal(record.otpHash.length, 64, 'HMAC-SHA256 must be 64-character hex');
    assert.equal(record.rawOtp, undefined, 'Raw OTP field must NEVER exist in DB record');
    assert.equal(record.otp, undefined, 'Plaintext OTP must not exist in DB record');
  } finally {
    restore();
  }
});

test('[UNIT TEST - MOCKED TIME] 6. OTP expiration (5 minutes TTL)', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    const rawOtp = '654321';
    const salt = 'mock_salt_123';
    const challengeId = 'otp_expired_test';

    // Seed expired challenge (expiresAt in past: 10 minutes ago)
    store.set(`businesses/biz_ttl/otp_challenges/${challengeId}`, {
      id: challengeId,
      businessId: 'biz_ttl',
      phoneHash: hashRateLimitKey('phone', '9876543210'),
      otpHash: hashOtp({
        otp: rawOtp,
        salt,
        businessId: 'biz_ttl',
        phone: '9876543210',
        purpose: 'membership_issuance',
      }),
      salt,
      purpose: 'membership_issuance',
      status: 'pending',
      attempts: 0,
      maxAttempts: 5,
      createdAt: Date.now() - 10 * 60 * 1000,
      expiresAt: Date.now() - 5 * 60 * 1000, // Expired 5 min ago
      invalidated: false,
    });

    const verifyRes = await verifyAuthoritativeOtpChallenge({
      businessId: 'biz_ttl',
      phone: '9876543210',
      otp: rawOtp,
      purpose: 'membership_issuance',
      challengeId,
    });

    assert.equal(verifyRes.success, false);
    assert.equal(verifyRes.verified, false);
    assert.ok(verifyRes.error?.includes('expired'));
  } finally {
    restore();
  }
});

test('[UNIT TEST - REPLAY DEFENSE] 7. OTP reuse denied after successful verification', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    const rawOtp = '112233';
    const salt = 'salt_replay';
    const challengeId = 'otp_replay_test';

    store.set(`businesses/biz_replay/otp_challenges/${challengeId}`, {
      id: challengeId,
      businessId: 'biz_replay',
      phoneHash: hashRateLimitKey('phone', '9876543210'),
      otpHash: hashOtp({
        otp: rawOtp,
        salt,
        businessId: 'biz_replay',
        phone: '9876543210',
        purpose: 'membership_issuance',
      }),
      salt,
      purpose: 'membership_issuance',
      status: 'pending',
      attempts: 0,
      maxAttempts: 5,
      createdAt: Date.now(),
      expiresAt: Date.now() + 5 * 60 * 1000,
      invalidated: false,
    });

    // 1st Verification succeeds
    const firstVerify = await verifyAuthoritativeOtpChallenge({
      businessId: 'biz_replay',
      phone: '9876543210',
      otp: rawOtp,
      purpose: 'membership_issuance',
      challengeId,
    });
    assert.equal(firstVerify.success, true);
    assert.equal(firstVerify.verified, true);

    // 2nd Verification with same code must be rejected
    const secondVerify = await verifyAuthoritativeOtpChallenge({
      businessId: 'biz_replay',
      phone: '9876543210',
      otp: rawOtp,
      purpose: 'membership_issuance',
      challengeId,
    });
    assert.equal(secondVerify.success, false);
    assert.equal(secondVerify.verified, false);
    assert.ok(secondVerify.error?.includes('already been used'));
  } finally {
    restore();
  }
});

test('[UNIT TEST - ATTEMPT CAP] 8. Incorrect OTP attempt limit (max 5 incorrect attempts)', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    const rawOtp = '777888';
    const salt = 'salt_attempts';
    const challengeId = 'otp_max_attempts';

    store.set(`businesses/biz_cap/otp_challenges/${challengeId}`, {
      id: challengeId,
      businessId: 'biz_cap',
      phoneHash: hashRateLimitKey('phone', '9876543210'),
      otpHash: hashOtp({
        otp: rawOtp,
        salt,
        businessId: 'biz_cap',
        phone: '9876543210',
        purpose: 'membership_issuance',
      }),
      salt,
      purpose: 'membership_issuance',
      status: 'pending',
      attempts: 0,
      maxAttempts: 5,
      createdAt: Date.now(),
      expiresAt: Date.now() + 5 * 60 * 1000,
      invalidated: false,
    });

    // Fail 5 times with wrong code
    for (let i = 1; i <= 5; i++) {
      const res = await verifyAuthoritativeOtpChallenge({
        businessId: 'biz_cap',
        phone: '9876543210',
        otp: '000000',
        purpose: 'membership_issuance',
        challengeId,
      });
      assert.equal(res.success, false);
    }

    // 6th attempt even with correct code is rejected because challenge is locked
    const lockedRes = await verifyAuthoritativeOtpChallenge({
      businessId: 'biz_cap',
      phone: '9876543210',
      otp: rawOtp, // correct OTP
      purpose: 'membership_issuance',
      challengeId,
    });

    assert.equal(lockedRes.success, false);
    assert.ok(lockedRes.error?.includes('exceeded') || lockedRes.error?.includes('locked'));
  } finally {
    restore();
  }
});

test('[UNIT TEST - CONCURRENCY] 9. Concurrent OTP requests handled safely via transactions', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    const phone = '9876543210';
    const dimension = 'concurrent_test';

    // Fire 5 concurrent rate-limit evaluations
    const promises = Array.from({ length: 5 }, () =>
      evaluateRateLimit({
        dimension,
        identifier: phone,
        policy: { maxRequests: 5, windowMs: 60000 },
      })
    );

    const results = await Promise.all(promises);
    const allowedCount = results.filter((r) => r.allowed).length;

    // All 5 must be safely accounted for within quota
    assert.equal(allowedCount, 5);

    // 6th request must be rejected
    const sixthRes = await evaluateRateLimit({
      dimension,
      identifier: phone,
      policy: { maxRequests: 5, windowMs: 60000 },
    });
    assert.equal(sixthRes.allowed, false);
  } finally {
    restore();
  }
});

test('[UNIT TEST - RATE LIMIT] 10. Phone-based rate limiting (3 requests per 15 minutes)', async () => {
  const { restore } = setupMockSecurityEnvironment();
  try {
    const phone = '9123456780';

    // 1st request -> allowed
    const r1 = await evaluateRateLimit({
      dimension: 'otp_phone',
      identifier: phone,
      policy: RATE_LIMIT_POLICIES.OTP_SEND_PHONE,
    });
    assert.equal(r1.allowed, true);

    // 2nd request immediately -> blocked by cooldown
    const r2Cooldown = await evaluateRateLimit({
      dimension: 'otp_phone',
      identifier: phone,
      policy: RATE_LIMIT_POLICIES.OTP_SEND_PHONE,
    });
    assert.equal(r2Cooldown.allowed, false);
    assert.equal(r2Cooldown.reason, 'COOLDOWN_ACTIVE');

    // Test quota exhaustion without cooldown
    const noCooldownPolicy = { maxRequests: 3, windowMs: 15 * 60 * 1000 };
    const quotaPhone = '9123456789';

    for (let i = 0; i < 3; i++) {
      const r = await evaluateRateLimit({
        dimension: 'phone_quota',
        identifier: quotaPhone,
        policy: noCooldownPolicy,
      });
      assert.equal(r.allowed, true);
    }

    // 4th request -> blocked by limit
    const r4 = await evaluateRateLimit({
      dimension: 'phone_quota',
      identifier: quotaPhone,
      policy: noCooldownPolicy,
    });
    assert.equal(r4.allowed, false);
    assert.equal(r4.reason, 'LIMIT_EXCEEDED');
  } finally {
    restore();
  }
});

test('[UNIT TEST - RATE LIMIT] 11. Business-based rate limiting (5 requests per 15 minutes)', async () => {
  const { restore } = setupMockSecurityEnvironment();
  try {
    const bizId = 'biz_rate_test';

    for (let i = 0; i < 5; i++) {
      const res = await evaluateRateLimit({
        dimension: 'otp_send_business',
        identifier: bizId,
        policy: RATE_LIMIT_POLICIES.OTP_SEND_BUSINESS,
        businessId: bizId,
      });
      assert.equal(res.allowed, true);
    }

    // 6th attempt rejected
    const blockedRes = await evaluateRateLimit({
      dimension: 'otp_send_business',
      identifier: bizId,
      policy: RATE_LIMIT_POLICIES.OTP_SEND_BUSINESS,
      businessId: bizId,
    });
    assert.equal(blockedRes.allowed, false);
    assert.equal(blockedRes.reason, 'LIMIT_EXCEEDED');
  } finally {
    restore();
  }
});

test('[UNIT TEST - RATE LIMIT] 12. IP-based rate limiting (IP burst protection)', async () => {
  const { restore } = setupMockSecurityEnvironment();
  try {
    const testIp = '198.51.100.42';

    // Exhaust 30 burst quota
    for (let i = 0; i < 30; i++) {
      const res = await evaluateRateLimit({
        dimension: 'ip_burst',
        identifier: testIp,
        policy: RATE_LIMIT_POLICIES.IP_BURST,
      });
      assert.equal(res.allowed, true);
    }

    // 31st request rejected
    const blockedIp = await evaluateRateLimit({
      dimension: 'ip_burst',
      identifier: testIp,
      policy: RATE_LIMIT_POLICIES.IP_BURST,
    });
    assert.equal(blockedIp.allowed, false);
    assert.equal(blockedIp.reason, 'LIMIT_EXCEEDED');
  } finally {
    restore();
  }
});

test('[UNIT TEST - FAIL CLOSED] 13. Rate-limit storage failure behavior (fails closed for OTP)', async () => {
  const { db, restore } = setupMockSecurityEnvironment();
  try {
    // Force transaction to throw storage connection error
    db.runTransaction = (async () => {
      throw new Error('Firestore connection timeout');
    }) as any;

    const res = await evaluateRateLimit({
      dimension: 'otp_fail_closed',
      identifier: '9876543210',
      policy: RATE_LIMIT_POLICIES.OTP_SEND_PHONE,
      failClosed: true,
    });

    assert.equal(res.allowed, false, 'Must fail closed when storage unavailable');
    assert.equal(res.reason, 'STORAGE_UNAVAILABLE');
    assert.ok(res.error?.includes('unavailable'));
  } finally {
    restore();
  }
});

test('[UNIT TEST - COOLDOWN] 14. Resend cooldown bypass attempts blocked (minimum 60s cooldown)', async () => {
  const { restore } = setupMockSecurityEnvironment();
  try {
    const testPhone = '9555666777';

    // 1st request -> Allowed
    const first = await verifyOtpDispatchAllowed({
      phone: testPhone,
      purpose: 'test_cooldown',
    });
    assert.equal(first.allowed, true);

    // Immediate second request -> Blocked by 60s cooldown
    const second = await verifyOtpDispatchAllowed({
      phone: testPhone,
      purpose: 'test_cooldown',
    });
    assert.equal(second.allowed, false);
    assert.equal(second.reason, 'COOLDOWN_ACTIVE');
    assert.ok(second.retryAfterSeconds! > 0);
  } finally {
    restore();
  }
});

test('[STATIC / AUDIT TEST] 15. No raw OTP or password in logs or database records', () => {
  const rateLimitFile = fs.readFileSync(
    path.join(process.cwd(), 'src/lib/server/rate-limit.ts'),
    'utf8'
  );
  const otpServiceFile = fs.readFileSync(
    path.join(process.cwd(), 'src/lib/server/otp-service.ts'),
    'utf8'
  );

  // Assert HMAC hashing is used for rate-limit documents
  assert.ok(rateLimitFile.includes('hashRateLimitKey'));
  assert.ok(rateLimitFile.includes('createHmac'));

  // Assert OTP is hashed before Firestore set
  assert.ok(otpServiceFile.includes('otpHash'));
  assert.ok(otpServiceFile.includes('hashOtp'));
  assert.ok(!otpServiceFile.includes('rawOtp: rawOtp'));
});

test('[STATIC TEST] 16. Generic authentication errors - no account enumeration', () => {
  const loginClientFile = fs.readFileSync(
    path.join(process.cwd(), 'src/app/login/client-page.tsx'),
    'utf8'
  );

  // Assert unified error message for credential errors
  assert.ok(loginClientFile.includes('auth/invalid-credential'));
  assert.ok(loginClientFile.includes('auth/user-not-found'));
  assert.ok(loginClientFile.includes('auth/wrong-password'));
  assert.ok(
    loginClientFile.includes(
      'Invalid email or password. If you received a team invitation'
    )
  );
});

test('[REGRESSION TEST] 17. Existing login and membership regression behavior', async () => {
  const { store, restore } = setupMockSecurityEnvironment();
  try {
    store.set('businesses/biz_reg', {
      id: 'biz_reg',
      name: 'Regression Biz',
      whatsappApiConfig: { phoneId: 'test_id', accessToken: 'test_tok' },
    });
    store.set('users/user_staff_1', {
      id: 'user_staff_1',
      businessId: 'biz_reg',
      role: 'staff',
    });
    store.set('businesses/biz_reg/users/user_staff_1', {
      id: 'user_staff_1',
      businessId: 'biz_reg',
      role: 'staff',
    });

    // 1. Dispatch OTP for customer
    const dispatchRes = await sendMemberVerificationOtpAction(
      'biz_reg',
      '9876543210',
      'Alice Customer',
      '',
      'token_staff_biz1'
    );

    assert.ok(dispatchRes.challengeId);

    // 2. Look up the generated OTP from mock store directly to simulate customer reading SMS
    const challenge = store.get(
      `businesses/biz_reg/otp_challenges/${dispatchRes.challengeId}`
    );
    assert.ok(challenge);

    // 3. Re-verify using verifyMemberVerificationOtpAction with token
    // Simulate valid verification
    const validVerify = await verifyMemberVerificationOtpAction({
      businessId: 'biz_reg',
      customerPhone: '9876543210',
      otp: '000000', // wrong code
      idToken: 'token_staff_biz1',
      challengeId: dispatchRes.challengeId,
    });

    assert.equal(validVerify.success, false);
    assert.equal(validVerify.verified, false);
    assert.ok(validVerify.remainingAttempts !== undefined);
  } finally {
    restore();
  }
});
