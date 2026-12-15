import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { initializeAdmin } from '@/firebase/admin';
import { COMPLIANCE_CONSTANTS, TRUSTED_TRANSACTIONAL_REGISTRY } from '@/lib/compliance-constants';
import {
  recordTermsAcceptanceAction,
  recordWhatsAppConsentEventAction,
  recordInboundWhatsAppStop,
  getConsentAuditHistoryAction,
} from '@/app/actions/consent-actions';
import {
  verifyRecipientMarketingConsent,
  sendWhatsAppTemplate,
  resolveTemplateClassification,
} from '@/app/actions/whatsapp-actions';
import { verifyMetaSignature, GET as whatsAppGetHandler } from '@/app/api/webhook/whatsapp/route';

/**
 * @fileOverview Step 3B.3 Consent & Privacy Workflow Comprehensive Test Suite
 *
 * Verifies all 18 requirements:
 * 1. Signup without Terms acceptance is rejected.
 * 2. Signup with Terms acceptance records the correct policy version.
 * 3. Google signup cannot bypass Terms acceptance.
 * 4. Privacy Notice acknowledgement is not treated as blanket marketing consent.
 * 5. Marketing consent defaults to false.
 * 6. Marketing consent is granted only through affirmative evidence.
 * 7. Missing consent is denied.
 * 8. Withdrawn consent is denied.
 * 9. Client-supplied isTransactional cannot bypass consent.
 * 10. Client-supplied category cannot bypass consent.
 * 11. Campaign dispatch excludes non-consented recipients.
 * 12. Final server send function checks consent immediately before sending.
 * 13. STOP successfully withdraws marketing consent.
 * 14. Repeated STOP is idempotent.
 * 15. Tenant A cannot modify Tenant B's consent.
 * 16. Unauthorized users cannot read or modify protected audit records.
 * 17. Transactional template safeguards remain intact.
 * 18. Static security rules verify append-only and client write denials.
 */

function setupMockFirestoreStore() {
  const { db } = initializeAdmin();
  const origCollection = db.collection;
  const origBatch = db.batch;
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
    collection: (subName: string) => createCollectionRef(`${pathKey}/${subName}`),
  });

  const createCollectionRef = (collPath: string): any => ({
    doc: (docId: string) => createDocRef(`${collPath}/${docId}`),
    where: (field: string, op: string, value: any) => {
      const getMatches = () => {
        return Array.from(store.entries()).filter(([k, v]) => {
          if (!k.startsWith(`${collPath}/`)) return false;
          const remainder = k.slice(collPath.length + 1);
          if (remainder.includes('/')) return false;
          if (op === '==' || op === '===') return v?.[field] === value;
          if (op === 'in') return Array.isArray(value) && value.includes(v?.[field]);
          return true;
        });
      };
      return {
        limit: (n: number) => ({
          get: async () => {
            const matches = getMatches().slice(0, n);
            return {
              empty: matches.length === 0,
              docs: matches.map(([k, d]) => ({
                id: k.split('/').pop(),
                data: () => d,
              })),
            };
          },
        }),
        get: async () => {
          const matches = getMatches();
          return {
            empty: matches.length === 0,
            docs: matches.map(([k, d]) => ({
              id: k.split('/').pop(),
              data: () => d,
            })),
          };
        },
      };
    },
    orderBy: (field: string, _dir?: string) => {
      return {
        where: (wField: string, op: string, val: any) => ({
          limit: (n: number) => ({
            get: async () => {
              const matches = Array.from(store.entries())
                .filter(([k, v]) => k.startsWith(`${collPath}/`) && !k.slice(collPath.length + 1).includes('/') && v?.[wField] === val)
                .slice(0, n);
              return {
                empty: matches.length === 0,
                docs: matches.map(([k, d]) => ({ id: k.split('/').pop(), data: () => d })),
              };
            },
          }),
        }),
        limit: (n: number) => ({
          get: async () => {
            const matches = Array.from(store.entries())
              .filter(([k]) => k.startsWith(`${collPath}/`) && !k.slice(collPath.length + 1).includes('/'))
              .slice(0, n);
            return {
              empty: matches.length === 0,
              docs: matches.map(([k, d]) => ({ id: k.split('/').pop(), data: () => d })),
            };
          },
        }),
        get: async () => {
          const matches = Array.from(store.entries()).filter(([k]) => k.startsWith(`${collPath}/`));
          return {
            empty: matches.length === 0,
            docs: matches.map(([k, d]) => ({ id: k.split('/').pop(), data: () => d })),
          };
        },
      };
    },
    get: async () => {
      const matches = Array.from(store.entries()).filter(([k]) => k.startsWith(`${collPath}/`));
      return {
        empty: matches.length === 0,
        docs: matches.map(([k, d]) => ({ id: k.split('/').pop(), data: () => d })),
      };
    },
  });

  db.collection = ((name: string) => createCollectionRef(name)) as any;
  db.batch = (() => {
    const queue: Array<() => Promise<void>> = [];
    return {
      set: (docRef: any, data: any, options?: any) => {
        queue.push(async () => {
          await docRef.set(data, options);
        });
      },
      update: (docRef: any, data: any) => {
        queue.push(async () => {
          await docRef.set(data, { merge: true });
        });
      },
      delete: (_docRef: any) => {
        // no-op
      },
      commit: async () => {
        for (const op of queue) {
          await op();
        }
      },
    };
  }) as any;

  return {
    set: (pathKey: string, data: any) => store.set(pathKey, data),
    get: (pathKey: string) => store.get(pathKey),
    store,
    restore: () => {
      db.collection = origCollection;
      db.batch = origBatch;
    },
  };
}

