import test from 'node:test';
import assert from 'node:assert/strict';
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
  STATUTORY_RETENTION_RULES,
  determineIntermediaryApplicability,
  computeGrievanceSla,
} from '@/lib/compliance-constants';

/**
 * @fileOverview BIZTRIX STEP 3B.4.2 REGRESSION TEST SUITE
 * Final Legal Retention Reference & Intermediary Applicability Correction.
 * 
 * Verifies:
 * 1. CGST Section 36 investigation reference strictly cites Chapter XIX (not Chapter XVIII).
 * 2. CGST Section 36 retention calculation anchors to Section 44 annual return due date.
 * 3. Strict exclusion of unrelated CRM leads and marketing prospect lists.
 * 4. Intermediary applicability is NOT inferred from grievance category alone.
 * 5. Intermediary status is confirmed only with active storefront context or verified reference.
 * 6. Statutory vs internal commercial SLA separation in computeGrievanceSla.
 * 7. Compliance reviewer updating intermediaryApplicability updates framework and resolution target.
 * 8. End-to-end data rights retention notices citation of Chapter XVIII proceedings and Chapter XIX investigation.
 */

function setupMockFirestoreStore() {
  const { db, admin } = initializeAdmin();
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
      add: async (data: any) => {
        const autoId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const docRef = createDocRef(`${collPath}/${autoId}`);
        await docRef.set(data);
        return { id: autoId, path: `${collPath}/${autoId}` };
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

        // Apply filters
        for (const f of currentFilters) {
          docs = docs.filter((d) => {
            const val = (d.data() as any)?.[f.field];
            if (f.op === '==') return val === f.val;
            if (f.op === '>=') return val >= f.val;
            if (f.op === '<=') return val <= f.val;
            return true;
          });
        }

        // Apply ordering
        if (currentOrderBy) {
          const { field, dir } = currentOrderBy;
          docs.sort((a, b) => {
            const valA = (a.data() as any)?.[field] || '';
            const valB = (b.data() as any)?.[field] || '';
            return dir === 'desc' ? (valA < valB ? 1 : -1) : valA > valB ? 1 : -1;
          });
        }

        // Apply limit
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

  const authInstance = admin.auth();
  authInstance.verifyIdToken = (async (token: string) => {
    if (token === 'token_alice') {
      return { uid: 'user_alice', email: 'alice@example.com' };
    }
    if (token === 'token_admin') {
      return { uid: 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2', email: 'skillmatrix24@gmail.com' };
    }
    throw new Error('Invalid token');
  }) as any;

  return { store, db };
}

// ============================================================================
// TESTS
// ============================================================================

test('[CGST SECTION 36] 1. Statutory proviso strictly cites investigation for an offence under Chapter XIX (not Chapter XVIII)', () => {
  const rule = STATUTORY_RETENTION_RULES.CGST_SECTION_36;
  assert.ok(rule);
  assert.equal(rule.statute, 'Central Goods and Services Tax Act, 2017');
  assert.equal(rule.section, 'Section 36 read with Section 44');

  // Verify Chapter XVIII is cited for proceedings/appeal/revision
  assert.match(
    rule.proceedingsExtension,
    /appeal, revision or any other proceedings under Chapter XVIII/
  );

  // Verify Chapter XIX is specifically and accurately cited for offences and investigations
  assert.match(
    rule.proceedingsExtension,
    /investigation for an offence under Chapter XIX/
  );

  // Verify short constant also cites Chapter XVIII proceedings and Chapter XIX investigation
  assert.match(
    rule.PROCEEDINGS_EXTENSION,
    /appeal\/revision\/proceedings under Chapter XVIII or investigation for an offence under Chapter XIX/
  );
});

test('[CGST SECTION 36] 2. Retention calculation anchor is 72 months from annual return due date (Section 44)', () => {
  const rule = STATUTORY_RETENTION_RULES.CGST_SECTION_36;
  assert.equal(rule.retentionPeriodMonths, 72);
  assert.equal(rule.MONTHS, 72);

  // Anchor to Section 44 annual return
  assert.match(
    rule.retentionAnchorCalculation,
    /72 months from the due date of furnishing the annual return \(under Section 44\)/
  );
  assert.match(
    rule.START_EVENT,
    /Section 44/
  );

  // Final disposal calculation: 1 year after final disposal of proceedings or investigation, or 72 months, whichever is later
  assert.match(
    rule.proceedingsExtension,
    /one year after final disposal of such proceedings or investigation, or 72 months from the annual return due date, whichever is later/
  );
  assert.match(
    rule.PROCEEDINGS_EXTENSION,
    /1 year after final disposal of such proceedings or investigation, or 72 months from the annual return due date, whichever is later/
  );
});

test('[CGST RETENTION SCOPING] 3. Non-accounting records (CRM leads, marketing prospect lists) are strictly excluded from retention', () => {
  const rule = STATUTORY_RETENTION_RULES.CGST_SECTION_36;

  // Applicable records: strictly accounting books, tax invoices, vouchers
  assert.ok(Array.isArray(rule.applicableRecordTypes));
  assert.ok(rule.applicableRecordTypes.includes('books_of_account'));
  assert.ok(rule.applicableRecordTypes.includes('tax_invoices'));
  assert.ok(rule.applicableRecordTypes.includes('credit_debit_notes'));
  assert.ok(rule.applicableRecordTypes.includes('payment_vouchers'));

  // Excluded records: explicitly CRM leads and marketing lists
  assert.ok(Array.isArray(rule.excludedRecordTypes));
  assert.ok(rule.excludedRecordTypes.includes('crm_leads'));
  assert.ok(rule.excludedRecordTypes.includes('marketing_prospect_lists'));
  assert.ok(rule.excludedRecordTypes.includes('opt_in_marketing_contacts'));

  // Ensure blanket retention is rejected
  assert.equal(rule.excludedRecordTypes.includes('tax_invoices'), false);
  assert.equal(rule.applicableRecordTypes.includes('crm_leads'), false);
});

test('[INTERMEDIARY APPLICABILITY] 4. Intermediary status is NOT inferred from grievance category alone', async () => {
  const { store } = setupMockFirestoreStore();

  store.set('users/user_alice', {
    id: 'user_alice',
    email: 'alice@example.com',
    role: 'merchant',
    businessId: 'biz_alpha',
  });
  store.set('businesses/biz_alpha', {
    id: 'biz_alpha',
    name: 'Alpha Retail',
    ownerId: 'user_alice',
  });

  // Complaint with INTERMEDIARY_CONTENT_ABUSE category, BUT no storefront context or website
  const res = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.INTERMEDIARY_CONTENT_ABUSE,
    subject: 'Unverified alleged content abuse',
    description: 'Complaint about an external message without any Biztrix-hosted storefront URL.',
    businessId: 'biz_alpha',
  });

  assert.equal(res.success, true);
  const grv = store.get(`grievanceRequests/${res.id}`);
  assert.ok(grv);

  // Must NOT automatically infer intermediary status
  assert.equal(grv.intermediaryApplicability, 'pending_legal_review');
  assert.equal(grv.isIntermediary, false);
  assert.equal(grv.governingFramework, GRIEVANCE_FRAMEWORKS.PENDING_LEGAL_REVIEW);

  // Resolution SLA target should reflect pending manual legal review, not universal Rule 3(2) statutory deadline
  assert.match(grv.resolutionTarget, /pending manual legal review/i);
  assert.match(grv.resolutionTarget, /7[–\-]10 business days/i);
});

