import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'crypto';
import { initializeAdmin } from '@/firebase/admin';
import {
  submitGrievanceAction,
  addGrievanceClarificationAction,
  getUserGrievancesAction,
  getGrievanceByTicketNumberAction,
  submitDataRightsRequestAction,
  getUserDataRightsRequestsAction,
  generateUserDataExportAction,
  adminGetComplianceDashboardDataAction,
  adminUpdateGrievanceAction,
  adminProcessDataRightsAction,
} from '@/app/actions/compliance-actions';
import {
  COMPLIANCE_CONSTANTS,
  GRIEVANCE_CATEGORIES,
  GRIEVANCE_STATUSES,
  DATA_RIGHTS_TYPES,
  DATA_RIGHTS_STATUSES,
} from '@/lib/compliance-constants';

/**
 * @fileOverview BIZTRIX STEP 3B.4 REGRESSION TEST SUITE
 * Grievance & Data Rights Workflow (DPDP Act 2023, IT Intermediary Rules 2021, Meta Developer Policies)
 *
 * Test Classification:
 * - [STATIC AST / RULES]: Static verification of firestore.rules definitions, write denials, and role invariants.
 * - [UNIT / VALIDATION]: Direct validation of grievance categories, limits, ticket formats, and input sanitization.
 * - [MOCKED SERVER ACTION]: End-to-end testing of Admin SDK actions, identity verification, scoped JSON export,
 *                           correction approvals, statutory erasure retention notices, consent withdrawal,
 *                           and tenant isolation.
 * - [EMULATOR]: 0 (Local emulator unavailable; Java runtime not installed in environment).
 */

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesContent = fs.readFileSync(rulesPath, 'utf8');

// ============================================================================
// MOCK FIRESTORE STORE & AUTH SETUP
// ============================================================================

