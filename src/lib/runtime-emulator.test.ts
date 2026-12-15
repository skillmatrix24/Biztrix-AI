import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp, FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  terminate,
  connectFirestoreEmulator,
  Firestore,
} from 'firebase/firestore';
import {
  getAuth,
  connectAuthEmulator,
  signInWithCustomToken,
  signOut,
  Auth,
} from 'firebase/auth';
import { initializeAdmin } from '@/firebase/admin';
import {
  getVerifiedLoyaltyMembershipAction,
  verifyAndTrackComplaintAction,
  getVerifiedFeedbackTrackingAction,
  submitSolarServiceRequestAction,
  submitPublicComplaintAction,
  submitPublicFeedbackAction,
} from '@/app/actions/public-service-actions';

/**
 * @fileOverview BIZTRIX - STEP 2B FINAL RUNTIME VERIFICATION GATE
 * Runtime authorization test suite executing against real Firebase Auth and Firestore Emulators
 * with actual firestore.rules loaded.
 * 
 * Tests the 15 mandatory verification cases:
 * 1. Regular staff cannot read cashbook.
 * 2. Business Admin can read authorized cashbook records.
 * 3. Platform Owner can read authorized cashbook records.
 * 4. Regular staff cannot delete invoices.
 * 5. Business Admin cannot delete invoices (restricted to Platform Owner).
 * 6. Platform Owner can delete authorized invoices.
 * 7. Anonymous browser cannot directly create complaints.
 * 8. Anonymous browser cannot directly create feedback.
 * 9. Legitimate complaint server action (submitPublicComplaintAction) succeeds via Admin SDK.
 * 10. Legitimate feedback server action (submitPublicFeedbackAction) succeeds via Admin SDK.
 * 11. Customer A cannot access Customer B's complaint.
 * 12. Customer A cannot access Customer B's feedback.
 * 13. PrivateConfig remains inaccessible.
 * 14. PublicBusinesses remains publicly readable but browser-write-denied.
 * 15. Tenant A cannot access Tenant B's protected records.
 */

const PROJECT_ID = 'studio-763845891-d07da';
const FIRESTORE_PORT = 8085;
const AUTH_PORT = 9099;

let clientApp: FirebaseApp;
let clientDb: Firestore;
let clientAuth: Auth;

let idTokenA: string;
let idTokenB: string;