test('[INTERMEDIARY APPLICABILITY] 5. Intermediary status is confirmed when active hosted storefront or verified reference is present', async () => {
  const { store } = setupMockFirestoreStore();

  store.set('users/user_alice', {
    id: 'user_alice',
    email: 'alice@example.com',
    role: 'merchant',
    businessId: 'biz_alpha',
  });
  store.set('businesses/biz_alpha', {
    id: 'biz_alpha',
    name: 'Alpha Retail',
    ownerId: 'user_alice',
  });

  // Scenario A: Verified storefront reference ID passed
  const resWithRef = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.INTERMEDIARY_CONTENT_ABUSE,
    subject: 'Storefront catalog copyright notice',
    description: 'Infringing image on published product catalog.',
    referenceId: 'storefront_catalog_item_992',
    businessId: 'biz_alpha',
  });

  assert.equal(resWithRef.success, true);
  const grvRef = store.get(`grievanceRequests/${resWithRef.id}`);
  assert.equal(grvRef.intermediaryApplicability, 'applicable');
  assert.equal(grvRef.isIntermediary, true);
  assert.equal(grvRef.governingFramework, GRIEVANCE_FRAMEWORKS.IT_RULES_RULE_3_2);
  assert.match(grvRef.resolutionTarget, /within 7 days/i);

  // Scenario B: Active published website exists in database
  store.set('websites/ws_alpha_active', {
    id: 'ws_alpha_active',
    businessId: 'biz_alpha',
    status: 'published',
    isActive: true,
  });

  const resWithSite = await submitGrievanceAction({
    idToken: 'token_alice',
    category: GRIEVANCE_CATEGORIES.INTERMEDIARY_CONTENT_ABUSE,
    subject: 'Storefront brand trademark violation',
    description: 'Logo used on the active hosted storefront site.',
    businessId: 'biz_alpha',
  });

  assert.equal(resWithSite.success, true);
  const grvSite = store.get(`grievanceRequests/${resWithSite.id}`);
  assert.equal(grvSite.intermediaryApplicability, 'applicable');
  assert.equal(grvSite.isIntermediary, true);
  assert.equal(grvSite.governingFramework, GRIEVANCE_FRAMEWORKS.IT_RULES_RULE_3_2);
});