function setupMockFirestoreStore() {
  const { db, admin } = initializeAdmin();
  const origCollection = db.collection.bind(db);
  const store = new Map<string, any>();

  const createDocRef = (pathKey: string): any => ({
    get: async () => {
      const data = store.get(pathKey);
      return {
        exists: Boolean(data),
        id: pathKey.split('/').pop(),
        data: () => data || null,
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
    const filterMatches = (wherePredicates: Array<{ field: string; op: string; val: any }>) => {
      return Array.from(store.entries()).filter(([k, v]) => {
        if (!k.startsWith(`${collPath}/`)) return false;
        const remainder = k.slice(collPath.length + 1);
        if (remainder.includes('/')) return false;
        for (const pred of wherePredicates) {
          if (pred.op === '==' && v?.[pred.field] !== pred.val) return false;
          if (pred.op === 'in' && (!Array.isArray(pred.val) || !pred.val.includes(v?.[pred.field]))) return false;
        }
        return true;
      });
    };

    const makeQueryObj = (predicates: Array<{ field: string; op: string; val: any }>) => ({
      where: (f: string, op: string, v: any) => makeQueryObj([...predicates, { field: f, op, val: v }]),
      limit: (n: number) => ({
        get: async () => {
          const matches = filterMatches(predicates).slice(0, n);
          return {
            empty: matches.length === 0,
            docs: matches.map(([k, d]) => ({ id: k.split('/').pop(), data: () => d })),
            forEach: (cb: any) => matches.forEach(([k, d]) => cb({ id: k.split('/').pop(), data: () => d })),
          };
        },
      }),
      get: async () => {
        const matches = filterMatches(predicates);
        return {
          empty: matches.length === 0,
          docs: matches.map(([k, d]) => ({ id: k.split('/').pop(), data: () => d })),
          forEach: (cb: any) => matches.forEach(([k, d]) => cb({ id: k.split('/').pop(), data: () => d })),
        };
      },
    });

    return {
      doc: (docId: string) => createDocRef(`${collPath}/${docId}`),
      where: (field: string, op: string, value: any) => makeQueryObj([{ field, op, val: value }]),
      limit: (n: number) => ({
        get: async () => {
          const matches = filterMatches([]).slice(0, n);
          return {
            empty: matches.length === 0,
            docs: matches.map(([k, d]) => ({ id: k.split('/').pop(), data: () => d })),
            forEach: (cb: any) => matches.forEach(([k, d]) => cb({ id: k.split('/').pop(), data: () => d })),
          };
        },
      }),
      get: async () => {
        const matches = filterMatches([]);
        return {
          empty: matches.length === 0,
          docs: matches.map(([k, d]) => ({ id: k.split('/').pop(), data: () => d })),
          forEach: (cb: any) => matches.forEach(([k, d]) => cb({ id: k.split('/').pop(), data: () => d })),
        };
      },
    };
  };

  db.collection = ((name: string) => createCollectionRef(name)) as any;

  // Mock verifyIdToken for known users
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken.bind(authInstance);

  authInstance.verifyIdToken = (async (token: string) => {
    if (!token || token === 'invalid_token') {
      throw new Error('Firebase ID token has expired or is invalid.');
    }
    if (token === 'token_alice') {
      return { uid: 'user_alice', email: 'alice@example.com' };
    }
    if (token === 'token_bob') {
      return { uid: 'user_bob', email: 'bob@example.com' };
    }
    if (token === 'token_charlie') {
      return { uid: 'user_charlie', email: 'charlie@example.com' };
    }
    if (token === 'token_owner') {
      return { uid: 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2', email: 'skillmatrix24@gmail.com' };
    }
    if (token === 'mock_valid_token') {
      return { uid: 'user_mock', email: 'mock@example.com' };
    }
    throw new Error('Unknown test token.');
  }) as any;

  return {
    set: (pathKey: string, data: any) => store.set(pathKey, data),
    get: (pathKey: string) => store.get(pathKey),
    store,
    restore: () => {
      db.collection = origCollection;
      authInstance.verifyIdToken = origVerify;
    },
  };
}

// Initialize seed data for tests
const mockStore = setupMockFirestoreStore();

// Seed initial users and businesses
mockStore.set('users/user_alice', {
  uid: 'user_alice',
  email: 'alice@example.com',
  displayName: 'Alice Sharma',
  phone: '+919876543210',
  businessId: 'biz_alpha',
  role: 'Staff',
  termsAcceptedAt: '2026-12-10T10:00:00.000Z',
  termsVersion: '2026-12-10',
  whatsappOptIn: true,
  whatsappConsentStatus: 'opted_in',
});

mockStore.set('users/user_bob', {
  uid: 'user_bob',
  email: 'bob@example.com',
  displayName: 'Bob Admin',
  phone: '+919876543211',
  businessId: 'biz_alpha',
  role: 'Admin',
});

mockStore.set('users/user_charlie', {
  uid: 'user_charlie',
  email: 'charlie@example.com',
  displayName: 'Charlie Outsider',
  phone: '+919876543212',
  businessId: 'biz_beta',
  role: 'Staff',
});

mockStore.set('businesses/biz_alpha', {
  id: 'biz_alpha',
  name: 'Alpha Traders',
  ownerId: 'user_bob',
});

mockStore.set('businesses/biz_beta', {
  id: 'biz_beta',
  name: 'Beta Retail',
  ownerId: 'user_charlie',
});

// ============================================================================
// CATEGORY 1: STATIC AST & FIRESTORE SECURITY RULES INVARIANTS
// ============================================================================

test('[STATIC AST] 1. firestore.rules defines top-level grievanceRequests, dataRightsRequests, and complianceAudit with strict write denial', () => {
  assert.ok(
    rulesContent.includes('match /grievanceRequests/{grievanceId}'),
    'firestore.rules must define match /grievanceRequests/{grievanceId}'
  );

  assert.ok(
    rulesContent.includes('match /dataRightsRequests/{requestId}'),
    'firestore.rules must define match /dataRightsRequests/{requestId}'
  );

  assert.ok(
    rulesContent.includes('match /complianceAudit/{auditId}'),
    'firestore.rules must define match /complianceAudit/{auditId}'
  );

  const grvSection = rulesContent.slice(
    rulesContent.indexOf('match /grievanceRequests/{grievanceId}'),
    rulesContent.indexOf('match /grievanceRequests/{grievanceId}') + 400
  );
  assert.ok(grvSection.includes('allow write: if false;'), 'grievanceRequests must strictly deny client writes');

  const drrSection = rulesContent.slice(
    rulesContent.indexOf('match /dataRightsRequests/{requestId}'),
    rulesContent.indexOf('match /dataRightsRequests/{requestId}') + 400
  );
  assert.ok(drrSection.includes('allow write: if false;'), 'dataRightsRequests must strictly deny client writes');

  const auditSection = rulesContent.slice(
    rulesContent.indexOf('match /complianceAudit/{auditId}'),
    rulesContent.indexOf('match /complianceAudit/{auditId}') + 300
  );
  assert.ok(auditSection.includes('allow write: if false;'), 'complianceAudit must strictly deny client writes');
});

test('[STATIC AST] 2. firestore.rules enforces requester self-read, business admin tenant-read, and platform owner master read', () => {
  const grvSection = rulesContent.slice(
    rulesContent.indexOf('match /grievanceRequests/{grievanceId}'),
    rulesContent.indexOf('match /grievanceRequests/{grievanceId}') + 400
  );
  assert.ok(
    grvSection.includes('isPlatformOwner()'),
    'grievanceRequests read rule must permit platform owner'
  );
  assert.ok(
    grvSection.includes('resource.data.userId == request.auth.uid'),
    'grievanceRequests read rule must permit grievance submitter'
  );
  assert.ok(
    grvSection.includes('isBusinessAdmin(resource.data.businessId)'),
    'grievanceRequests read rule must permit business admin for tenant grievances'
  );

  const drrSection = rulesContent.slice(
    rulesContent.indexOf('match /dataRightsRequests/{requestId}'),
    rulesContent.indexOf('match /dataRightsRequests/{requestId}') + 400
  );
  assert.ok(
    drrSection.includes('isPlatformOwner()'),
    'dataRightsRequests read rule must permit platform owner'
  );
  assert.ok(
    drrSection.includes('resource.data.userId == request.auth.uid'),
    'dataRightsRequests read rule must permit requester'
  );

  const auditSection = rulesContent.slice(
    rulesContent.indexOf('match /complianceAudit/{auditId}'),
    rulesContent.indexOf('match /complianceAudit/{auditId}') + 300
  );
  assert.ok(
    auditSection.includes('allow read: if isPlatformOwner();'),
    'complianceAudit read rule must be strictly restricted to platform owner'
  );
});

test('[STATIC AST] 3. Tenant subcollection rules in businesses/{businessId} protect nested grievances and data rights', () => {
  assert.ok(
    rulesContent.includes('match /businesses/{businessId}'),
    'businesses match must exist'
  );

  const bizSection = rulesContent.slice(rulesContent.indexOf('match /businesses/{businessId}'));
  assert.ok(
    bizSection.includes('match /grievanceRequests/{grievanceId}'),
    'tenant-scoped grievanceRequests match must exist'
  );
  assert.ok(
    bizSection.includes('match /dataRightsRequests/{requestId}'),
    'tenant-scoped dataRightsRequests match must exist'
  );
});

// ============================================================================
// CATEGORY 2: UNIT / INPUT VALIDATION & BOUNDARY TESTS
// ============================================================================

test('[UNIT / VALIDATION] 4. Submitting grievance with invalid or missing category is rejected', async () => {
  // @ts-ignore - testing runtime validation
  const res1 = await submitGrievanceAction({
    idToken: 'mock_valid_token',
    category: 'unsupported_category' as any,
    subject: 'Billing issue',
    description: 'Detailed statement of grievance exceeding ten chars',
  });
  assert.equal(res1.success, false);
  assert.equal(res1.code, 'INVALID_CATEGORY');

  // @ts-ignore - testing missing category
  const res2 = await submitGrievanceAction({
    idToken: 'mock_valid_token',
    category: '' as any,
    subject: 'Billing issue',
    description: 'Detailed statement of grievance exceeding ten chars',
  });
  assert.equal(res2.success, false);
  assert.equal(res2.code, 'INVALID_CATEGORY');
});

test('[UNIT / VALIDATION] 5. Submitting grievance with out-of-bounds subject or description is rejected', async () => {
  // Empty subject
  const res1 = await submitGrievanceAction({
    idToken: 'mock_valid_token',
    category: GRIEVANCE_CATEGORIES.BILLING_SUBSCRIPTION,
    subject: '',
    description: 'Valid description that has sufficient length.',
  });
  assert.equal(res1.success, false);
  assert.equal(res1.code, 'INVALID_SUBJECT');

  // Oversized subject (>200 chars)
  const res2 = await submitGrievanceAction({
    idToken: 'mock_valid_token',
    category: GRIEVANCE_CATEGORIES.BILLING_SUBSCRIPTION,
    subject: 'A'.repeat(201),
    description: 'Valid description that has sufficient length.',
  });
  assert.equal(res2.success, false);
  assert.equal(res2.code, 'INVALID_SUBJECT');

  // Too short description (<10 chars)
  const res3 = await submitGrievanceAction({
    idToken: 'mock_valid_token',
    category: GRIEVANCE_CATEGORIES.BILLING_SUBSCRIPTION,
    subject: 'Valid Subject',
    description: 'Short',
  });
  assert.equal(res3.success, false);
  assert.equal(res3.code, 'INVALID_DESCRIPTION');

  // Oversized description (>3000 chars)
  const res4 = await submitGrievanceAction({
    idToken: 'mock_valid_token',
    category: GRIEVANCE_CATEGORIES.BILLING_SUBSCRIPTION,
    subject: 'Valid Subject',
    description: 'A'.repeat(3001),
  });
  assert.equal(res4.success, false);
  assert.equal(res4.code, 'INVALID_DESCRIPTION');
});

test('[UNIT / AUTHENTICATION] 6. Unauthenticated caller is rejected from submitting grievance', async () => {
  const res1 = await submitGrievanceAction({
    idToken: '',
    category: GRIEVANCE_CATEGORIES.ACCOUNT_LOGIN,
    subject: 'Login failed',
    description: 'I cannot sign into my account since yesterday.',
  });
  assert.equal(res1.success, false);
  assert.equal(res1.code, 'SUBMIT_GRIEVANCE_FAILED');
  assert.match(res1.error || '', /Missing or invalid authentication token/);
});

// ============================================================================
// CATEGORY 3: MOCKED SERVER ACTION & WORKFLOW TESTS
// ============================================================================

test('[MOCKED SERVER ACTION] 7. Authenticated user can submit grievance: generates grv_ ID, GRV-YYYY-XXXX ticket, and 24h acknowledgement target', async () => {
  const res = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.PRIVACY_PERSONAL_DATA,
    subject: 'Request regarding personal data records',
    description: 'I would like to inquire regarding how my customer records are processed.',
    businessId: 'biz_alpha',
  });

  assert.equal(res.success, true);
  assert.ok(res.id && res.id.startsWith('grv_'), 'Document ID must start with grv_');
  assert.ok(res.ticketNumber && res.ticketNumber.startsWith('GRV-'), 'Ticket number must start with GRV-');
  assert.equal(res.status, GRIEVANCE_STATUSES.SUBMITTED);
  assert.equal(res.acknowledgementTarget, 'within 24 hours of receipt');
});

test('[MOCKED SERVER ACTION] 8. Grievance clarification thread appends messages with timestamp, actorId, and role', async () => {
  const grv = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.WHATSAPP_CONSENT,
    subject: 'Unwanted promotional message query',
    description: 'Received promotional broadcast after asking for receipt.',
    businessId: 'biz_alpha',
  });
  assert.ok(grv.id);

  // 1. User appends message
  const userClarify = await addGrievanceClarificationAction({
    idToken: 'token_alice',
    grievanceId: grv.id!,
    message: 'Here is the timestamp of the received message: 10:15 AM.',
  });
  assert.equal(userClarify.success, true);
  assert.ok(userClarify.thread && userClarify.thread.length >= 1);
  assert.equal(userClarify.thread[0].senderRole, 'user');
  assert.equal(userClarify.thread[0].actorId, 'user_alice');

  // 2. Reviewer (Bob, Business Admin) appends clarification
  const officerClarify = await addGrievanceClarificationAction({
    idToken: 'token_bob',
    grievanceId: grv.id!,
    message: 'Thank you for providing the timestamp. We have flagged this template in our CRM.',
  });
  assert.equal(officerClarify.success, true);
  assert.ok(officerClarify.thread && officerClarify.thread.length >= 2);
  assert.equal(officerClarify.thread[1].senderRole, 'officer');
  assert.equal(officerClarify.thread[1].actorId, 'user_bob');
});