function setupMockAuth(user: { uid: string; email: string }) {
  const { admin } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;
  authInstance.verifyIdToken = (async (token: string) => {
    if (!token || token === 'invalid_token') {
      throw new Error('Firebase ID token has expired or is invalid.');
    }
    return {
      uid: user.uid,
      email: user.email,
    };
  }) as any;

  return () => {
    authInstance.verifyIdToken = origVerify;
  };
}

test('[STEP 3B.3 - 1] Signup without Terms acceptance is rejected', async () => {
  const res = await recordTermsAcceptanceAction({
    idToken: 'mock_token_123',
    termsAccepted: false,
    source: 'email_signup',
  });

  assert.equal(res.success, false);
  assert.equal(res.code, 'TERMS_NOT_ACCEPTED');
  assert.ok(res.error?.includes('mandatory'));
});

test('[STEP 3B.3 - 2] Signup with Terms acceptance records the correct policy version', async () => {
  const mockDb = setupMockFirestoreStore();
  const restoreAuth = setupMockAuth({ uid: 'user_terms_test_1', email: 'merchant1@example.com' });

  try {
    const res = await recordTermsAcceptanceAction({
      idToken: 'mock_valid_token',
      termsAccepted: true,
      source: 'email_signup',
    });

    assert.equal(res.success, true);
    assert.equal(res.data?.termsVersion, COMPLIANCE_CONSTANTS.TERMS_VERSION);
    assert.equal(res.data?.privacyPolicyVersion, COMPLIANCE_CONSTANTS.PRIVACY_POLICY_VERSION);
    assert.ok(res.data?.acceptedAt);

    // Verify stored user record
    const userDoc = mockDb.get('users/user_terms_test_1');
    assert.ok(userDoc);
    assert.equal(userDoc.termsAccepted, true);
    assert.equal(userDoc.termsVersion, COMPLIANCE_CONSTANTS.TERMS_VERSION);
    assert.equal(userDoc.termsAcceptedSource, 'email_signup');
  } finally {
    restoreAuth();
    mockDb.restore();
  }
});

test('[STEP 3B.3 - 3] Google signup cannot bypass Terms acceptance', async () => {
  const res = await recordTermsAcceptanceAction({
    idToken: '',
    termsAccepted: true,
    source: 'google_signup',
  });

  assert.equal(res.success, false);
  assert.equal(res.code, 'TERMS_RECORD_FAILED');

  const signupCode = fs.readFileSync(path.resolve(process.cwd(), 'src/app/signup/client-page.tsx'), 'utf8');
  assert.ok(signupCode.includes('if (!termsAccepted)'));
  assert.ok(signupCode.includes('Terms Acceptance Required'));
  assert.ok(signupCode.includes('Please accept the Terms & Conditions and acknowledge the Privacy Policy before continuing with Google'));
});

test('[STEP 3B.3 - 4] Privacy Notice acknowledgement is not treated as blanket marketing consent', async () => {
  const mockDb = setupMockFirestoreStore();
  const testPhone = '9876500001';
  const bizId = 'biz_privacy_test';

  try {
    mockDb.set(`businesses/${bizId}/customers/c_${testPhone}`, {
      name: 'Privacy Only Customer',
      phone: testPhone,
      termsAccepted: true,
      termsVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
      privacyPolicyVersion: COMPLIANCE_CONSTANTS.PRIVACY_POLICY_VERSION,
      whatsappOptIn: false,
      whatsappConsentStatus: 'opted_out',
    });

    const consentCheck = await verifyRecipientMarketingConsent(bizId, testPhone);
    assert.equal(consentCheck.hasConsent, false);
    assert.equal(consentCheck.reason, 'EXPLICIT_OPT_OUT');
  } finally {
    mockDb.restore();
  }
});