test('[SLA CLASSIFICATION] 6. computeGrievanceSla strictly separates statutory Rule 3(2) SLAs from internal commercial targets', () => {
  const futureAck = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
  const futureRes7d = new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString();
  const futureRes10d = new Date(Date.now() + 8 * 24 * 3600 * 1000).toISOString();

  // 1. Confirmed Intermediary
  const confirmedSla = computeGrievanceSla({
    acknowledgementDeadline: futureAck,
    isAcknowledged: false,
    resolutionDeadline: futureRes7d,
    status: 'submitted',
    isIntermediary: true,
    intermediaryApplicability: 'applicable',
    governingFramework: GRIEVANCE_FRAMEWORKS.IT_RULES_RULE_3_2,
  });
  assert.equal(confirmedSla.isStatutorySla, true);
  assert.equal(confirmedSla.slaType, 'statutory_rule_3_2');
  assert.equal(confirmedSla.isAckOverdue, false);
  assert.equal(confirmedSla.isResolutionOverdue, false);

  // 2. Pending Legal Review
  const pendingSla = computeGrievanceSla({
    acknowledgementDeadline: futureAck,
    isAcknowledged: false,
    resolutionDeadline: futureRes10d,
    status: 'submitted',
    isIntermediary: false,
    intermediaryApplicability: 'pending_legal_review',
    governingFramework: GRIEVANCE_FRAMEWORKS.PENDING_LEGAL_REVIEW,
  });
  assert.equal(pendingSla.isStatutorySla, false);
  assert.equal(pendingSla.slaType, 'pending_assessment');

  // 3. Commercial B2B Contract Dispute
  const commercialSla = computeGrievanceSla({
    acknowledgementDeadline: futureAck,
    isAcknowledged: false,
    resolutionDeadline: futureRes10d,
    status: 'submitted',
    isIntermediary: false,
    intermediaryApplicability: 'inapplicable',
    governingFramework: GRIEVANCE_FRAMEWORKS.COMMERCIAL_CONTRACT,
  });
  assert.equal(commercialSla.isStatutorySla, false);
  assert.equal(commercialSla.slaType, 'internal_commercial');
});