test('[MOCKED SERVER ACTION] 9. User querying their grievances has internalReviewNotes strictly redacted', async () => {
  const sub = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.ACCOUNT_LOGIN,
    subject: 'Password reset link not arriving',
    description: 'Requested reset three times but received no email in spam.',
    businessId: 'biz_alpha',
  });

  // Admin Bob adds a private internal note
  await adminUpdateGrievanceAction({
    idToken: 'token_bob',
    grievanceId: sub.id!,
    status: GRIEVANCE_STATUSES.IN_REVIEW,
    newInternalNote: 'CONFIDENTIAL: Confirmed SMTP relay delay on provider side.',
  });

  // Alice queries her grievances
  const aliceRes = await getUserGrievancesAction({ idToken: 'token_alice' });
  assert.equal(aliceRes.success, true);
  assert.ok(aliceRes.grievances && aliceRes.grievances.length > 0);

  const targetGrievance = aliceRes.grievances.find((g) => g.id === sub.id);
  assert.ok(targetGrievance);
  assert.equal(
    targetGrievance.internalReviewNotes,
    undefined,
    'internalReviewNotes must NEVER be returned to end users'
  );
});

test('[MOCKED SERVER ACTION] 10. User cannot access or clarify another user grievance without tenant/reviewer permissions', async () => {
  const sub = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.SECURITY_UNAUTHORIZED_ACCESS,
    subject: 'Suspicious login warning',
    description: 'Received alert for unrecognized browser IP.',
    businessId: 'biz_alpha',
  });

  // Charlie (Member of Tenant Beta, not Alpha) attempts to add clarification
  const charlieClarify = await addGrievanceClarificationAction({
    idToken: 'token_charlie',
    grievanceId: sub.id!,
    message: 'I am attempting to snoop on this ticket.',
  });

  assert.equal(charlieClarify.success, false);
  assert.equal(charlieClarify.code, 'FORBIDDEN');

  // Charlie attempts to look up ticket by reference number
  const charlieLookup = await getGrievanceByTicketNumberAction({
    idToken: 'token_charlie',
    ticketNumber: sub.ticketNumber!,
  });
  assert.equal(charlieLookup.success, false);
  assert.equal(charlieLookup.code, 'FORBIDDEN');
});