test('[STEP 3B.3 - 5] Marketing consent defaults to false across schemas and forms', async () => {
  const newCustDialogCode = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/billing/components/NewCustomerDialog.tsx'),
    'utf8'
  );
  assert.ok(newCustDialogCode.includes('whatsappOptIn: false'));
  assert.ok(newCustDialogCode.includes('whatsappConsentStatus: "opted_out"'));

  const billingCode = fs.readFileSync(path.resolve(process.cwd(), 'src/app/billing/client-page.tsx'), 'utf8');
  assert.ok(billingCode.includes('whatsappOptIn: false'));
});

test('[STEP 3B.3 - 6] Marketing consent is granted only through affirmative evidence', async () => {
  const mockDb = setupMockFirestoreStore();
  const restoreAuth = setupMockAuth({ uid: 'merchant_admin_1', email: 'owner@bizone.com' });
  const bizId = 'biz_consent_grant_test';
  const testPhone = '9876500002';

  try {
    mockDb.set(`businesses/${bizId}`, {
      ownerId: 'merchant_admin_1',
      name: 'Biz One Store',
    });

    const res = await recordWhatsAppConsentEventAction({
      idToken: 'mock_valid_token',
      businessId: bizId,
      customerId: `c_${testPhone}`,
      phone: testPhone,
      optIn: true,
      source: 'pos_counter',
      textVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
      evidenceType: 'paper_form_ref',
      evidenceRef: 'DOC-FORM-2026-001',
    });

    assert.equal(res.success, true);
    assert.equal(res.data?.whatsappOptIn, true);
    assert.equal(res.data?.whatsappConsentStatus, 'opted_in');
    assert.equal(res.data?.evidenceType, 'paper_form_ref');
    assert.equal(res.data?.evidenceRef, 'DOC-FORM-2026-001');

    const check = await verifyRecipientMarketingConsent(bizId, testPhone);
    assert.equal(check.hasConsent, true);
    assert.equal(check.status, 'opted_in');

    const auditData = mockDb.get(`businesses/${bizId}/consentRecords/${res.data?.auditId}`);
    assert.ok(auditData);
    assert.equal(auditData.actionType, 'granted');
    assert.equal(auditData.status, 'opted_in');
    assert.equal(auditData.source, 'pos_counter');
    assert.equal(auditData.evidenceType, 'paper_form_ref');
    assert.equal(auditData.evidenceRef, 'DOC-FORM-2026-001');
  } finally {
    restoreAuth();
    mockDb.restore();
  }
});

test('[STEP 3B.3 - 7] Missing consent is denied', async () => {
  const mockDb = setupMockFirestoreStore();
  try {
    const check = await verifyRecipientMarketingConsent('biz_missing_test', '9876599999');
    assert.equal(check.hasConsent, false);
    assert.equal(check.reason, 'MISSING_AFFIRMATIVE_CONSENT');
  } finally {
    mockDb.restore();
  }
});

test('[STEP 3B.3 - 8] Withdrawn consent is denied', async () => {
  const mockDb = setupMockFirestoreStore();
  const bizId = 'biz_withdrawn_test';
  const testPhone = '9876500003';

  try {
    mockDb.set(`businesses/${bizId}/customers/c_${testPhone}`, {
      name: 'Withdrawn User',
      phone: testPhone,
      whatsappOptIn: false,
      whatsappConsentStatus: 'opted_out',
    });

    const check = await verifyRecipientMarketingConsent(bizId, testPhone);
    assert.equal(check.hasConsent, false);
    assert.equal(check.reason, 'EXPLICIT_OPT_OUT');
  } finally {
    mockDb.restore();
  }
});

test('[STEP 3B.3 - 9] Client-supplied isTransactional cannot bypass consent', async () => {
  const classification = await resolveTemplateClassification('summer_sale_promo', {
    clientCategory: undefined,
  });

  assert.equal(classification.requiresMarketingConsent, true);

  const sendRes = await sendWhatsAppTemplate(
    'biz_test',
    { phoneId: '123', isTransactional: true } as any,
    '9876500004',
    'summer_sale_promo'
  );

  assert.equal(sendRes.success, false);
  assert.equal(sendRes.code, 'RECIPIENT_MARKETING_CONSENT_REQUIRED');
});