test.before(async () => {
  const { admin, db } = initializeAdmin();

  // 1. Seed businesses
  const bizId = 'biz_emulator_1';
  const bizId2 = 'biz_emulator_2';

  await db.collection('businesses').doc(bizId).set({
    name: 'Biztrix Emulator Test Business 1',
    ownerId: 'owner_emulator_uid',
    status: 'active',
  });

  await db.collection('businesses').doc(bizId2).set({
    name: 'Biztrix Emulator Test Business 2',
    ownerId: 'owner_tenant_b',
    status: 'active',
  });

  // Seed Users in root /users
  await db.collection('users').doc('staff_uid_1').set({
    businessId: bizId,
    role: 'staff',
    name: 'Regular Staff Member',
  });

  await db.collection('users').doc('admin_uid_1').set({
    businessId: bizId,
    role: 'admin',
    name: 'Business Admin Member',
  });

  await db.collection('users').doc('staff_tenant_b').set({
    businessId: bizId2,
    role: 'staff',
    name: 'Tenant B Staff',
  });

  // Seed Cashbook
  await db.collection('businesses').doc(bizId).collection('cashbook').doc('entry_1').set({
    businessId: bizId,
    amount: 50000,
    type: 'income',
    description: 'VIP Customer Cash Entry',
    category: 'Sales',
  });

  await db.collection('businesses').doc(bizId2).collection('cashbook').doc('entry_2').set({
    businessId: bizId2,
    amount: 80000,
    type: 'income',
    description: 'Tenant B Private Ledger Entry',
  });

  // Seed Invoices
  await db.collection('businesses').doc(bizId).collection('invoices').doc('inv_1').set({
    businessId: bizId,
    invoiceNumber: 'INV-001',
    amount: 15000,
    status: 'issued',
  });

  await db.collection('businesses').doc(bizId).collection('invoices').doc('inv_to_delete').set({
    businessId: bizId,
    invoiceNumber: 'INV-DEL',
    amount: 1000,
    status: 'issued',
  });

  await db.collection('businesses').doc(bizId2).collection('invoices').doc('inv_tenant_b').set({
    businessId: bizId2,
    invoiceNumber: 'INV-TB-01',
    amount: 25000,
    status: 'issued',
  });

  // Seed Tenant B private leads
  await db.collection('businesses').doc(bizId2).collection('leads').doc('lead_tenant_b').set({
    businessId: bizId2,
    name: 'Tenant B Confidential Lead',
    phone: '9991112223',
    status: 'new',
  });

  // Customer A profile
  await db.collection('businesses').doc(bizId).collection('customers').doc('cust_a').set({
    name: 'Customer Alice',
    phone: '9876543210',
    userId: 'user_a_uid',
  });

  // Customer B profile
  await db.collection('businesses').doc(bizId).collection('customers').doc('cust_b').set({
    name: 'Customer Bob',
    phone: '9123456789',
    userId: 'user_b_uid',
  });

  // Memberships
  await db.collection('businesses').doc(bizId).collection('memberships').doc('mem_a').set({
    cardNumber: 'CARD-ALICE-1',
    customerName: 'Customer Alice',
    customerId: 'cust_a',
    phone: '9876543210',
    userId: 'user_a_uid',
    tier: 'Gold',
    rewardPoints: 500,
    walletBalance: 250,
    status: 'active',
    internalNotes: 'Confidential VIP member notes',
  });

  await db.collection('businesses').doc(bizId).collection('memberships').doc('mem_b').set({
    cardNumber: 'CARD-BOB-2',
    customerName: 'Customer Bob',
    customerId: 'cust_b',
    phone: '9123456789',
    userId: 'user_b_uid',
    tier: 'Silver',
    rewardPoints: 100,
    walletBalance: 50,
    status: 'active',
  });

  // Complaints
  await db.collection('businesses').doc(bizId).collection('complaints').doc('tkt_1').set({
    ticketId: 'TKT-100',
    customerName: 'Customer Alice',
    customerPhone: '9876543210',
    customerId: 'cust_a',
    userId: 'user_a_uid',
    subject: 'Rooftop Inverter Offline',
    description: 'System stopped generating at noon',
    category: 'Solar Technical',
    priority: 'high',
    status: 'in-progress',
  });

  // Feedback
  await db.collection('businesses').doc(bizId).collection('feedback').doc('fb_1').set({
    customerName: 'Customer Alice',
    customerContact: '9876543210',
    customerId: 'cust_a',
    userId: 'user_a_uid',
    category: 'Installation Quality',
    rating: 5,
    data: { serviceRating: 'Excellent' },
    status: 'resolved',
    replies: [{ text: 'Thank you for your feedback Alice!', role: 'admin', timestamp: new Date().toISOString() }],
  });

  // Solar Installations
  await db.collection('businesses').doc(bizId).collection('solarInstallations').doc('inst_1').set({
    businessId: bizId,
    customerId: 'cust_a',
    capacityKw: 10,
    systemType: 'On-Grid',
    status: 'active',
  });

  // Cross-tenant installation (belongs to biz_other_tenant)
  await db.collection('businesses').doc('biz_other_tenant').collection('solarInstallations').doc('inst_2').set({
    businessId: 'biz_other_tenant',
    customerId: 'cust_other',
    capacityKw: 5,
    status: 'active',
  });

  // PrivateConfig
  await db.collection('businesses').doc(bizId).collection('privateConfig').doc('razorpay').set({
    keySecret: 'sec_test_secret_key_123',
    webhookSecret: 'whsec_test_webhook_secret_456',
  });

  // PublicBusinesses projection
  await db.collection('publicBusinesses').doc(bizId).set({
    name: 'Biztrix Solar & Retail Demo',
    slug: 'biz-solar-demo',
    phone: '9876543210',
    address: '123 Tech Park, Bengaluru',
    syncedAt: new Date().toISOString(),
  });

  // 2. Client SDK setup & authentication minting
  clientApp = initializeApp({ projectId: PROJECT_ID, apiKey: 'fake-api-key' });
  clientDb = getFirestore(clientApp);
  connectFirestoreEmulator(clientDb, '127.0.0.1', FIRESTORE_PORT);

  clientAuth = getAuth(clientApp);
  connectAuthEmulator(clientAuth, `http://127.0.0.1:${AUTH_PORT}`);

  // Create Alice and Bob auth records
  try {
    await admin.auth().createUser({
      uid: 'user_a_uid',
      phoneNumber: '+919876543210',
      displayName: 'Customer Alice',
    });
  } catch (err: any) {
    if (err.code !== 'auth/uid-already-exists') throw err;
  }

  try {
    await admin.auth().createUser({
      uid: 'user_b_uid',
      phoneNumber: '+919123456789',
      displayName: 'Customer Bob',
    });
  } catch (err: any) {
    if (err.code !== 'auth/uid-already-exists') throw err;
  }

  // Create Alice ID token
  const customTokenA = await admin.auth().createCustomToken('user_a_uid', { phone_number: '+919876543210' });
  const credA = await signInWithCustomToken(clientAuth, customTokenA);
  idTokenA = await credA.user.getIdToken(true);
  await signOut(clientAuth);

  // Create Bob ID token
  const customTokenB = await admin.auth().createCustomToken('user_b_uid', { phone_number: '+919123456789' });
  const credB = await signInWithCustomToken(clientAuth, customTokenB);
  idTokenB = await credB.user.getIdToken(true);
  await signOut(clientAuth);
});