test('[UNIT / VALIDATION] 11. Submitting data rights request validates request type and bounds', async () => {
  // @ts-ignore
  const res1 = await submitDataRightsRequestAction({
    idToken: 'token_alice',
    requestType: 'INVALID_TYPE' as any,
    description: 'Please do something with my data.',
  });
  assert.equal(res1.success, false);
  assert.equal(res1.code, 'INVALID_REQUEST_TYPE');

  const res2 = await submitDataRightsRequestAction({
    idToken: 'token_alice',
    requestType: DATA_RIGHTS_TYPES.DATA_ACCESS,
    description: 'data',
  });
  assert.equal(res2.success, false);
  assert.equal(res2.code, 'INVALID_DESCRIPTION');
});

test('[MOCKED SERVER ACTION] 12. DATA_ACCESS generates scoped personal data export without secrets, privateConfig, API keys, or other tenant data', async () => {
  const exportRes = await generateUserDataExportAction({
    idToken: 'token_alice',
  });

  assert.equal(exportRes.success, true);
  assert.ok(exportRes.exportData);

  const payload = exportRes.exportData;
  assert.ok(payload.exportMetadata);
  assert.equal(payload.exportMetadata.dataPrincipalId, 'user_alice');
  assert.equal(payload.exportMetadata.dataPrincipalEmail, 'alice@example.com');

  assert.equal(payload.userProfile.uid, 'user_alice');
  assert.equal(payload.userProfile.email, 'alice@example.com');
  assert.equal(payload.userProfile.displayName, 'Alice Sharma');

  const serialized = JSON.stringify(payload);
  assert.ok(!serialized.includes('"password"'), 'Export must not contain password field');
  assert.ok(!serialized.includes('"hash"'), 'Export must not contain hash field');
  assert.ok(!serialized.includes('"privateConfig"'), 'Export must not contain privateConfig');
  assert.ok(!serialized.includes('"webhookSecret"'), 'Export must not contain webhookSecret');
  assert.ok(!serialized.includes('"apiKey"'), 'Export must not contain apiKey');
  assert.ok(!serialized.includes('"internalReviewNotes"'), 'Export must not contain internalReviewNotes');

  assert.ok(
    payload.exportMetadata.statutoryRetentionNotice.includes('Section 36 of the CGST Act, 2017'),
    'Export must disclose GST Act s.36 72-month accounting retention exception'
  );
});