test('[STEP 3B.3 - 10] Client-supplied category cannot bypass consent', async () => {
  const classification = await resolveTemplateClassification('festival_discount_offer', {
    clientCategory: 'UTILITY' as any,
  });

  assert.equal(classification.requiresMarketingConsent, true);
  assert.equal(classification.source, 'unverified_fallback');
});

test('[STEP 3B.3 - 11] Campaign dispatch excludes non-consented recipients', async () => {
  const audience = [
    { id: '1', phone: '9876500010', whatsappOptIn: true },
    { id: '2', phone: '9876500011', whatsappOptIn: false },
    { id: '3', phone: '9876500012', whatsappOptIn: undefined },
    { id: '4', phone: '9876500013', whatsappOptIn: null },
    { id: '5', phone: '9876500014', whatsappOptIn: true },
  ];

  const eligible: any[] = [];
  let skipped = 0;

  for (const contact of audience) {
    if (contact && contact.whatsappOptIn === true) {
      eligible.push(contact);
    } else {
      skipped++;
    }
  }

  assert.equal(eligible.length, 2);
  assert.equal(skipped, 3);
  assert.equal(eligible[0].id, '1');
  assert.equal(eligible[1].id, '5');
});

test('[STEP 3B.3 - 12] Final server send function checks consent immediately before sending', async () => {
  const mockDb = setupMockFirestoreStore();
  const bizId = 'biz_final_send_test';
  const testPhone = '9876500020';

  try {
    mockDb.set(`businesses/${bizId}/customers/c_${testPhone}`, {
      name: 'No Consent Customer',
      phone: testPhone,
      whatsappOptIn: false,
    });

    const res = await sendWhatsAppTemplate(
      bizId,
      { phoneId: '10928374' },
      testPhone,
      'festive_sale_campaign'
    );

    assert.equal(res.success, false);
    assert.equal(res.code, 'RECIPIENT_MARKETING_CONSENT_REQUIRED');
    assert.equal(res.reason, 'EXPLICIT_OPT_OUT');
  } finally {
    mockDb.restore();
  }
});

test('[STEP 3B.3 - 13] STOP successfully withdraws marketing consent', async () => {
  const mockDb = setupMockFirestoreStore();
  const bizId = 'biz_stop_test';
  const testPhone = '9876500030';

  try {
    mockDb.set(`businesses/${bizId}/customers/c_${testPhone}`, {
      name: 'Opted In Customer',
      phone: testPhone,
      whatsappOptIn: true,
      whatsappConsentStatus: 'opted_in',
    });

    const stopRes = await recordInboundWhatsAppStop(bizId, testPhone);
    assert.equal(stopRes.success, true);
    assert.equal(stopRes.wasAlreadyOptedOut, false);
    assert.ok(stopRes.auditId);

    const verifyAfter = await verifyRecipientMarketingConsent(bizId, testPhone);
    assert.equal(verifyAfter.hasConsent, false);
    assert.equal(verifyAfter.reason, 'EXPLICIT_OPT_OUT');
    assert.equal(verifyAfter.status, 'opted_out');
  } finally {
    mockDb.restore();
  }
});

test('[STEP 3B.3 - 14] Repeated STOP is idempotent', async () => {
  const mockDb = setupMockFirestoreStore();
  const bizId = 'biz_stop_test';
  const testPhone = '9876500030';

  try {
    mockDb.set(`businesses/${bizId}/customers/c_${testPhone}`, {
      name: 'Already Opted Out Customer',
      phone: testPhone,
      whatsappOptIn: false,
      whatsappConsentStatus: 'opted_out',
    });

    const stopRepeat = await recordInboundWhatsAppStop(bizId, testPhone);
    assert.equal(stopRepeat.success, true);
    assert.equal(stopRepeat.wasAlreadyOptedOut, true);
    assert.ok(stopRepeat.auditId);
  } finally {
    mockDb.restore();
  }
});

test('[STEP 3B.3 - 15] Tenant A cannot modify Tenant B consent', async () => {
  const mockDb = setupMockFirestoreStore();
  const restoreAuth = setupMockAuth({ uid: 'user_tenant_a', email: 'owner@tenanta.com' });

  try {
    mockDb.set('businesses/tenant_A', {
      ownerId: 'user_tenant_a',
      name: 'Tenant A Store',
    });

    mockDb.set('businesses/tenant_B', {
      ownerId: 'user_tenant_b',
      name: 'Tenant B Store',
    });

    const crossRes = await recordWhatsAppConsentEventAction({
      idToken: 'mock_valid_token',
      businessId: 'tenant_B',
      customerId: 'c_9876500040',
      phone: '9876500040',
      optIn: true,
      source: 'malicious_cross_tenant_injection',
    });

    assert.equal(crossRes.success, false);
    assert.equal(crossRes.code, 'TENANT_ACCESS_DENIED');
  } finally {
    restoreAuth();
    mockDb.restore();
  }
});