test('[COMPLIANCE DESK REVIEW] 7. Compliance reviewer can transition intermediary applicability and update resolution target', async () => {
  const { store } = setupMockFirestoreStore();

  store.set('users/sEM5J1HuMCW8RbBTbvnJ5EwaDYA2', {
    id: 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2',
    email: 'skillmatrix24@gmail.com',
    role: 'platform_owner',
  });

  // Initial grievance marked pending_legal_review
  store.set('grievanceRequests/grv_test_review', {
    id: 'grv_test_review',
    ticketNumber: 'GRV-2026-0099',
    userId: 'user_alice',
    userEmail: 'alice@example.com',
    businessId: 'biz_alpha',
    category: GRIEVANCE_CATEGORIES.INTERMEDIARY_CONTENT_ABUSE,
    subject: 'Storefront inquiry under review',
    description: 'Initial review pending verification of merchant storefront.',
    status: GRIEVANCE_STATUSES.SUBMITTED,
    isAcknowledged: true,
    intermediaryApplicability: 'pending_legal_review',
    isIntermediary: false,
    governingFramework: GRIEVANCE_FRAMEWORKS.PENDING_LEGAL_REVIEW,
    resolutionDeadline: new Date(Date.now() + 10 * 86400000).toISOString(),
    resolutionTarget: 'Pending manual legal review of intermediary applicability',
    createdAt: new Date().toISOString(),
  });

  // Action 1: Admin confirms active storefront exists and updates to 'applicable'
  const updateRes1 = await adminUpdateGrievanceAction({
    idToken: 'token_admin',
    grievanceId: 'grv_test_review',
    intermediaryApplicability: 'applicable',
    assignedOfficer: 'Compliance Officer Sharma',
    newInternalNote: 'Verified merchant runs active digital storefront. Rule 3(2) statutory timeline applies.',
  });

  assert.equal(updateRes1.success, true);
  const updatedDoc1 = store.get('grievanceRequests/grv_test_review');
  assert.equal(updatedDoc1.intermediaryApplicability, 'applicable');
  assert.equal(updatedDoc1.isIntermediary, true);
  assert.equal(updatedDoc1.governingFramework, GRIEVANCE_FRAMEWORKS.IT_RULES_RULE_3_2);
  assert.match(updatedDoc1.resolutionTarget, /Rule 3\(2\)/);

  // Action 2: Admin determines complaint is purely commercial and updates to 'inapplicable'
  const updateRes2 = await adminUpdateGrievanceAction({
    idToken: 'token_admin',
    grievanceId: 'grv_test_review',
    intermediaryApplicability: 'inapplicable',
    newInternalNote: 'Investigation confirmed no public hosted storefront. Classified as commercial dispute.',
  });

  assert.equal(updateRes2.success, true);
  const updatedDoc2 = store.get('grievanceRequests/grv_test_review');
  assert.equal(updatedDoc2.intermediaryApplicability, 'inapplicable');
  assert.equal(updatedDoc2.isIntermediary, false);
  assert.equal(updatedDoc2.governingFramework, GRIEVANCE_FRAMEWORKS.COMMERCIAL_CONTRACT);
  assert.match(updatedDoc2.resolutionTarget, /internal commercial review target/i);
});

test('[END-TO-END DATA RIGHTS] 8. Data erasure notice and export notice correctly cite Section 44 annual return date and Chapter XIX investigation', async () => {
  const { store } = setupMockFirestoreStore();

  store.set('users/user_alice', {
    id: 'user_alice',
    email: 'alice@example.com',
    role: 'merchant',
    businessId: 'biz_alpha',
  });
  store.set('businesses/biz_alpha', {
    id: 'biz_alpha',
    name: 'Alpha Retail',
    ownerId: 'user_alice',
  });

  // 1. Submit Data Erasure Request
  const erasureRes = await submitDataRightsRequestAction({
    idToken: 'token_alice',
    requestType: DATA_RIGHTS_TYPES.DATA_ERASURE,
    description: 'Account closure and profile erasure request',
  });

  assert.equal(erasureRes.success, true);
  assert.ok(erasureRes.retentionNotice);

  // Must reference Section 36, Section 44 annual return, Chapter XVIII proceedings and Chapter XIX investigation
  assert.match(erasureRes.retentionNotice, /Section 36 of the Central Goods and Services Tax/i);
  assert.match(erasureRes.retentionNotice, /due date of furnishing the annual return \(under Section 44\)/i);
  assert.match(erasureRes.retentionNotice, /Chapter XVIII/);
  assert.match(erasureRes.retentionNotice, /investigation for an offence under Chapter XIX/);
  assert.match(erasureRes.retentionNotice, /General CRM customer leads and marketing prospect lists will be purged/i);

  // 2. Generate User Data Export
  const exportRes = await generateUserDataExportAction({
    idToken: 'token_alice',
  });

  assert.equal(exportRes.success, true);
  assert.ok(exportRes.exportData);
  assert.ok(exportRes.exportData.exportMetadata);

  const notice = exportRes.exportData.exportMetadata.statutoryRetentionNotice;
  assert.match(notice, /Section 36/);
  assert.match(notice, /Section 44/);
  assert.match(notice, /Chapter XVIII/);
  assert.match(notice, /Chapter XIX/);
});
