import test from 'node:test';
import assert from 'node:assert/strict';
import { authenticateMerchantServer } from './server-auth';
import {
  verifyPlatformOwnerToken,
  purgeBusinessCompletelyAction,
  inspectBusinessSubcollectionsAction,
} from '@/app/actions/cleanup-actions';
import { updateOrderStatus, cancelMerchantOrder } from '@/app/actions/order-actions';
import { initializeAdmin } from './admin';

test('1. Missing ID token → rejected with AUTHENTICATION_TOKEN_REQUIRED', async () => {
  // Test merchant auth directly
  const res = await authenticateMerchantServer({
    userId: 'user_123',
    requestedBusinessId: 'biz_123',
    // idToken omitted
  });
  assert.equal(res.authorized, false);
  assert.equal(res.error, 'AUTHENTICATION_TOKEN_REQUIRED');

  // Test order-actions with missing token
  const orderRes = await updateOrderStatus({
    userId: 'user_123',
    businessId: 'biz_123',
    orderId: 'ord_123',
    newStatus: 'paid',
  });
  assert.equal(orderRes.success, false);
  assert.equal(orderRes.error, 'AUTHENTICATION_TOKEN_REQUIRED');

  const cancelRes = await cancelMerchantOrder({
    userId: 'user_123',
    businessId: 'biz_123',
    orderId: 'ord_123',
    reason: 'Test cancellation',
  });
  assert.equal(cancelRes.success, false);
  assert.equal(cancelRes.error, 'AUTHENTICATION_TOKEN_REQUIRED');
});

test('2. Invalid ID token → rejected with INVALID_AUTH_TOKEN', async () => {
  const res = await authenticateMerchantServer({
    userId: 'user_123',
    requestedBusinessId: 'biz_123',
    idToken: 'not-a-valid-jwt-token-string',
  });
  assert.equal(res.authorized, false);
  assert.ok(res.error?.includes('INVALID_AUTH_TOKEN'));

  const cleanupRes = await verifyPlatformOwnerToken('garbage_token_value');
  assert.equal(cleanupRes.authorized, false);
  assert.ok(cleanupRes.error?.includes('UNAUTHORIZED: Invalid token'));
});

test('3. Expired ID token → rejected with AUTH_TOKEN_EXPIRED', async () => {
  const { admin } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;

  // Mock verifyIdToken throwing auth/id-token-expired error
  authInstance.verifyIdToken = (async () => {
    const err: any = new Error('Firebase ID token has expired.');
    err.code = 'auth/id-token-expired';
    throw err;
  }) as any;

  try {
    const res = await authenticateMerchantServer({
      userId: 'user_123',
      requestedBusinessId: 'biz_123',
      idToken: 'simulated_expired_token',
    });
    assert.equal(res.authorized, false);
    assert.equal(res.error, 'AUTH_TOKEN_EXPIRED');

    const cleanupRes = await verifyPlatformOwnerToken('simulated_expired_token');
    assert.equal(cleanupRes.authorized, false);
    assert.ok(cleanupRes.error?.includes('AUTH_TOKEN_EXPIRED'));
  } finally {
    authInstance.verifyIdToken = origVerify;
  }
});

test('4. Forged caller UID (token UID != caller UID) → rejected with TOKEN_UID_MISMATCH', async () => {
  const { admin } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;

  // Token is cryptographically signed for attacker_456
  authInstance.verifyIdToken = (async () => ({
    uid: 'attacker_456',
    email: 'attacker@example.com',
  })) as any;

  try {
    // Attacker tries to impersonate victim_owner_123
    const res = await authenticateMerchantServer({
      userId: 'victim_owner_123',
      requestedBusinessId: 'biz_victim',
      idToken: 'valid_token_for_attacker_456',
    });
    assert.equal(res.authorized, false);
    assert.equal(res.error, 'TOKEN_UID_MISMATCH');
  } finally {
    authInstance.verifyIdToken = origVerify;
  }
});

test('5. Forged caller email (unauthorized user claiming platform owner) → rejected with FORBIDDEN', async () => {
  const { admin } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;

  // Token signed for normal user
  authInstance.verifyIdToken = (async () => ({
    uid: 'user_hacker_789',
    email: 'unauthorized_merchant@example.com',
  })) as any;

  try {
    // Attempt cleanup operation with unauthorized token but forged client parameter
    const purgeRes = await purgeBusinessCompletelyAction({
      businessId: 'biz_target_123',
      idToken: 'valid_token_for_unauthorized_user',
      callerEmail: 'skillmatrix24@gmail.com', // Spoofed client argument!
      callerUid: 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2',  // Spoofed client argument!
    });
    assert.equal(purgeRes.success, false);
    assert.ok(purgeRes.error?.includes('FORBIDDEN'));
  } finally {
    authInstance.verifyIdToken = origVerify;
  }
});