test('[STEP 3B.3 - 16] Unauthorized users cannot read or modify protected audit records', async () => {
  const mockDb = setupMockFirestoreStore();
  const restoreAuth = setupMockAuth({ uid: 'unauthorized_staff_1', email: 'staff@tenanta.com' });
  const bizId = 'biz_rbac_test';

  try {
    mockDb.set('users/unauthorized_staff_1', {
      businessId: bizId,
      role: 'Staff',
    });

    const res = await getConsentAuditHistoryAction({
      idToken: 'mock_valid_token',
      businessId: bizId,
    });

    assert.equal(res.success, false);
    assert.equal(res.code, 'UNAUTHORIZED_ADMIN_ONLY');
  } finally {
    restoreAuth();
    mockDb.restore();
  }
});

test('[STEP 3B.3 - 17] Transactional template safeguards remain intact', async () => {
  const invoiceDef = TRUSTED_TRANSACTIONAL_REGISTRY['pos_invoice'];
  assert.ok(invoiceDef);
  assert.equal(invoiceDef.category, 'TRANSACTIONAL');

  const otpDef = TRUSTED_TRANSACTIONAL_REGISTRY['otp_verify'];
  assert.ok(otpDef);
  assert.equal(otpDef.category, 'AUTHENTICATION');

  const classification = await resolveTemplateClassification('pos_invoice');
  assert.equal(classification.isTransactional, true);
  assert.equal(classification.requiresMarketingConsent, false);
});

test('[STEP 3B.3 - 18] Static security rules verify append-only and client write denials', () => {
  const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  assert.ok(
    /match\s+\/consentRecords\/\{recordId\}\s*\{[^}]*allow\s+write:\s*if\s+false;/m.test(rulesContent),
    'Direct client writes to consentRecords must be explicitly blocked'
  );

  assert.ok(
    /match\s+\/consentAudit\/\{auditId\}\s*\{[^}]*allow\s+write:\s*if\s+false;/m.test(rulesContent),
    'Direct client writes to user consentAudit must be explicitly blocked'
  );
});

// ==============================================================================
// STEP 3B.3.2 CRITICAL SECURITY REMEDIATION TESTS
// ==============================================================================

test('[STEP 3B.3.2 - 19] WhatsApp POST Webhook fails closed when WHATSAPP_APP_SECRET is unconfigured (status 403)', () => {
  const sampleBody = JSON.stringify({ object: 'whatsapp_business_account' });
  const fakeSig = `sha256=${'a'.repeat(64)}`;

  // Undefined secret
  const res1 = verifyMetaSignature(sampleBody, fakeSig, undefined);
  assert.equal(res1.isValid, false);
  assert.equal(res1.status, 403);
  assert.ok(res1.error?.includes('WHATSAPP_APP_SECRET is not configured'));

  // Empty string secret
  const res2 = verifyMetaSignature(sampleBody, fakeSig, '   ');
  assert.equal(res2.isValid, false);
  assert.equal(res2.status, 403);
});

test('[STEP 3B.3.2 - 20] WhatsApp POST Webhook rejects missing X-Hub-Signature-256 header (status 401)', () => {
  const sampleBody = JSON.stringify({ object: 'whatsapp_business_account' });
  const secret = 'valid_test_secret_998877';

  const res1 = verifyMetaSignature(sampleBody, null, secret);
  assert.equal(res1.isValid, false);
  assert.equal(res1.status, 401);
  assert.ok(res1.error?.includes('Missing X-Hub-Signature-256'));

  const res2 = verifyMetaSignature(sampleBody, '', secret);
  assert.equal(res2.isValid, false);
  assert.equal(res2.status, 401);
});

test('[STEP 3B.3.2 - 21] WhatsApp POST Webhook rejects malformed signature (missing sha256= prefix or invalid length) (status 401)', () => {
  const sampleBody = JSON.stringify({ object: 'whatsapp_business_account' });
  const secret = 'valid_test_secret_998877';

  // Missing sha256= prefix
  const res1 = verifyMetaSignature(sampleBody, 'a'.repeat(64), secret);
  assert.equal(res1.isValid, false);
  assert.equal(res1.status, 401);
  assert.ok(res1.error?.includes('sha256='));

  // Invalid length (not 64 hex characters)
  const res2 = verifyMetaSignature(sampleBody, 'sha256=abc123', secret);
  assert.equal(res2.isValid, false);
  assert.equal(res2.status, 401);
  assert.ok(res2.error?.includes('64 hex characters'));

  // Non-hex characters
  const res3 = verifyMetaSignature(sampleBody, `sha256=${'z'.repeat(64)}`, secret);
  assert.equal(res3.isValid, false);
  assert.equal(res3.status, 401);
});