test.after(async () => {
  if (clientDb) {
    await terminate(clientDb);
  }
  if (clientApp) {
    await deleteApp(clientApp);
  }
});

// -----------------------------------------------------------------------------------------
// 15 MANDATORY RUNTIME VERIFICATION TESTS
// -----------------------------------------------------------------------------------------

// 1. Regular staff cannot read cashbook.
test('[EMULATOR RUNTIME] 1. Regular staff cannot read cashbook', async () => {
  const customTokenStaff = await initializeAdmin().admin.auth().createCustomToken('staff_uid_1');
  await signInWithCustomToken(clientAuth, customTokenStaff);

  let denied = false;
  try {
    await getDoc(doc(clientDb, 'businesses', 'biz_emulator_1', 'cashbook', 'entry_1'));
  } catch (err: any) {
    denied = err.code === 'permission-denied' || String(err).includes('permission-denied');
  } finally {
    await signOut(clientAuth);
  }

  assert.equal(denied, true, 'Regular staff member must NOT be allowed to read cashbook/P&L records');
});

// 2. Business Admin can read authorized cashbook records.
test('[EMULATOR RUNTIME] 2. Business Admin can read authorized cashbook records', async () => {
  const customTokenAdmin = await initializeAdmin().admin.auth().createCustomToken('admin_uid_1');
  await signInWithCustomToken(clientAuth, customTokenAdmin);

  let readDoc: any = null;
  try {
    const snap = await getDoc(doc(clientDb, 'businesses', 'biz_emulator_1', 'cashbook', 'entry_1'));
    if (snap.exists()) {
      readDoc = snap.data();
    }
  } finally {
    await signOut(clientAuth);
  }

  assert.ok(readDoc, 'Business Admin must be permitted to read cashbook records');
  assert.equal(readDoc.amount, 50000);
});

// 3. Platform Owner can read authorized cashbook records.
test('[EMULATOR RUNTIME] 3. Platform Owner can read authorized cashbook records', async () => {
  const ownerUid = 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2';
  const customTokenOwner = await initializeAdmin().admin.auth().createCustomToken(ownerUid, { email: 'skillmatrix24@gmail.com', email_verified: true });
  await signInWithCustomToken(clientAuth, customTokenOwner);

  let readDoc: any = null;
  try {
    const snap = await getDoc(doc(clientDb, 'businesses', 'biz_emulator_1', 'cashbook', 'entry_1'));
    if (snap.exists()) {
      readDoc = snap.data();
    }
  } finally {
    await signOut(clientAuth);
  }

  assert.ok(readDoc, 'Platform Owner must be permitted to read cashbook records');
  assert.equal(readDoc.amount, 50000);
});

