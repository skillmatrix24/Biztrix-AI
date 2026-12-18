import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'crypto';
import { initializeAdmin } from '@/firebase/admin';
import {
  submitGrievanceAction,
  adminAcknowledgeGrievanceAction,
  adminUpdateGrievanceAction,
  submitDataRightsRequestAction,
  generateUserDataExportAction,
  adminGetComplianceDashboardDataAction,
} from '@/app/actions/compliance-actions';
import {
  COMPLIANCE_CONSTANTS,
  GRIEVANCE_CATEGORIES,
  GRIEVANCE_STATUSES,
  GRIEVANCE_FRAMEWORKS,
  GRIEVANCE_SLA,
  DATA_RIGHTS_TYPES,
  DATA_RIGHTS_STATUSES,
  DATA_RIGHTS_TYPE_LABELS,
  STATUTORY_RETENTION_RULES,
  isIntermediaryGrievanceCategory,
  computeGrievanceSla,
} from '@/lib/compliance-constants';

/**
 * @fileOverview BIZTRIX STEP 3B.4.1 REGRESSION TEST SUITE
 * Compliance Security Correction: Grievance SLAs, DPDP s.11 Terminology,
 * Statutory Retention Scoping, Export Scrubbing, Append-Only Auditing & Consent Integration.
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

  // Mock verifyIdToken for test users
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

const mockStore = setupMockFirestoreStore();

// Seed initial users and businesses
mockStore.set('users/user_alice', {
  uid: 'user_alice',
  email: 'alice@example.com',
  displayName: 'Alice Sharma',
  phone: '+919876543210',
  businessId: 'biz_alpha',
  role: 'Staff',
  status: 'active',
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
  status: 'active',
});

mockStore.set('users/user_charlie', {
  uid: 'user_charlie',
  email: 'charlie@example.com',
  displayName: 'Charlie Beta',
  phone: '+919876543212',
  businessId: 'biz_beta',
  role: 'Admin',
  status: 'active',
});

mockStore.set('businesses/biz_alpha', {
  id: 'biz_alpha',
  name: 'Alpha Traders',
  ownerId: 'user_bob',
  webhookSecret: 'secret_alpha_webhook_key_123',
  razorpayKeySecret: 'rzp_sec_live_999999999',
  privateConfig: {
    whatsappApiKey: 'wa_token_secret_abcdef123',
    dbPasswordHash: '$2b$10$hashed_password_should_never_leak',
  },
});

mockStore.set('businesses/biz_beta', {
  id: 'biz_beta',
  name: 'Beta Enterprises',
  ownerId: 'user_charlie',
  webhookSecret: 'secret_beta_webhook_key_456',
});

mockStore.set('businesses/biz_alpha/customers/cust_1', {
  id: 'cust_1',
  name: 'John Doe',
  phone: '+919811122233',
  whatsappOptIn: true,
  whatsappConsentStatus: 'opted_in',
});

// ============================================================================
// TEST SUITE: STEP 3B.4.1 COMPLIANCE SECURITY CORRECTIONS
// ============================================================================

test('[SLA & ACK] 1. Grievance newly created initializes with isAcknowledged: false and 24h acknowledgement target deadline', async () => {
  const result = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.ACCOUNT_LOGIN,
    subject: 'Cannot update billing address',
    description: 'System gives an error when updating GSTIN address in settings.',
    businessId: 'biz_alpha',
  });

  assert.equal(result.success, true);
  assert.ok(result.ticketNumber?.startsWith('GRV-2026-'));
  assert.ok(result.id);

  const grv = mockStore.get(`grievanceRequests/${result.id}`);
  assert.equal(grv.isAcknowledged, false);
  assert.equal(grv.acknowledgedAt, null);
  assert.equal(grv.acknowledgedBy, null);
  assert.ok(grv.acknowledgementDeadline);

  // Compute SLA check
  const sla = computeGrievanceSla(grv);
  assert.equal(sla.isAckOverdue, false);
  assert.ok(sla.ackRemainingHours > 0);
});

test('[SLA & ACK] 2. Explicit acknowledgement action records actual event, timestamp, and officer identity', async () => {
  const subResult = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.OTHER,
    subject: 'Question on cloud backup schedule',
    description: 'Need clarification on disaster recovery frequency.',
    businessId: 'biz_alpha',
  });

  // Bob (admin) explicitly acknowledges the grievance
  const ackResult = await adminAcknowledgeGrievanceAction({
    idToken: 'token_bob',
    grievanceId: subResult.id!,
    officerNote: 'Grievance received and assigned to technical operations team.',
  });

  assert.equal(ackResult.success, true);

  const updatedGrv = mockStore.get(`grievanceRequests/${subResult.id}`);
  assert.equal(updatedGrv.isAcknowledged, true);
  assert.ok(updatedGrv.acknowledgedAt);
  assert.equal(updatedGrv.acknowledgedBy, 'bob@example.com');
  assert.equal(updatedGrv.status, GRIEVANCE_STATUSES.ACKNOWLEDGED);

  const sla = computeGrievanceSla(updatedGrv);
  assert.equal(sla.isAckOverdue, false);
  assert.equal(sla.ackRemainingHours, 0);
});

test('[SLA & ACK] 3. Overdue 24h acknowledgement is accurately flagged without falsely marking grievance as resolved', () => {
  // Synthesize a grievance submitted 26 hours ago
  const twentySixHoursAgo = new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString();
  const deadlineTwentyFourHours = new Date(new Date(twentySixHoursAgo).getTime() + 24 * 60 * 60 * 1000).toISOString();

  const mockGrv: any = {
    createdAt: twentySixHoursAgo,
    isAcknowledged: false,
    acknowledgedAt: null,
    acknowledgementDeadline: deadlineTwentyFourHours,
    isIntermediary: false,
    governingFramework: GRIEVANCE_FRAMEWORKS.COMMERCIAL_CONTRACT,
    status: GRIEVANCE_STATUSES.SUBMITTED,
    resolutionDeadline: new Date(Date.now() + 8 * 24 * 60 * 60 * 1000).toISOString(),
  };

  const sla = computeGrievanceSla(mockGrv);
  assert.equal(sla.isAckOverdue, true);
  assert.equal(sla.ackRemainingHours, 0);
  assert.equal(sla.isResolutionOverdue, false);
  // Confirm it remains in SUBMITTED state without false resolution
  assert.equal(mockGrv.status, GRIEVANCE_STATUSES.SUBMITTED);
  assert.equal(mockGrv.isAcknowledged, false);
});

test('[RULE 3(2) RESOLUTION] 4. Intermediary content/abuse category triggers 7-day statutory resolution target under Rule 3(2)', async () => {
  const result = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.INTERMEDIARY_CONTENT_ABUSE,
    subject: 'Storefront copyright infringement notice',
    description: 'Merchant catalog item #441 infringes registered trademark and copyright.',
    referenceId: 'storefront_catalog_item_441',
    businessId: 'biz_alpha',
  });

  assert.equal(result.success, true);
  const grv = mockStore.get(`grievanceRequests/${result.id}`);

  assert.equal(grv.isIntermediary, true);
  assert.equal(grv.governingFramework, GRIEVANCE_FRAMEWORKS.IT_RULES_RULE_3_2);
  assert.match(grv.resolutionTarget, /within 7 days/i);

  // Verify resolution deadline is approximately 7 days (604800s) from now
  const createdMs = new Date(grv.createdAt).getTime();
  const deadlineMs = new Date(grv.resolutionDeadline).getTime();
  const diffDays = Math.round((deadlineMs - createdMs) / (24 * 60 * 60 * 1000));
  assert.equal(diffDays, 7);

  // Helper check
  assert.equal(isIntermediaryGrievanceCategory(GRIEVANCE_CATEGORIES.INTERMEDIARY_CONTENT_ABUSE), true);
  assert.equal(isIntermediaryGrievanceCategory(GRIEVANCE_CATEGORIES.BILLING_SUBSCRIPTION), false);
});

test('[COMMERCIAL B2B RESOLUTION] 5. Commercial contract and billing categories trigger 7-10 business day review window', async () => {
  const result = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.BILLING_SUBSCRIPTION,
    subject: 'Tax invoice reconciliation discrepancy',
    description: 'Invoice #INV-2026-001 shows incorrect CGST breakdown.',
    businessId: 'biz_alpha',
  });

  assert.equal(result.success, true);
  const grv = mockStore.get(`grievanceRequests/${result.id}`);

  assert.equal(grv.isIntermediary, false);
  assert.equal(grv.governingFramework, GRIEVANCE_FRAMEWORKS.COMMERCIAL_CONTRACT);
  assert.match(grv.resolutionTarget, /7[–\-]10 business days/);

  // Verify resolution deadline is 10 days for commercial disputes
  const createdMs = new Date(grv.createdAt).getTime();
  const deadlineMs = new Date(grv.resolutionDeadline).getTime();
  const diffDays = Math.round((deadlineMs - createdMs) / (24 * 60 * 60 * 1000));
  assert.equal(diffDays, 10);
});

test('[DPDP SECTION 11] 6. DPDP Section 11 is strictly defined as Right to access information about personal data, not statutory portability', () => {
  // Verify terminology in labels
  assert.equal(
    DATA_RIGHTS_TYPE_LABELS.DATA_ACCESS,
    'Right to access information about personal data (DPDP s.11)'
  );

  // Verify that nowhere in DATA_RIGHTS_TYPES is Section 11 described as statutory portability
  assert.equal(DATA_RIGHTS_TYPES.DATA_ACCESS, 'DATA_ACCESS');

  // Verify statutory retention constants define Section 11 voluntary access response
  assert.ok(STATUTORY_RETENTION_RULES.DPDP_SECTION_11_ACCESS);
  assert.equal(STATUTORY_RETENTION_RULES.DPDP_SECTION_11_ACCESS.isStatutoryPortability, false);
  assert.match(
    STATUTORY_RETENTION_RULES.DPDP_SECTION_11_ACCESS.legalDescription,
    /Right to access information about personal data/
  );
  assert.match(
    STATUTORY_RETENTION_RULES.DPDP_SECTION_11_ACCESS.voluntaryFeatureScope,
    /voluntary operational machine-readable export feature/
  );
  assert.equal(
    STATUTORY_RETENTION_RULES.DPDP_SECTION_11_ACCESS.phasedCommencementDate,
    '13 May 2027'
  );
});

test('[DATA EXPORT SECURITY] 7. Export generation strictly excludes sensitive secrets, hashes, and internal notes', async () => {
  const exportRes = await generateUserDataExportAction({
    idToken: 'token_bob',
    businessId: 'biz_alpha',
  });

  assert.equal(exportRes.success, true);
  assert.ok(exportRes.exportData);
  assert.ok(exportRes.exportId);

  const exportedData = exportRes.exportData;

  // Verify Section 11 voluntary data access disclosure is embedded
  assert.match(
    exportedData.legalNotice.statutoryBasis,
    /Right to access information about personal data/
  );
  assert.match(
    exportedData.legalNotice.voluntaryExportNotice,
    /voluntary .*?data access response feature/i
  );

  // Verify workspace details are exported safely
  assert.equal(exportedData.businessWorkspace.name, 'Alpha Traders');

  // Verify strict scrubbing of sensitive secrets
  const exportedString = JSON.stringify(exportedData);
  assert.ok(!exportedString.includes('secret_alpha_webhook_key_123'), 'Webhook secret must be scrubbed');
  assert.ok(!exportedString.includes('rzp_sec_live_999999999'), 'Razorpay key secret must be scrubbed');
  assert.ok(!exportedString.includes('wa_token_secret_abcdef123'), 'WhatsApp API key must be scrubbed');
  assert.ok(!exportedString.includes('$2b$10$hashed_password_should_never_leak'), 'Password hash must be scrubbed');
  assert.ok(!exportedString.includes('privateConfig'), 'privateConfig must not appear in export');
  assert.ok(!exportedString.includes('internalReviewNotes'), 'internalReviewNotes must not appear in export');
});

test('[DATA EXPORT SECURITY] 8. Full sensitive export JSON is NEVER persisted in Firestore documents or audit logs', async () => {
  // Check that mockStore does NOT contain full export JSON in complianceAudit
  const auditEntries = Array.from(mockStore.store.entries())
    .filter(([k]) => k.startsWith('complianceAudit/'))
    .map(([, v]) => v);

  for (const entry of auditEntries) {
    if (entry.action === 'GENERATE_USER_DATA_EXPORT') {
      // Must only contain metadata, NOT full exportData
      assert.equal(entry.exportData, undefined, 'Export data must not be persisted in audit record');
      assert.ok(entry.details?.exportId, 'Lightweight export ID must be recorded');
      assert.ok(entry.details?.recordCounts, 'Record counts metadata must be recorded');
      assert.equal(entry.details?.format, 'json');
    }
  }

  // Check that mockStore does NOT contain full export JSON in dataRightsRequests
  const drrEntries = Array.from(mockStore.store.entries())
    .filter(([k]) => k.startsWith('dataRightsRequests/'))
    .map(([, v]) => v);

  for (const req of drrEntries) {
    assert.equal(req.exportData, undefined, 'Export data must not be persisted in dataRightsRequests doc');
  }
});

test('[TENANT ISOLATION] 9. Cross-tenant export attempt is strictly denied', async () => {
  // Bob (Tenant Alpha) attempts to export Tenant Beta's data
  const crossTenantRes = await generateUserDataExportAction({
    idToken: 'token_bob',
    businessId: 'biz_beta',
  });

  assert.equal(crossTenantRes.success, false);
  assert.ok(['UNAUTHORIZED_BUSINESS_ACCESS', 'BUSINESS_NOT_FOUND'].includes(crossTenantRes.code || ''));
  assert.equal(crossTenantRes.exportData, undefined);
});

test('[APPEND-ONLY AUDIT] 10. Compliance audit ledger is application-enforced append-only with tenant scope and actor identity', async () => {
  // Inspect firestore.rules to verify that client writes to complianceAudit are denied
  assert.match(
    rulesContent,
    /match \/complianceAudit\/\{auditId\} \{[\s\S]*?allow write: if false;/,
    'firestore.rules must deny all client-side writes to complianceAudit'
  );

  // Inspect that client read is restricted to platform owner
  assert.match(
    rulesContent,
    /match \/complianceAudit\/\{auditId\} \{[\s\S]*?allow read: if isPlatformOwner\(\);/,
    'firestore.rules must restrict complianceAudit read to platform owner'
  );

  // Verify in mock store that every audit entry has required metadata
  const auditEntries = Array.from(mockStore.store.entries())
    .filter(([k]) => k.startsWith('complianceAudit/'))
    .map(([, v]) => v);

  assert.ok(auditEntries.length > 0, 'Audit entries must have been generated');

  for (const entry of auditEntries) {
    assert.ok(entry.actorId, 'actorId required');
    assert.ok(entry.actorEmail, 'actorEmail required');
    assert.ok(entry.actorRole, 'actorRole required');
    assert.ok(entry.action, 'action required');
    assert.ok(entry.targetId, 'targetId required');
    assert.ok(entry.targetType, 'targetType required');
    assert.ok(entry.tenantScope, 'tenantScope required');
    assert.ok(entry.timestamp, 'timestamp required');
  }
});

test('[CONSENT INTEGRATION] 11. CONSENT_WITHDRAWAL integrates with trusted consent action and keeps core SaaS functional', async () => {
  // Alice submits consent withdrawal
  const subRes = await submitDataRightsRequestAction({
    idToken: 'token_alice',
    requestType: DATA_RIGHTS_TYPES.CONSENT_WITHDRAWAL,
    description: 'Opt out of all automated WhatsApp promotional broadcasts.',
    businessId: 'biz_alpha',
  });

  assert.equal(subRes.success, true);
  assert.equal(subRes.status, DATA_RIGHTS_STATUSES.COMPLETED);
  assert.match(subRes.message, /Account remains active/);

  // User profile has whatsappOptIn: false
  const alice = mockStore.get('users/user_alice');
  assert.equal(alice.whatsappOptIn, false);
  assert.equal(alice.whatsappConsentStatus, 'opted_out');
  // SaaS account remains active
  assert.equal(alice.status, 'active');

  // Verify compliance audit recorded the revocation
  const auditEntries = Array.from(mockStore.store.entries())
    .filter(([k]) => k.startsWith('complianceAudit/'))
    .map(([, v]) => v);

  const consentRevocationEntry = auditEntries.find(
    (e) => e.action === 'WITHDRAW_CONSENT' && e.actorId === 'user_alice'
  );
  assert.ok(consentRevocationEntry, 'Consent revocation audit record must exist');
  assert.equal(consentRevocationEntry.tenantScope, 'biz_alpha');
});

test('[RETENTION SCOPING] 12. CGST Section 36 is calculated from annual return due date (Section 44) with proceedings extension, strictly limited to accounting records', () => {
  const cgstRule = STATUTORY_RETENTION_RULES.CGST_SECTION_36;
  assert.ok(cgstRule);
  assert.equal(cgstRule.statute, 'Central Goods and Services Tax Act, 2017');
  assert.equal(cgstRule.section, 'Section 36 read with Section 44');
  assert.equal(cgstRule.retentionPeriodMonths, 72);

  // Verify calculation anchor
  assert.match(
    cgstRule.retentionAnchorCalculation,
    /due date of furnishing the annual return \(under Section 44\)/
  );

  // Verify statutory proceedings extension
  assert.ok(cgstRule.proceedingsExtension);
  assert.match(
    cgstRule.proceedingsExtension,
    /appeal, revision or any other proceedings under Chapter XVIII/
  );
  assert.match(
    cgstRule.proceedingsExtension,
    /investigation for an offence under Chapter XIX/
  );
  assert.match(
    cgstRule.proceedingsExtension,
    /one year after final disposal of such proceedings or investigation, or 72 months/
  );

  // Verify strict scope of retention
  assert.ok(Array.isArray(cgstRule.applicableRecordTypes));
  assert.ok(cgstRule.applicableRecordTypes.includes('books_of_account'));
  assert.ok(cgstRule.applicableRecordTypes.includes('tax_invoices'));
  assert.ok(cgstRule.applicableRecordTypes.includes('credit_debit_notes'));
  assert.ok(cgstRule.applicableRecordTypes.includes('payment_vouchers'));

  // Excluded records
  assert.ok(Array.isArray(cgstRule.excludedRecordTypes));
  assert.ok(cgstRule.excludedRecordTypes.includes('crm_leads'));
  assert.ok(cgstRule.excludedRecordTypes.includes('marketing_prospect_lists'));
  assert.ok(cgstRule.excludedRecordTypes.includes('opt_in_marketing_contacts'));
});

test('[RETENTION SCOPING] 13. CERT-In Direction 20(3)/2022 is restricted to 180-day ICT system logs within Indian jurisdiction', () => {
  const certInRule = STATUTORY_RETENTION_RULES.CERT_IN_DIRECTION_20_2022;
  assert.ok(certInRule);
  assert.equal(certInRule.statute, 'Information Technology Act, 2000 (Section 70B)');
  assert.equal(certInRule.direction, 'Direction No. 20(3)/2022-CERT-In');
  assert.equal(certInRule.retentionPeriodDays, 180);
  assert.equal(certInRule.jurisdictionRequirement, 'Within the Indian jurisdiction');

  // Verify record types are ICT logs only
  assert.ok(Array.isArray(certInRule.applicableRecordTypes));
  assert.ok(certInRule.applicableRecordTypes.includes('ict_system_logs'));
  assert.ok(certInRule.applicableRecordTypes.includes('firewall_network_access_logs'));
  assert.ok(certInRule.applicableRecordTypes.includes('authentication_event_logs'));

  // Excluded from customer personal data
  assert.ok(Array.isArray(certInRule.excludedRecordTypes));
  assert.ok(certInRule.excludedRecordTypes.includes('customer_personal_data'));
  assert.ok(certInRule.excludedRecordTypes.includes('crm_profiles'));
});