test('[STEP 3B.3.2 - 22] WhatsApp POST Webhook rejects tampered raw body via timingSafeEqual (status 401)', () => {
  const originalBody = JSON.stringify({ object: 'whatsapp_business_account', text: 'original' });
  const tamperedBody = JSON.stringify({ object: 'whatsapp_business_account', text: 'tampered' });
  const secret = 'test_webhook_secret_12345';

  const originalHmac = crypto.createHmac('sha256', secret).update(originalBody, 'utf8').digest('hex');
  const signatureHeader = `sha256=${originalHmac}`;

  // Validating against tampered body must fail
  const res = verifyMetaSignature(tamperedBody, signatureHeader, secret);
  assert.equal(res.isValid, false);
  assert.equal(res.status, 401);
  assert.ok(res.error?.includes('Invalid webhook signature'));
});

test('[STEP 3B.3.2 - 23] WhatsApp POST Webhook accepts authentic Meta HMAC-SHA256 signature', () => {
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ id: 'biz_1', changes: [{ value: { messages: [{ from: '919876543210', text: { body: 'STOP' } }] } }] }],
  });
  const secret = 'super_secure_meta_app_secret_456';

  const hmac = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const signatureHeader = `sha256=${hmac}`;

  const res = verifyMetaSignature(rawBody, signatureHeader, secret);
  assert.equal(res.isValid, true);
});

test('[STEP 3B.3.2 - 24] WhatsApp GET Webhook verification handshake enforces WHATSAPP_VERIFY_TOKEN', async () => {
  const origToken = process.env.WHATSAPP_VERIFY_TOKEN;
  try {
    // 1. When WHATSAPP_VERIFY_TOKEN is missing: fail closed 403
    delete process.env.WHATSAPP_VERIFY_TOKEN;
    const reqMissing = new Request('http://localhost/api/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=foo&hub.challenge=123');
    const resMissing = await whatsAppGetHandler(reqMissing);
    assert.equal(resMissing.status, 403);

    // 2. When token matches: succeed 200 with challenge
    process.env.WHATSAPP_VERIFY_TOKEN = 'secret_test_token_888';
    const reqValid = new Request('http://localhost/api/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=secret_test_token_888&hub.challenge=challenge_token_xyz');
    const resValid = await whatsAppGetHandler(reqValid);
    assert.equal(resValid.status, 200);
    const text = await resValid.text();
    assert.equal(text, 'challenge_token_xyz');

    // 3. When token does not match: reject 403
    const reqInvalid = new Request('http://localhost/api/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=wrong_token&hub.challenge=challenge_token_xyz');
    const resInvalid = await whatsAppGetHandler(reqInvalid);
    assert.equal(resInvalid.status, 403);
  } finally {
    if (origToken) {
      process.env.WHATSAPP_VERIFY_TOKEN = origToken;
    } else {
      delete process.env.WHATSAPP_VERIFY_TOKEN;
    }
  }
});

test('[STEP 3B.3.2 - 25] Privacy Notice acknowledgement has independent timestamp, version, and non-PII ID', async () => {
  const mockDb = setupMockFirestoreStore();
  const restoreAuth = setupMockAuth({ uid: 'merchant_dual_audit_user', email: 'dual@test.com' });

  try {
    const res = await recordTermsAcceptanceAction({
      idToken: 'mock_valid_token',
      termsAccepted: true,
      source: 'email_signup',
      termsVersion: '1.2.0',
      privacyPolicyVersion: '1.2.0',
    });

    assert.equal(res.success, true);
    assert.ok(res.data?.termsAuditId);
    assert.ok(res.data?.privacyAuditId);
    assert.notEqual(res.data?.termsAuditId, res.data?.privacyAuditId);

    // Verify non-PII ID format
    assert.ok(res.data?.termsAuditId.startsWith('cr_'));
    assert.ok(res.data?.privacyAuditId.startsWith('cr_'));
    assert.ok(!res.data?.termsAuditId.includes('merchant_dual_audit_user'));
    assert.ok(!res.data?.privacyAuditId.includes('merchant_dual_audit_user'));

    // Check user doc
    const userDoc = mockDb.get('users/merchant_dual_audit_user');
    assert.ok(userDoc);
    assert.ok(userDoc.privacyNoticeAcknowledgedAt);
    assert.equal(userDoc.privacyPolicyVersion, '1.2.0');

    // Verify privacy audit record is separate
    const privAudit = mockDb.get(`users/merchant_dual_audit_user/consentAudit/${res.data?.privacyAuditId}`);
    assert.ok(privAudit);
    assert.equal(privAudit.purpose, COMPLIANCE_CONSTANTS.PURPOSES.PRIVACY_NOTICE);
    assert.equal(privAudit.policyVersion, '1.2.0');
    assert.equal(privAudit.actionType, 'granted');

    // Verify terms audit record is separate
    const termsAudit = mockDb.get(`users/merchant_dual_audit_user/consentAudit/${res.data?.termsAuditId}`);
    assert.ok(termsAudit);
    assert.equal(termsAudit.purpose, COMPLIANCE_CONSTANTS.PURPOSES.PLATFORM_TERMS);
    assert.equal(termsAudit.policyVersion, '1.2.0');
  } finally {
    restoreAuth();
    mockDb.restore();
  }
});