// 4. Regular staff cannot delete invoices.
test('[EMULATOR RUNTIME] 4. Regular staff cannot delete invoices', async () => {
  const customTokenStaff = await initializeAdmin().admin.auth().createCustomToken('staff_uid_1');
  await signInWithCustomToken(clientAuth, customTokenStaff);

  let denied = false;
  try {
    await deleteDoc(doc(clientDb, 'businesses', 'biz_emulator_1', 'invoices', 'inv_1'));
  } catch (err: any) {
    denied = err.code === 'permission-denied' || String(err).includes('permission-denied');
  } finally {
    await signOut(clientAuth);
  }

  assert.equal(denied, true, 'Regular staff must NOT be permitted to delete statutory tax invoices');
});

// 5. Business Admin cannot delete invoices (restricted to Platform Owner).
test('[EMULATOR RUNTIME] 5. Business Admin cannot delete invoices (restricted to Platform Owner)', async () => {
  const customTokenAdmin = await initializeAdmin().admin.auth().createCustomToken('admin_uid_1');
  await signInWithCustomToken(clientAuth, customTokenAdmin);

  let denied = false;
  try {
    await deleteDoc(doc(clientDb, 'businesses', 'biz_emulator_1', 'invoices', 'inv_1'));
  } catch (err: any) {
    denied = err.code === 'permission-denied' || String(err).includes('permission-denied');
  } finally {
    await signOut(clientAuth);
  }

  assert.equal(denied, true, 'Business Admin must NOT be permitted to delete statutory tax invoices (Platform Owner only)');
});

// 6. Platform Owner can delete authorized invoices.
test('[EMULATOR RUNTIME] 6. Platform Owner can delete authorized invoices', async () => {
  const ownerUid = 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2';
  const customTokenOwner = await initializeAdmin().admin.auth().createCustomToken(ownerUid, { email: 'skillmatrix24@gmail.com', email_verified: true });
  await signInWithCustomToken(clientAuth, customTokenOwner);

  let success = false;
  try {
    await deleteDoc(doc(clientDb, 'businesses', 'biz_emulator_1', 'invoices', 'inv_to_delete'));
    success = true;
  } catch (err: any) {
    success = false;
  } finally {
    await signOut(clientAuth);
  }

  assert.equal(success, true, 'Platform Owner must be permitted to delete invoices');
});

// 7. Anonymous browser cannot directly create complaints.
test('[EMULATOR RUNTIME] 7. Anonymous browser cannot directly create complaints', async () => {
  assert.equal(clientAuth.currentUser, null, 'Client must be unauthenticated');

  let denied = false;
  try {
    await setDoc(doc(clientDb, 'businesses', 'biz_emulator_1', 'complaints', 'tkt_forged_browser'), {
      ticketId: 'FORGED-1',
      subject: 'Forged Complaint Bypass',
      customerName: 'Attacker',
    });
  } catch (err: any) {
    denied = err.code === 'permission-denied' || String(err).includes('permission-denied');
  }

  assert.equal(denied, true, 'Anonymous browser direct write to complaints collection must be denied');
});

// 8. Anonymous browser cannot directly create feedback.
test('[EMULATOR RUNTIME] 8. Anonymous browser cannot directly create feedback', async () => {
  assert.equal(clientAuth.currentUser, null, 'Client must be unauthenticated');

  let denied = false;
  try {
    await setDoc(doc(clientDb, 'businesses', 'biz_emulator_1', 'feedback', 'fb_forged_browser'), {
      rating: 1,
      feedback: 'Forged Feedback Bypass',
      customerName: 'Attacker',
    });
  } catch (err: any) {
    denied = err.code === 'permission-denied' || String(err).includes('permission-denied');
  }

  assert.equal(denied, true, 'Anonymous browser direct write to feedback collection must be denied');
});

// 9. Legitimate complaint server action (submitPublicComplaintAction) succeeds via Admin SDK.
test('[EMULATOR RUNTIME] 9. Legitimate complaint server action (submitPublicComplaintAction) succeeds via Admin SDK', async () => {
  const res = await submitPublicComplaintAction({
    businessId: 'biz_emulator_1',
    formData: {
      customerName: 'Customer Charlie',
      customerPhone: '9888877776',
      subject: 'Inverter Overheating Alert',
      description: 'System reported temperature above 65C during peak generation',
      category: 'Solar Technical',
    },
  });

  assert.equal(res.success, true, `Legitimate server action submission must succeed: ${res.error}`);
  assert.ok(res.ticketId);
  assert.ok(res.docId);

  // Verify in Firestore Admin SDK that the ticket was stored properly
  const { db } = initializeAdmin();
  const ticketSnap = await db.collection('businesses').doc('biz_emulator_1').collection('complaints').doc(res.docId!).get();
  assert.equal(ticketSnap.exists, true);
  assert.equal(ticketSnap.data()?.ticketId, res.ticketId);
  assert.equal(ticketSnap.data()?.customerName, 'Customer Charlie');
  assert.equal(ticketSnap.data()?.status, 'new');
});

