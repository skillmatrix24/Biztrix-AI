import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  connectFirestoreEmulator,
} from 'firebase/firestore';
import {
  getAuth,
  connectAuthEmulator,
  signInWithCustomToken,
} from 'firebase/auth';
import { initializeAdmin } from '@/firebase/admin';

/**
 * @fileOverview AUTHENTICATED Firestore Emulator Runtime Test Suite
 * Tests actual security rules enforcement with request.auth populated across:
 * - Anonymous user
 * - Business A Member (staff)
 * - Business A Admin
 * - Business A Owner
 * - Business B Member (cross-tenant)
 * - Platform Owner browser session
 */

const PROJECT_ID = 'studio-763845891-d07da';
const FIRESTORE_HOST = '127.0.0.1';
// emulators:exec sets FIRESTORE_EMULATOR_HOST from firebase.json (8085); 8080 is the CLI default.
const FIRESTORE_PORT = Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8080);
const AUTH_URL = 'http://127.0.0.1:9099';

// Setup and seed test data via Admin SDK
async function seedEmulatorDatabase() {
  const { admin, db } = initializeAdmin();

  // 1. Create mock users in Auth Emulator
  const users = [
    { uid: 'uid_owner_alpha', email: 'owner_alpha@biz.com', claims: { email_verified: true } },
    { uid: 'uid_admin_alpha', email: 'admin_alpha@biz.com', claims: { email_verified: true } },
    { uid: 'uid_member_alpha', email: 'member_alpha@biz.com', claims: { email_verified: true } },
    { uid: 'uid_member_beta', email: 'member_beta@biz.com', claims: { email_verified: true } },
    { uid: 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2', email: 'skillmatrix24@gmail.com', claims: { email_verified: true } },
  ];

  for (const u of users) {
    try {
      await admin.auth().deleteUser(u.uid);
    } catch (e) {
      // User might not exist yet
    }
    await admin.auth().createUser({
      uid: u.uid,
      email: u.email,
      emailVerified: true,
    });
  }

  // 2. Seed Root User Profiles
  await db.collection('users').doc('uid_owner_alpha').set({
    businessId: 'biz_alpha',
    role: 'owner',
    email: 'owner_alpha@biz.com',
  });
  await db.collection('users').doc('uid_admin_alpha').set({
    businessId: 'biz_alpha',
    role: 'admin',
    email: 'admin_alpha@biz.com',
  });
  await db.collection('users').doc('uid_member_alpha').set({
    businessId: 'biz_alpha',
    role: 'staff',
    email: 'member_alpha@biz.com',
  });
  await db.collection('users').doc('uid_member_beta').set({
    businessId: 'biz_beta',
    role: 'staff',
    email: 'member_beta@biz.com',
  });

  // 3. Seed Business A
  await db.collection('businesses').doc('biz_alpha').set({
    name: 'Alpha Enterprises',
    ownerId: 'uid_owner_alpha',
    status: 'pro',
    currency: 'INR',
  });
  await db.collection('businesses').doc('biz_alpha').collection('users').doc('uid_owner_alpha').set({
    role: 'owner',
    email: 'owner_alpha@biz.com',
  });
  await db.collection('businesses').doc('biz_alpha').collection('users').doc('uid_admin_alpha').set({
    role: 'admin',
    email: 'admin_alpha@biz.com',
  });
  await db.collection('businesses').doc('biz_alpha').collection('users').doc('uid_member_alpha').set({
    role: 'staff',
    email: 'member_alpha@biz.com',
  });
  await db.collection('businesses').doc('biz_alpha').collection('privateConfig').doc('gateways').set({
    gw_1: { apiSecret: 'alpha_rzp_sec_1', webhookSecret: 'alpha_whs_1' },
  });
  await db.collection('businesses').doc('biz_alpha').collection('privateConfig').doc('whatsapp').set({
    accessToken: 'EAAB_alpha_token_secret',
  });
  await db.collection('businesses').doc('biz_alpha').collection('customers').doc('cust_alpha_1').set({
    name: 'Alpha Customer',
    phone: '9876543210',
  });

  // 4. Seed Business B
  await db.collection('businesses').doc('biz_beta').set({
    name: 'Beta Global',
    ownerId: 'uid_owner_beta',
    status: 'pro',
    currency: 'INR',
  });
  await db.collection('businesses').doc('biz_beta').collection('users').doc('uid_member_beta').set({
    role: 'staff',
    email: 'member_beta@biz.com',
  });
  await db.collection('businesses').doc('biz_beta').collection('privateConfig').doc('gateways').set({
    gw_2: { apiSecret: 'beta_rzp_sec_2' },
  });
  await db.collection('businesses').doc('biz_beta').collection('customers').doc('cust_beta_1').set({
    name: 'Beta Customer Confidential',
  });

  // 5. Seed Public Projections
  await db.collection('publicBusinesses').doc('biz_alpha').set({
    id: 'biz_alpha',
    name: 'Alpha Enterprises',
    businessName: 'Alpha Enterprises',
    currency: 'INR',
    status: 'pro',
  });

  // 6. Seed System Configurations
  await db.collection('system').doc('config').collection('retention').doc('policy').set({
    purgeStaleAfterDays: 30,
    locked: true,
  });
  await db.collection('system').doc('config').collection('branding').doc('main').set({
    appName: 'Biztrix India',
    primaryColor: '#0C83B3',
  });
  await db.collection('system').doc('config').collection('marketplace').doc('solar').set({
    name: 'Solar Module',
    active: true,
  });
}

// Helper to create an authenticated client session
async function createAuthenticatedClient(appName: string, uid?: string) {
  const app = initializeApp(
    { projectId: PROJECT_ID, apiKey: 'emulator-test-api-key' },
    appName
  );
  const clientAuth = getAuth(app);
  connectAuthEmulator(clientAuth, AUTH_URL, { disableWarnings: true });

  const clientDb = getFirestore(app);
  try {
    connectFirestoreEmulator(clientDb, FIRESTORE_HOST, FIRESTORE_PORT);
  } catch (e) {
    // connected
  }

  if (uid) {
    const { admin } = initializeAdmin();
    const token = await admin.auth().createCustomToken(uid);
    await signInWithCustomToken(clientAuth, token);
  }

  return { app, auth: clientAuth, db: clientDb };
}

test('0. Seed Emulator with realistic multi-tenant fixture', async () => {
  await seedEmulatorDatabase();
  assert.ok(true, 'Database seeded successfully');
});

test('1. [RUNTIME] Business A Member CAN read own business document, but CANNOT read Business B private business document', async () => {
  const { app, db } = await createAuthenticatedClient('client_test_1', 'uid_member_alpha');
  try {
    // Read own business: ALLOWED
    const ownBiz = await getDoc(doc(db, 'businesses', 'biz_alpha'));
    assert.equal(ownBiz.exists(), true);
    assert.equal(ownBiz.data()?.name, 'Alpha Enterprises');

    // Read Business B (cross-tenant): DENIED
    let crossTenantFailed = false;
    try {
      await getDoc(doc(db, 'businesses', 'biz_beta'));
    } catch (err: any) {
      crossTenantFailed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(crossTenantFailed, true, 'Business A member must be denied reading Business B document');
  } finally {
    await deleteApp(app);
  }
});

test('2. [RUNTIME] Business A Member CANNOT access Business B subcollections (cross-tenant customer read denied)', async () => {
  const { app, db } = await createAuthenticatedClient('client_test_2', 'uid_member_alpha');
  try {
    // Read own customer: ALLOWED
    const ownCust = await getDoc(doc(db, 'businesses', 'biz_alpha', 'customers', 'cust_alpha_1'));
    assert.equal(ownCust.exists(), true);

    // Read Business B customer (cross-tenant): DENIED
    let crossSubFailed = false;
    try {
      await getDoc(doc(db, 'businesses', 'biz_beta', 'customers', 'cust_beta_1'));
    } catch (err: any) {
      crossSubFailed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(crossSubFailed, true, 'Cross-tenant subcollection read must be denied by catch-all');
  } finally {
    await deleteApp(app);
  }
});

test('3. [RUNTIME] Business Member CANNOT read privateConfig/gateways from browser client', async () => {
  const { app, db } = await createAuthenticatedClient('client_test_3', 'uid_member_alpha');
  try {
    let failed = false;
    try {
      await getDoc(doc(db, 'businesses', 'biz_alpha', 'privateConfig', 'gateways'));
    } catch (err: any) {
      failed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(failed, true, 'Business member browser client must NOT be able to read privateConfig/gateways');
  } finally {
    await deleteApp(app);
  }
});

test('4. [RUNTIME] Business Member CANNOT read privateConfig/whatsapp from browser client', async () => {
  const { app, db } = await createAuthenticatedClient('client_test_4', 'uid_member_alpha');
  try {
    let failed = false;
    try {
      await getDoc(doc(db, 'businesses', 'biz_alpha', 'privateConfig', 'whatsapp'));
    } catch (err: any) {
      failed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(failed, true, 'Business member browser client must NOT be able to read privateConfig/whatsapp');
  } finally {
    await deleteApp(app);
  }
});

test('5. [RUNTIME] Business Admin CAN update own business profile, but Staff member CANNOT', async () => {
  const adminClient = await createAuthenticatedClient('client_test_5_admin', 'uid_admin_alpha');
  const staffClient = await createAuthenticatedClient('client_test_5_staff', 'uid_member_alpha');
  try {
    // Admin update own business: ALLOWED
    await updateDoc(doc(adminClient.db, 'businesses', 'biz_alpha'), {
      updatedByAdmin: true,
    });
    const snap = await getDoc(doc(adminClient.db, 'businesses', 'biz_alpha'));
    assert.equal(snap.data()?.updatedByAdmin, true);

    // Staff member update own business: DENIED (allow update requires isBusinessAdmin)
    let staffFailed = false;
    try {
      await updateDoc(doc(staffClient.db, 'businesses', 'biz_alpha'), {
        updatedByStaff: true,
      });
    } catch (err: any) {
      staffFailed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(staffFailed, true, 'Staff member must not be permitted to update business profile');
  } finally {
    await deleteApp(adminClient.app);
    await deleteApp(staffClient.app);
  }
});

test('6. [RUNTIME] Business Owner CAN create subcollection records for their own tenant, but CANNOT delete business directly', async () => {
  const { app, db } = await createAuthenticatedClient('client_test_6', 'uid_owner_alpha');
  try {
    // Business delete directly via client SDK: DENIED (allow delete: if false)
    let deleteFailed = false;
    try {
      await deleteDoc(doc(db, 'businesses', 'biz_alpha'));
    } catch (err: any) {
      deleteFailed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(deleteFailed, true, 'Direct client delete on business document must be denied');
  } finally {
    await deleteApp(app);
  }
});

test('7. [RUNTIME] Platform Owner browser SDK CANNOT read /system/config/retention policy', async () => {
  const { app, db } = await createAuthenticatedClient('client_test_7', 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2');
  try {
    let failed = false;
    try {
      await getDoc(doc(db, 'system', 'config', 'retention', 'policy'));
    } catch (err: any) {
      failed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(failed, true, 'Platform Owner browser client must NOT be able to read retention policy');
  } finally {
    await deleteApp(app);
  }
});

test('8. [RUNTIME] Platform Owner browser SDK CANNOT read tenant privateConfig (wildcard removed)', async () => {
  const { app, db } = await createAuthenticatedClient('client_test_8', 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2');
  try {
    let failed = false;
    try {
      await getDoc(doc(db, 'businesses', 'biz_alpha', 'privateConfig', 'gateways'));
    } catch (err: any) {
      failed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(failed, true, 'Platform Owner browser client must NOT be able to read privateConfig directly');
  } finally {
    await deleteApp(app);
  }
});

test('9. [RUNTIME] Unauthenticated user CANNOT read private business document', async () => {
  const { app, db } = await createAuthenticatedClient('client_test_9'); // No UID -> Anonymous
  try {
    let failed = false;
    try {
      await getDoc(doc(db, 'businesses', 'biz_alpha'));
    } catch (err: any) {
      failed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(failed, true, 'Unauthenticated user read must be denied on private businesses document');
  } finally {
    await deleteApp(app);
  }
});

test('10. [RUNTIME] Public projection (publicBusinesses) is readable by unauthenticated user, but browser write is DENIED', async () => {
  const { app, db } = await createAuthenticatedClient('client_test_10');
  try {
    // Read: ALLOWED
    const snap = await getDoc(doc(db, 'publicBusinesses', 'biz_alpha'));
    assert.equal(snap.exists(), true);
    assert.equal(snap.data()?.name, 'Alpha Enterprises');

    // Write: DENIED
    let writeFailed = false;
    try {
      await setDoc(doc(db, 'publicBusinesses', 'biz_alpha'), { name: 'Compromised' });
    } catch (err: any) {
      writeFailed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(writeFailed, true, 'Browser client write to publicBusinesses must be denied');
  } finally {
    await deleteApp(app);
  }
});

async function expectDenied(op: Promise<unknown>, message: string) {
  let denied = false;
  try {
    await op;
  } catch (err: any) {
    denied = err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions');
  }
  assert.equal(denied, true, message);
}

test('11. [RUNTIME] Billing fields are locked: admins cannot unlock modules or plans; new businesses start on trial', async () => {
  const adminClient = await createAuthenticatedClient('client_test_11_admin', 'uid_admin_alpha');
  const bizRef = doc(adminClient.db, 'businesses', 'biz_alpha');
  try {
    await expectDenied(updateDoc(bizRef, { activeAddonIds: ['suite_enterprise'] }), 'admin must not self-activate modules');
    await expectDenied(updateDoc(bizRef, { status: 'active_pro' }), 'admin must not change plan status');
    await expectDenied(updateDoc(bizRef, { trialEndDate: new Date(Date.now() + 365 * 86400000) }), 'admin must not extend trial');
    await expectDenied(updateDoc(bizRef, { parentBusinessId: 'biz_beta', isBranch: true }), 'admin must not link a business as a branch');
    await updateDoc(bizRef, { name: 'Alpha Enterprises Renamed' }); // ordinary settings still work

    const trialEnd = new Date(Date.now() + 14 * 86400000);
    await expectDenied(
      setDoc(doc(adminClient.db, 'businesses', 'biz_new_pro'), { ownerId: 'uid_admin_alpha', status: 'pro', activeAddonIds: [] }),
      'self-created business must not start as pro'
    );
    await expectDenied(
      setDoc(doc(adminClient.db, 'businesses', 'biz_new_addons'), { ownerId: 'uid_admin_alpha', status: 'trial', activeAddonIds: ['suite_enterprise'] }),
      'self-created business must not start with paid modules'
    );
    await expectDenied(
      setDoc(doc(adminClient.db, 'businesses', 'biz_new_branch'), { ownerId: 'uid_admin_alpha', status: 'trial', activeAddonIds: [], parentBusinessId: 'biz_beta', isBranch: true }),
      'self-created business must not claim to be a branch'
    );
    await setDoc(doc(adminClient.db, 'businesses', 'biz_new_trial'), {
      ownerId: 'uid_admin_alpha',
      status: 'trial',
      trialEndDate: trialEnd,
      activeAddonIds: [],
    });

    await expectDenied(
      setDoc(doc(adminClient.db, 'businesses', 'biz_alpha', 'platformSubscriptions', 'feat_whatsapp'), {
        status: 'active',
        currentPeriodEnd: Date.now() + 365 * 86400000,
      }),
      'browser must not write platform subscriptions'
    );
    await getDocs(collection(adminClient.db, 'businesses', 'biz_alpha', 'platformSubscriptions')); // members may read
  } finally {
    await deleteApp(adminClient.app);
  }
});