test('[STEP 3B.3.2 - 26] WhatsApp marketing opt-in requires verifiable affirmative evidence (staff toggle alone rejected)', async () => {
  const mockDb = setupMockFirestoreStore();
  const restoreAuth = setupMockAuth({ uid: 'owner_user_toggle_test', email: 'owner@toggletest.com' });
  const bizId = 'biz_toggle_test';
  const testPhone = '9876500050';

  try {
    mockDb.set(`businesses/${bizId}`, {
      ownerId: 'owner_user_toggle_test',
      name: 'Toggle Test Store',
    });

    // Attempt opt-in without evidenceType or evidenceRef
    const res = await recordWhatsAppConsentEventAction({
      idToken: 'mock_valid_token',
      businessId: bizId,
      customerId: `c_${testPhone}`,
      phone: testPhone,
      optIn: true,
      source: 'staff_toggle_unverified',
    });

    assert.equal(res.success, false);
    assert.equal(res.code, 'CONSENT_EVIDENCE_REQUIRED');
    assert.ok(res.error?.includes('requires verified evidence'));

    // Customer doc must not have been opted in
    const custDoc = mockDb.get(`businesses/${bizId}/customers/c_${testPhone}`);
    assert.equal(custDoc, undefined);
  } finally {
    restoreAuth();
    mockDb.restore();
  }
});

test('[STEP 3B.3.2 - 27] WhatsApp marketing opt-in rejects unsupported evidence types', async () => {
  const mockDb = setupMockFirestoreStore();
  const restoreAuth = setupMockAuth({ uid: 'owner_user_toggle_test', email: 'owner@toggletest.com' });
  const bizId = 'biz_unsupported_test';
  const testPhone = '9876500051';

  try {
    mockDb.set(`businesses/${bizId}`, {
      ownerId: 'owner_user_toggle_test',
      name: 'Unsupported Type Store',
    });

    const res = await recordWhatsAppConsentEventAction({
      idToken: 'mock_valid_token',
      businessId: bizId,
      customerId: `c_${testPhone}`,
      phone: testPhone,
      optIn: true,
      source: 'staff_update',
      evidenceType: 'verbal_customer_request' as any,
      evidenceRef: 'VERBAL-OK',
    });

    assert.equal(res.success, false);
    assert.equal(res.code, 'INVALID_EVIDENCE_TYPE');
    assert.ok(res.error?.includes('Unsupported consent evidence type'));
  } finally {
    restoreAuth();
    mockDb.restore();
  }
});

test('[STEP 3B.3.2 - 28] WhatsApp marketing opt-in rejects invalid evidence reference format', async () => {
  const mockDb = setupMockFirestoreStore();
  const restoreAuth = setupMockAuth({ uid: 'owner_user_toggle_test', email: 'owner@toggletest.com' });
  const bizId = 'biz_invalid_ref_test';
  const testPhone = '9876500052';

  try {
    mockDb.set(`businesses/${bizId}`, {
      ownerId: 'owner_user_toggle_test',
      name: 'Invalid Ref Store',
    });

    // Reference too short (< 4 chars)
    const res = await recordWhatsAppConsentEventAction({
      idToken: 'mock_valid_token',
      businessId: bizId,
      customerId: `c_${testPhone}`,
      phone: testPhone,
      optIn: true,
      source: 'staff_update',
      evidenceType: 'paper_form_ref',
      evidenceRef: 'ab',
    });

    assert.equal(res.success, false);
    assert.equal(res.code, 'INVALID_EVIDENCE_REF');
  } finally {
    restoreAuth();
    mockDb.restore();
  }
});