// 10. Legitimate feedback server action (submitPublicFeedbackAction) succeeds via Admin SDK.
test('[EMULATOR RUNTIME] 10. Legitimate feedback server action (submitPublicFeedbackAction) succeeds via Admin SDK', async () => {
  const res = await submitPublicFeedbackAction({
    businessId: 'biz_emulator_1',
    formData: {
      customerName: 'Customer Charlie',
      customerContact: '9888877776',
      rating: 5,
      category: 'Installation Quality',
      data: { serviceRating: 'Excellent rooftop cable management' },
    },
  });

  assert.equal(res.success, true, 'Legitimate feedback submission must succeed');
  assert.ok(res.submissionId);

  // Verify in Firestore Admin SDK that feedback was stored properly
  const { db } = initializeAdmin();
  const fbSnap = await db.collection('businesses').doc('biz_emulator_1').collection('feedback').doc(res.submissionId!).get();
  assert.equal(fbSnap.exists, true);
  assert.equal(fbSnap.data()?.customerName, 'Customer Charlie');
  assert.equal(fbSnap.data()?.rating, 5);
});

// 11. Customer A cannot access Customer B's complaint.
test('[EMULATOR RUNTIME] 11. Customer A cannot access Customer B complaint', async () => {
  // Bob (idTokenB, phone 9123456789) attempts to access Alice's ticket (tkt_1, phone 9876543210)
  const res = await verifyAndTrackComplaintAction({
    businessId: 'biz_emulator_1',
    ticketId: 'tkt_1',
    idToken: idTokenB,
  });
  assert.equal(res.success, false);
  assert.ok(res.error?.includes('FORBIDDEN'));
  assert.equal(res.ticket, undefined);

  // Legitimate Alice (idTokenA) succeeds
  const resAlice = await verifyAndTrackComplaintAction({
    businessId: 'biz_emulator_1',
    ticketId: 'tkt_1',
    idToken: idTokenA,
  });
  assert.equal(resAlice.success, true);
  assert.ok(resAlice.ticket);
  assert.equal(resAlice.ticket.ticketId, 'TKT-100');
  assert.equal((resAlice.ticket as any).customerPhone, undefined, 'Customer phone must be omitted from response');
});

// 12. Customer A cannot access Customer B's feedback.
test('[EMULATOR RUNTIME] 12. Customer A cannot access Customer B feedback', async () => {
  // Bob (idTokenB) tries to access Alice's feedback ticket
  const res = await getVerifiedFeedbackTrackingAction({
    businessId: 'biz_emulator_1',
    feedbackId: 'fb_1',
    idToken: idTokenB,
  });
  assert.equal(res.success, false);
  assert.ok(res.error?.includes('FORBIDDEN'));
  assert.equal(res.feedback, undefined);

  // Alice (idTokenA) succeeds
  const resAlice = await getVerifiedFeedbackTrackingAction({
    businessId: 'biz_emulator_1',
    feedbackId: 'fb_1',
    idToken: idTokenA,
  });
  assert.equal(resAlice.success, true);
  assert.ok(resAlice.feedback);
  assert.equal(resAlice.feedback.customerName, 'Customer Alice');
  assert.equal((resAlice.feedback as any).customerContact, undefined, 'Customer contact info must never be leaked');
});