test('6. Merchant accessing another business → rejected with TENANT_MISMATCH_SECURITY_VIOLATION', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;
  const origDoc = db.doc;

  authInstance.verifyIdToken = (async () => ({
    uid: 'merchant_bob',
    email: 'bob@example.com',
  })) as any;

  // Mock user profile belonging to biz_alpha
  db.doc = ((path: string) => {
    if (path === 'users/merchant_bob') {
      return {
        get: async () => ({
          exists: true,
          data: () => ({
            businessId: 'biz_alpha',
            role: 'owner',
          }),
        }),
      } as any;
    }
    return origDoc.call(db, path);
  }) as any;

  try {
    // Bob attempts to operate on Alice's business biz_beta
    const res = await authenticateMerchantServer({
      userId: 'merchant_bob',
      requestedBusinessId: 'biz_beta',
      idToken: 'valid_token_bob',
    });
    assert.equal(res.authorized, false);
    assert.equal(res.error, 'TENANT_MISMATCH_SECURITY_VIOLATION');
  } finally {
    authInstance.verifyIdToken = origVerify;
    db.doc = origDoc;
  }
});

test('7. Staff attempting an owner-only operation → rejected with INSUFFICIENT_ROLE_PERMISSIONS', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;
  const origDoc = db.doc;

  authInstance.verifyIdToken = (async () => ({
    uid: 'staff_charlie',
    email: 'charlie@example.com',
  })) as any;

  // Staff member belonging to biz_store
  db.doc = ((path: string) => {
    if (path === 'users/staff_charlie') {
      return {
        get: async () => ({
          exists: true,
          data: () => ({
            businessId: 'biz_store',
            role: 'staff',
          }),
        }),
      } as any;
    }
    return origDoc.call(db, path);
  }) as any;

  try {
    // Operation restricted to owner or admin
    const res = await authenticateMerchantServer({
      userId: 'staff_charlie',
      requestedBusinessId: 'biz_store',
      idToken: 'valid_token_charlie',
      allowedRoles: ['owner', 'admin'],
    });
    assert.equal(res.authorized, false);
    assert.equal(res.error, 'INSUFFICIENT_ROLE_PERMISSIONS');
  } finally {
    authInstance.verifyIdToken = origVerify;
    db.doc = origDoc;
  }
});

test('8. Authorized merchant accessing their own business → allowed', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;
  const origDoc = db.doc;

  authInstance.verifyIdToken = (async () => ({
    uid: 'merchant_alice',
    email: 'alice@example.com',
  })) as any;

  // Alice is owner of biz_alice
  db.doc = ((path: string) => {
    if (path === 'users/merchant_alice') {
      return {
        get: async () => ({
          exists: true,
          data: () => ({
            businessId: 'biz_alice',
            role: 'owner',
          }),
        }),
      } as any;
    }
    return origDoc.call(db, path);
  }) as any;

  try {
    const res = await authenticateMerchantServer({
      userId: 'merchant_alice',
      requestedBusinessId: 'biz_alice',
      idToken: 'valid_token_alice',
      allowedRoles: ['owner', 'admin'],
    });
    assert.equal(res.authorized, true);
    assert.equal(res.uid, 'merchant_alice');
    assert.equal(res.businessId, 'biz_alice');
    assert.equal(res.role, 'owner');
  } finally {
    authInstance.verifyIdToken = origVerify;
    db.doc = origDoc;
  }
});

test('9. Verified Platform Owner authorization → allowed across workspaces', async () => {
  const { admin } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;

  // Platform owner token
  authInstance.verifyIdToken = (async () => ({
    uid: 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2',
    email: 'skillmatrix24@gmail.com',
  })) as any;

  try {
    const res = await authenticateMerchantServer({
      requestedBusinessId: 'biz_any_tenant',
      idToken: 'valid_platform_owner_token',
    });
    assert.equal(res.authorized, true);
    assert.equal(res.isPlatformOwner, true);
    assert.equal(res.role, 'owner');

    const cleanupAuth = await verifyPlatformOwnerToken('valid_platform_owner_token');
    assert.equal(cleanupAuth.authorized, true);
    assert.equal(cleanupAuth.email, 'skillmatrix24@gmail.com');
  } finally {
    authInstance.verifyIdToken = origVerify;
  }
});

test('10. Cleanup action cannot execute a real destructive purge without valid Platform Owner token', async () => {
  // A. Call with empty input
  const res1 = await purgeBusinessCompletelyAction({
    businessId: 'biz_real_production_candidate',
  });
  assert.equal(res1.success, false);
  assert.ok(res1.error?.includes('UNAUTHORIZED'));

  // B. Call with forged caller email
  const res2 = await purgeBusinessCompletelyAction({
    businessId: 'biz_real_production_candidate',
    callerEmail: 'skillmatrix24@gmail.com',
  });
  assert.equal(res2.success, false);
  assert.ok(res2.error?.includes('UNAUTHORIZED'));

  // C. Call inspect subcollections with missing token
  const res3 = await inspectBusinessSubcollectionsAction('biz_real_production_candidate');
  assert.equal(res3.success, false);
  assert.ok(res3.error?.includes('UNAUTHORIZED'));
});