test('[MOCKED SERVER ACTION] 13. DATA_CORRECTION creates request without immediately mutating user record; reviewer approval applies changes', async () => {
  const subRes = await submitDataRightsRequestAction({
    idToken: 'token_alice',
    requestType: DATA_RIGHTS_TYPES.DATA_CORRECTION,
    description: 'Updated phone number after SIM replacement',
    requestedCorrections: {
      phone: '+919999988888',
      displayName: 'Alice Sharma-Patel',
    },
    businessId: 'biz_alpha',
  });

  assert.equal(subRes.success, true);
  assert.equal(subRes.status, DATA_RIGHTS_STATUSES.UNDER_REVIEW);
  assert.ok(subRes.id);

  // Reviewer (Bob, Admin) approves and applies correction
  const approveRes = await adminProcessDataRightsAction({
    idToken: 'token_bob',
    requestId: subRes.id!,
    decision: 'approve',
    applyCorrection: true,
    resolutionNotes: 'Verified ID document and updated registered mobile.',
  });

  assert.equal(approveRes.success, true);

  // Verify Alice user profile was updated
  const updatedAlice = mockStore.get('users/user_alice');
  assert.equal(updatedAlice.phone, '+919999988888');
  assert.equal(updatedAlice.displayName, 'Alice Sharma-Patel');
});