// 13. PrivateConfig remains inaccessible.
test('[EMULATOR RUNTIME] 13. PrivateConfig remains inaccessible to browser clients', async () => {
  // Direct client read on privateConfig
  let deniedPrivateConfig = false;
  try {
    await getDoc(doc(clientDb, 'businesses', 'biz_emulator_1', 'privateConfig', 'razorpay'));
  } catch (err: any) {
    deniedPrivateConfig = err.code === 'permission-denied' || String(err).includes('permission-denied');
  }
  assert.equal(deniedPrivateConfig, true, 'PrivateConfig must be inaccessible to unauthenticated browser client');

  // Customer A signed in trying to read privateConfig
  const customTokenA = await initializeAdmin().admin.auth().createCustomToken('user_a_uid', { phone_number: '+919876543210' });
  await signInWithCustomToken(clientAuth, customTokenA);
  let deniedAuthCustomer = false;
  try {
    await getDoc(doc(clientDb, 'businesses', 'biz_emulator_1', 'privateConfig', 'razorpay'));
  } catch (err: any) {
    deniedAuthCustomer = err.code === 'permission-denied' || String(err).includes('permission-denied');
  } finally {
    await signOut(clientAuth);
  }
  assert.equal(deniedAuthCustomer, true, 'Authenticated regular customer must not read privateConfig');

  // Staff member signed in trying to read privateConfig
  const customTokenStaff = await initializeAdmin().admin.auth().createCustomToken('staff_uid_1');
  await signInWithCustomToken(clientAuth, customTokenStaff);
  let deniedStaff = false;
  try {
    await getDoc(doc(clientDb, 'businesses', 'biz_emulator_1', 'privateConfig', 'razorpay'));
  } catch (err: any) {
    deniedStaff = err.code === 'permission-denied' || String(err).includes('permission-denied');
  } finally {
    await signOut(clientAuth);
  }
  assert.equal(deniedStaff, true, 'Staff member must not read privateConfig');
});

// 14. PublicBusinesses remains publicly readable but browser-write-denied.
test('[EMULATOR RUNTIME] 14. PublicBusinesses remains publicly readable but browser-write-denied', async () => {
  // 14a. Direct anonymous read succeeds on publicBusinesses projection
  const publicDocRef = doc(clientDb, 'publicBusinesses', 'biz_emulator_1');
  const snap = await getDoc(publicDocRef);
  assert.equal(snap.exists(), true);
  assert.equal(snap.data()?.name, 'Biztrix Solar & Retail Demo');

  // 14b. Direct anonymous write denied
  let writeDenied = false;
  try {
    await setDoc(publicDocRef, { name: 'Hacked Store Defacement' }, { merge: true });
  } catch (err: any) {
    writeDenied = err.code === 'permission-denied' || String(err).includes('permission-denied');
  }
  assert.equal(writeDenied, true, 'Direct write to publicBusinesses by browser client must be denied');
});

// 15. Tenant A cannot access Tenant B's protected records.
test('[EMULATOR RUNTIME] 15. Tenant A cannot access Tenant B protected records', async () => {
  // Sign in as Staff of Tenant 1 (biz_emulator_1)
  const customTokenStaff = await initializeAdmin().admin.auth().createCustomToken('staff_uid_1');
  await signInWithCustomToken(clientAuth, customTokenStaff);

  let leadDenied = false;
  let invoiceDenied = false;
  let cashbookDenied = false;

  try {
    // Attempt to read Tenant 2's private CRM lead
    await getDoc(doc(clientDb, 'businesses', 'biz_emulator_2', 'leads', 'lead_tenant_b'));
  } catch (err: any) {
    leadDenied = err.code === 'permission-denied' || String(err).includes('permission-denied');
  }

  try {
    // Attempt to read Tenant 2's tax invoice
    await getDoc(doc(clientDb, 'businesses', 'biz_emulator_2', 'invoices', 'inv_tenant_b'));
  } catch (err: any) {
    invoiceDenied = err.code === 'permission-denied' || String(err).includes('permission-denied');
  }

  try {
    // Attempt to read Tenant 2's cashbook
    await getDoc(doc(clientDb, 'businesses', 'biz_emulator_2', 'cashbook', 'entry_2'));
  } catch (err: any) {
    cashbookDenied = err.code === 'permission-denied' || String(err).includes('permission-denied');
  } finally {
    await signOut(clientAuth);
  }

  assert.equal(leadDenied, true, 'Tenant A staff must NOT be able to read Tenant B leads');
  assert.equal(invoiceDenied, true, 'Tenant A staff must NOT be able to read Tenant B invoices');
  assert.equal(cashbookDenied, true, 'Tenant A staff must NOT be able to read Tenant B cashbook');
});