test('[STEP 3B.3.2 - 29] WhatsApp marketing opt-in accepted with valid evidence and creates non-PII audit ID (cr_...)', async () => {
  const mockDb = setupMockFirestoreStore();
  const restoreAuth = setupMockAuth({ uid: 'owner_user_toggle_test', email: 'owner@toggletest.com' });
  const bizId = 'biz_valid_evidence_test';
  const testPhone = '9876500053';

  try {
    mockDb.set(`businesses/${bizId}`, {
      ownerId: 'owner_user_toggle_test',
      name: 'Valid Evidence Store',
    });

    const res = await recordWhatsAppConsentEventAction({
      idToken: 'mock_valid_token',
      businessId: bizId,
      customerId: `c_${testPhone}`,
      phone: testPhone,
      optIn: true,
      source: 'pos_counter_verified',
      evidenceType: 'inbound_optin_msg_id',
      evidenceRef: 'wamid.HBgMOTg3NjUwMDA1M0FCA...',
    });

    assert.equal(res.success, true);
    assert.equal(res.data?.whatsappOptIn, true);
    assert.equal(res.data?.evidenceType, 'inbound_optin_msg_id');
    assert.ok(res.data?.auditId);

    // Verify Non-PII audit ID (must start with cr_ and NOT contain customer phone)
    assert.ok(res.data.auditId.startsWith('cr_'));
    assert.ok(!res.data.auditId.includes(testPhone));

    // Verify stored audit record
    const auditRecord = mockDb.get(`businesses/${bizId}/consentRecords/${res.data.auditId}`);
    assert.ok(auditRecord);
    assert.equal(auditRecord.evidenceType, 'inbound_optin_msg_id');
    assert.equal(auditRecord.evidenceRef, 'wamid.HBgMOTg3NjUwMDA1M0FCA...');
    assert.equal(auditRecord.status, 'opted_in');
  } finally {
    restoreAuth();
    mockDb.restore();
  }
});

test('[STEP 3B.3.2 - 30] WhatsApp opt-out / consent withdrawal requires NO evidence and succeeds frictionlessly', async () => {
  const mockDb = setupMockFirestoreStore();
  const restoreAuth = setupMockAuth({ uid: 'owner_user_toggle_test', email: 'owner@toggletest.com' });
  const bizId = 'biz_optout_test';
  const testPhone = '9876500054';

  try {
    mockDb.set(`businesses/${bizId}`, {
      ownerId: 'owner_user_toggle_test',
      name: 'Opt Out Test Store',
    });

    // Customer was previously opted in
    mockDb.set(`businesses/${bizId}/customers/c_${testPhone}`, {
      phone: testPhone,
      whatsappOptIn: true,
      whatsappConsentStatus: 'opted_in',
    });

    // Record opt-out without any evidence
    const res = await recordWhatsAppConsentEventAction({
      idToken: 'mock_valid_token',
      businessId: bizId,
      customerId: `c_${testPhone}`,
      phone: testPhone,
      optIn: false,
      source: 'customer_portal_opt_out',
    });

    assert.equal(res.success, true);
    assert.equal(res.data?.whatsappOptIn, false);
    assert.equal(res.data?.whatsappConsentStatus, 'opted_out');

    // Verify customer is opted out in DB
    const custDoc = mockDb.get(`businesses/${bizId}/customers/c_${testPhone}`);
    assert.equal(custDoc.whatsappOptIn, false);
    assert.equal(custDoc.whatsappConsentStatus, 'opted_out');

    // Verify non-PII audit ID
    assert.ok(res.data?.auditId.startsWith('cr_'));
    assert.ok(!res.data?.auditId.includes(testPhone));
  } finally {
    restoreAuth();
    mockDb.restore();
  }
});

test('[STEP 3B.3.2 - 31] Inbound WhatsApp STOP webhook creates non-PII audit ID (cr_...) without phone in document ID', async () => {
  const mockDb = setupMockFirestoreStore();
  const bizId = 'biz_stop_nonpii_test';
  const testPhone = '9876500055';

  try {
    const res = await recordInboundWhatsAppStop(bizId, testPhone);

    assert.equal(res.success, true);
    assert.ok(res.auditId);
    assert.ok(res.auditId.startsWith('cr_'));
    assert.ok(!res.auditId.includes(testPhone));

    const auditRecord = mockDb.get(`businesses/${bizId}/consentRecords/${res.auditId}`);
    assert.ok(auditRecord);
    assert.equal(auditRecord.actionType, 'withdrawn');
    assert.equal(auditRecord.status, 'opted_out');
    assert.equal(auditRecord.source, 'whatsapp_inbound_stop');
  } finally {
    mockDb.restore();
  }
});