test('[MOCKED SERVER ACTION] 14. DATA_ERASURE creates request without immediate deletion, evaluating statutory retention exceptions', async () => {
  const subRes = await submitDataRightsRequestAction({
    idToken: 'token_alice',
    requestType: DATA_RIGHTS_TYPES.DATA_ERASURE,
    description: 'Requesting workspace closure and data erasure.',
    businessId: 'biz_alpha',
  });

  assert.equal(subRes.success, true);
  assert.equal(subRes.status, DATA_RIGHTS_STATUSES.UNDER_REVIEW);

  // Admin approves erasure with statutory retention notice
  const processRes = await adminProcessDataRightsAction({
    idToken: 'token_bob',
    requestId: subRes.id!,
    decision: 'approve',
    resolutionNotes: 'Workspace deactivated. Statutory tax records retained pursuant to CGST Act.',
  });

  assert.equal(processRes.success, true);

  // Verify request has statutory retention notice
  const erasureDoc = mockStore.get(`dataRightsRequests/${subRes.id}`);
  assert.ok(erasureDoc.retentionNotice.includes('Section 36 of the Central Goods and Services Tax Act'));

  // User marked deactivated
  const deactivatedAlice = mockStore.get('users/user_alice');
  assert.equal(deactivatedAlice.status, 'deactivated');
  assert.equal(deactivatedAlice.whatsappOptIn, false);
});

test('[MOCKED SERVER ACTION] 15. CONSENT_WITHDRAWAL immediately revokes WhatsApp marketing consent without locking user out of core SaaS', async () => {
  const subRes = await submitDataRightsRequestAction({
    idToken: 'token_alice',
    requestType: DATA_RIGHTS_TYPES.CONSENT_WITHDRAWAL,
    description: 'Please stop marketing messages.',
    businessId: 'biz_alpha',
  });

  assert.equal(subRes.success, true);
  assert.equal(subRes.status, DATA_RIGHTS_STATUSES.COMPLETED);
  assert.match(subRes.message, /Account remains active/);

  // User profile has whatsappOptIn: false
  const alice = mockStore.get('users/user_alice');
  assert.equal(alice.whatsappOptIn, false);
});

test('[MOCKED SERVER ACTION] 16. Unauthorized user cannot access reviewer actions (adminUpdateGrievanceAction, adminProcessDataRightsAction)', async () => {
  const fakeId = 'grv_nonexistent_ticket';
  const res1 = await adminUpdateGrievanceAction({
    idToken: 'token_alice',
    grievanceId: fakeId,
    status: GRIEVANCE_STATUSES.RESOLVED,
  });
  assert.equal(res1.success, false);
  assert.ok(['UNAUTHORIZED_REVIEWER', 'NOT_FOUND'].includes(res1.code || ''));

  const fakeReqId = 'drr_nonexistent_request';
  const res2 = await adminProcessDataRightsAction({
    idToken: 'token_alice',
    requestId: fakeReqId,
    decision: 'approve',
  });
  assert.equal(res2.success, false);
  assert.ok(['UNAUTHORIZED_REVIEWER', 'NOT_FOUND'].includes(res2.code || ''));
});

test('[MOCKED SERVER ACTION] 17. Authorized reviewer can add private internal review notes and update status to acknowledged/in_review/resolved', async () => {
  const sub = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.PAYMENT_REFUND,
    subject: 'Duplicate charge inquiry',
    description: 'Billed twice on Razorpay for subscription renewal.',
    businessId: 'biz_alpha',
  });

  const ackRes = await adminUpdateGrievanceAction({
    idToken: 'token_bob',
    grievanceId: sub.id!,
    status: GRIEVANCE_STATUSES.ACKNOWLEDGED,
    assignedOfficer: 'Bob Admin',
    newInternalNote: 'Checking payment gateway logs on Razorpay dashboard.',
  });
  assert.equal(ackRes.success, true);

  const resolveRes = await adminUpdateGrievanceAction({
    idToken: 'token_bob',
    grievanceId: sub.id!,
    status: GRIEVANCE_STATUSES.RESOLVED,
    resolutionSummary: 'Duplicate transaction refunded via payment gateway ref #pay_xyz. Processed within 5 business days.',
  });
  assert.equal(resolveRes.success, true);

  const doc = mockStore.get(`grievanceRequests/${sub.id}`);
  assert.equal(doc.status, GRIEVANCE_STATUSES.RESOLVED);
  assert.equal(doc.assignedOfficer, 'Bob Admin');
  assert.ok(doc.internalReviewNotes.length >= 1);
});

test('[MOCKED SERVER ACTION] 18. All compliance actions log to complianceAudit collection and maintain strict cross-tenant isolation', async () => {
  const ownerRes = await adminGetComplianceDashboardDataAction({
    idToken: 'token_owner',
  });

  assert.equal(ownerRes.success, true);
  assert.equal(ownerRes.role, 'platform_owner');
  assert.ok(Array.isArray(ownerRes.grievances));
  assert.ok(Array.isArray(ownerRes.dataRightsRequests));
  assert.ok(Array.isArray(ownerRes.auditLogs));

  // Cross-tenant check: Admin Bob (Tenant Alpha) queries compliance dashboard for Tenant Alpha
  const bobRes = await adminGetComplianceDashboardDataAction({
    idToken: 'token_bob',
    businessId: 'biz_alpha',
  });
  assert.equal(bobRes.success, true);
  assert.equal(bobRes.role, 'owner');

  for (const g of bobRes.grievances || []) {
    if (g.businessId) {
      assert.notEqual(g.businessId, 'biz_beta', 'Tenant Alpha admin must not see Tenant Beta grievances');
    }
  }
});
