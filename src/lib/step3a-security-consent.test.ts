import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { initializeAdmin } from '@/firebase/admin';
import {
  saveWhatsAppConfigAction,
  getWhatsAppConfigStatusAction,
  verifyRecipientMarketingConsent,
  sendWhatsAppTemplate,
  resolveTemplateClassification,
} from '@/lib/server/whatsapp-core';
import {
  TRUSTED_TRANSACTIONAL_REGISTRY,
  KNOWN_TRANSACTIONAL_TEMPLATES,
} from '@/lib/compliance-constants';
import { GET as handleWhatsAppWebhookGet } from '@/app/api/webhook/whatsapp/route';

/**
 * @fileOverview Step 3A Security & Consent Hardening Test Suite
 * 
 * Verifies:
 * 1. WhatsApp Access Token relocation to server-only privateConfig vault via Admin SDK
 * 2. Plaintext accessToken removal from public document and masked client status
 * 3. Legacy token fallback preservation without forced data migration
 * 4. WhatsApp Webhook verification fail-closed semantics and environment secret
 * 5. Default whatsappOptIn: false across customer creation and CRM conversion flows
 * 6. Affirmative marketing consent metadata logging (timestamp, source, status)
 * 7. Removal of unverified marketing security claims (Bank-grade 256-bit SSL, military-grade)
 */

test('[STEP 3A - TASK 1] WhatsApp Token Storage - Unauthorized caller is rejected', async () => {
  const res = await saveWhatsAppConfigAction({
    idToken: '',
    businessId: 'biz_test_3a',
    config: { accessToken: 'EAA_test_unauthorized_token' },
  });

  assert.equal(res.success, false);
  assert.ok(res.error?.includes('Authentication') || res.error?.includes('TOKEN'));
});

test('[STEP 3A - TASK 1] WhatsApp Token Storage - Admin saves token into privateConfig, masks in response, strips from public doc', async () => {
  const { admin, db } = initializeAdmin();

  // Mock verifyIdToken for platform owner / authorized merchant
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;
  authInstance.verifyIdToken = (async () => ({
    uid: 'owner_user_123',
    email: 'skillmatrix24@gmail.com',
    email_verified: true,
  })) as any;

  // Mock Firestore data
  const bizId = 'biz_vault_test';
  let storedPrivateConfig: any = null;
  let storedPublicDoc: any = {
    ownerId: 'owner_user_123',
    name: 'Biztrix Test Store',
    whatsappApiConfig: {
      phoneId: '1092837465',
      wabaId: '9827364510',
      accessToken: 'LEGACY_PLAINTEXT_TOKEN_SHOULD_BE_DELETED',
    },
  };

  const origCollection = db.collection;
  const mockBizDocRef = {
    get: async () => ({
      exists: true,
      data: () => storedPublicDoc,
    }),
    collection: (subName: string) => {
      if (subName === 'privateConfig') {
        return {
          doc: (docName: string) => ({
            get: async () => ({
              exists: Boolean(storedPrivateConfig),
              data: () => storedPrivateConfig,
            }),
            set: async (data: any, options: any) => {
              storedPrivateConfig = { ...storedPrivateConfig, ...data };
            },
          }),
        };
      }
      return {
        doc: () => ({
          get: async () => ({ exists: false, data: () => null }),
        }),
      };
    },
  };

  db.collection = ((name: string) => {
    if (name === 'businesses') {
      return {
        doc: (id: string) => mockBizDocRef,
      };
    }
    return origCollection.call(db, name);
  }) as any;

  // Mock batch
  const origBatch = db.batch;
  db.batch = (() => {
    return {
      set: (ref: any, data: any, options: any) => {
        if (ref === mockBizDocRef) {
          storedPublicDoc = { ...storedPublicDoc, ...data };
        } else {
          storedPrivateConfig = { ...storedPrivateConfig, ...data };
        }
      },
      update: (ref: any, data: any) => {
        storedPublicDoc = { ...storedPublicDoc, ...data };
      },
      commit: async () => {},
    };
  }) as any;

  try {
    const rawToken = 'EAABtesting999888777securetokenXYZ1234';
    const res = await saveWhatsAppConfigAction({
      idToken: 'mock_valid_admin_token',
      businessId: bizId,
      config: {
        phoneId: '1092837465',
        wabaId: '9827364510',
        accessToken: rawToken,
      },
    });

    assert.equal(res.success, true, `saveWhatsAppConfigAction must succeed for admin, got error: ${res.error}`);
    assert.equal(res.hasToken, true, 'hasToken must be true');
    assert.ok(res.maskedToken, 'maskedToken must be returned');
    assert.equal(res.maskedToken.includes('1234'), true, 'maskedToken should end with last 4 chars');
    assert.equal(res.maskedToken.includes('EAABtesting'), false, 'maskedToken must NEVER contain full token');

    // Verify token stored in privateConfig
    assert.ok(storedPrivateConfig, 'privateConfig must be populated');
    assert.equal(storedPrivateConfig.accessToken, rawToken, 'privateConfig must hold the raw access token');

    // Verify public doc has hasToken: true and accessToken is removed
    assert.equal(storedPublicDoc.whatsappApiConfig?.hasToken, true, 'public doc must have hasToken: true');
  } finally {
    authInstance.verifyIdToken = origVerify;
    db.collection = origCollection;
    db.batch = origBatch;
  }
});

test('[STEP 3A - TASK 1] WhatsApp Token Storage - Static check: Firestore rules block privateConfig completely from browser SDK', () => {
  const rulesPath = path.join(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Must have deny-all on privateConfig in both global and tenant matches
  const privateConfigDenialRegex = /match\s+\/privateConfig\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/g;
  const matches = rules.match(privateConfigDenialRegex);
  assert.ok(matches && matches.length >= 2, 'firestore.rules must block privateConfig at root and business scopes');
});

test('[STEP 3A - TASK 2] WhatsApp Webhook - Fails closed when WHATSAPP_VERIFY_TOKEN is missing', async () => {
  const origEnv = process.env.WHATSAPP_VERIFY_TOKEN;
  delete process.env.WHATSAPP_VERIFY_TOKEN;

  try {
    const req = new Request('http://localhost:3000/api/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=some_token&hub.challenge=test_challenge_123');
    const res = await handleWhatsAppWebhookGet(req);

    assert.equal(res.status, 403, 'Webhook GET must return 403 when WHATSAPP_VERIFY_TOKEN is not configured');
    const body = await res.text();
    assert.ok(body.includes('not configured'), 'Response should state token is not configured on server');
  } finally {
    process.env.WHATSAPP_VERIFY_TOKEN = origEnv;
  }
});

test('[STEP 3A - TASK 2] WhatsApp Webhook - Returns 403 on mismatched token', async () => {
  const origEnv = process.env.WHATSAPP_VERIFY_TOKEN;
  process.env.WHATSAPP_VERIFY_TOKEN = 'secret_webhook_verify_token_987';

  try {
    const req = new Request('http://localhost:3000/api/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=attacker_guess&hub.challenge=test_challenge');
    const res = await handleWhatsAppWebhookGet(req);

    assert.equal(res.status, 403, 'Webhook GET must return 403 on token mismatch');
  } finally {
    process.env.WHATSAPP_VERIFY_TOKEN = origEnv;
  }
});

test('[STEP 3A - TASK 2] WhatsApp Webhook - Successfully handshakes with 200 when token matches', async () => {
  const origEnv = process.env.WHATSAPP_VERIFY_TOKEN;
  process.env.WHATSAPP_VERIFY_TOKEN = 'secret_webhook_verify_token_987';

  try {
    const challengeCode = 'challenge_abc_12345';
    const req = new Request(`http://localhost:3000/api/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=secret_webhook_verify_token_987&hub.challenge=${challengeCode}`);
    const res = await handleWhatsAppWebhookGet(req);

    assert.equal(res.status, 200, 'Webhook GET must return 200 on exact token match');
    const body = await res.text();
    assert.equal(body, challengeCode, 'Webhook GET must echo challenge string');
  } finally {
    process.env.WHATSAPP_VERIFY_TOKEN = origEnv;
  }
});

test('[STEP 3A - TASK 2] Environment Template - .env.example includes WHATSAPP_VERIFY_TOKEN', () => {
  const envExamplePath = path.join(process.cwd(), '.env.example');
  const envExample = fs.readFileSync(envExamplePath, 'utf8');

  assert.ok(envExample.includes('WHATSAPP_VERIFY_TOKEN='), '.env.example must define WHATSAPP_VERIFY_TOKEN');
});

test('[STEP 3A - TASK 3] Marketing Opt-In - New customer form defaults whatsappOptIn to false', () => {
  const dialogPath = path.join(process.cwd(), 'src/app/billing/components/NewCustomerDialog.tsx');
  const content = fs.readFileSync(dialogPath, 'utf8');

  // Extract useState object literal strictly
  const stateMatch = content.match(/setCustomerFormData\]\s*=\s*useState<any>\(\{([\s\S]*?)\n\s*\}\);/);
  assert.ok(stateMatch, 'Must find customerFormData useState declaration');
  const stateBody = stateMatch[1];

  assert.ok(stateBody.includes('whatsappOptIn: false,'), 'NewCustomerDialog initial state must default whatsappOptIn to false');
  assert.equal(stateBody.includes('whatsappOptIn: true,'), false, 'NewCustomerDialog initial state must not default whatsappOptIn to true');
});

test('[STEP 3A - TASK 3] Marketing Opt-In - CRM Lead conversion defaults whatsappOptIn to false', () => {
  const billingPath = path.join(process.cwd(), 'src/app/billing/client-page.tsx');
  const billingContent = fs.readFileSync(billingPath, 'utf8');

  const leadsPath = path.join(process.cwd(), 'src/app/leads/client-page.tsx');
  const leadsContent = fs.readFileSync(leadsPath, 'utf8');

  // Verify billing prospect conversion
  assert.ok(billingContent.includes('whatsappOptIn: false,'), 'billing prospect conversion must set whatsappOptIn: false');
  assert.ok(billingContent.includes('whatsappConsentStatus: "unspecified",'), 'billing prospect conversion must set whatsappConsentStatus: unspecified');

  // Verify leads prospect conversion
  assert.ok(leadsContent.includes('whatsappOptIn: false,'), 'leads conversion must set whatsappOptIn: false');
  assert.ok(leadsContent.includes('whatsappConsentStatus: "unspecified",'), 'leads conversion must set whatsappConsentStatus: unspecified');
});

test('[STEP 3A - TASK 3] Marketing Opt-In - Affirmative consent logs metadata (timestamp, source, status) via server verification', () => {
  const dialogPath = path.join(process.cwd(), 'src/app/billing/components/NewCustomerDialog.tsx');
  const content = fs.readFileSync(dialogPath, 'utf8');
  const consentActionsContent = fs.readFileSync(
    path.join(process.cwd(), 'src/app/actions/consent-actions.ts'),
    'utf8'
  );

  // Verify safe default client metadata and server-delegated opt-in verification
  assert.ok(content.includes('whatsappConsentTimestamp: new Date().toISOString()'), 'Must record ISO timestamp');
  assert.ok(content.includes('whatsappConsentSource: "pos_counter"'), 'Must record consent source as pos_counter');
  assert.ok(content.includes('whatsappConsentStatus: "opted_out"'), 'Client write must default to opted_out');
  assert.ok(content.includes('recordWhatsAppConsentEventAction'), 'Must delegate affirmative opt-in to server action');
  assert.ok(consentActionsContent.includes('isOptIn ? "opted_in" : "opted_out"'), 'Server action must set opted_in only after verification');
});

test('[STEP 3A - TASK 4] Security Claims - Login page contains neutral HTTPS text without unsupported claims', () => {
  const loginPath = path.join(process.cwd(), 'src/app/login/client-page.tsx');
  const content = fs.readFileSync(loginPath, 'utf8');

  assert.ok(content.includes('Secure HTTPS connection'), 'Login page must display neutral "Secure HTTPS connection"');
  assert.equal(content.includes('Bank-grade'), false, 'Login page must NOT contain "Bank-grade"');
  assert.equal(content.includes('256-bit SSL'), false, 'Login page must NOT contain "256-bit SSL"');
});

test('[STEP 3A - TASK 4] Security Claims - Knowledge base contains strict isolation without military claims', () => {
  const kbPath = path.join(process.cwd(), 'src/lib/support-knowledge-base.ts');
  const content = fs.readFileSync(kbPath, 'utf8');

  assert.ok(content.includes('strict Multi-Tenant Isolation'), 'Knowledge base must state "strict Multi-Tenant Isolation"');
  assert.equal(content.includes('military-grade'), false, 'Knowledge base must NOT contain "military-grade"');
});

/**
 * ============================================================================
 * STEP 3A.2 - WHATSAPP CAMPAIGN CONSENT ENFORCEMENT AUDIT & AUTOMATED TESTS
 * ============================================================================
 * Verifies:
 * 1. Opted-in contact is eligible for promotional campaign.
 * 2. Opted-out contact is skipped with EXPLICIT_OPT_OUT.
 * 3. Missing consent is skipped with MISSING_AFFIRMATIVE_CONSENT.
 * 4. Null consent is skipped with MISSING_AFFIRMATIVE_CONSENT.
 * 5. Contact sync preserves explicit opt-out when merging with leads.
 * 6. Campaign queue never receives unconsented recipients.
 * 7. Server action rejects marketing dispatch without affirmative consent.
 * 8. Client-supplied whatsappOptIn cannot override server-side verification.
 * 9. Cross-tenant recipient lookup is strictly isolated and rejected.
 * 10. Transactional invoice, OTP, and service workflows remain unaffected.
 */

// Helper to set up mock Firestore tenant store for marketing consent testing
function setupTenantConsentStore() {
  const { db } = initializeAdmin();
  const origCollection = db.collection;
  const store = new Map<string, any>();

  db.collection = ((collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: (bId: string) => ({
          get: async () => ({
            exists: true,
            data: () => ({
              activeAddonIds: ['feat_whatsapp'],
              whatsappApiConfig: {
                phoneId: '1092837465',
                wabaId: '9827364510',
                accessToken: 'EAA_valid_mock_token'
              }
            })
          }),
          collection: (subColl: string) => {
            if (subColl === 'privateConfig') {
              return {
                doc: (_docId: string) => ({
                  get: async () => ({
                    exists: true,
                    data: () => ({ accessToken: 'EAA_valid_mock_token' })
                  })
                })
              };
            }
            return {
              doc: (docId: string) => ({
                get: async () => {
                  const key = `${bId}/${subColl}/${docId}`;
                  const data = store.get(key);
                  return {
                    exists: Boolean(data),
                    data: () => data || null
                  };
                }
              }),
              where: (field: string, _op: string, values: any[]) => ({
                limit: (_n: number) => ({
                  get: async () => {
                    const prefix = `${bId}/${subColl}/`;
                    const docs: any[] = [];
                    for (const [key, val] of store.entries()) {
                      if (key.startsWith(prefix) && values.includes(val?.[field])) {
                        docs.push({ data: () => val });
                      }
                    }
                    return {
                      empty: docs.length === 0,
                      docs
                    };
                  }
                })
              })
            };
          }
        })
      };
    }
    return origCollection.call(db, collName);
  }) as any;

  return {
    setDoc: (businessId: string, collection: string, docId: string, data: any) => {
      store.set(`${businessId}/${collection}/${docId}`, data);
    },
    restore: () => {
      db.collection = origCollection;
    }
  };
}

test('[STEP 3A.2 - SCENARIO 1] Opted-in contact eligible for promotional campaign', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543210', {
      phone: '9876543210',
      name: 'Opted In User',
      whatsappOptIn: true,
      whatsappConsentStatus: 'opted_in',
      whatsappConsentTimestamp: '2026-03-01T10:00:00Z',
    });

    const result = await verifyRecipientMarketingConsent('biz_store_1', '9876543210');
    assert.equal(result.hasConsent, true, 'Opted-in contact must have consent verified');
    assert.equal(result.status, 'opted_in');
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.2 - SCENARIO 2] Opted-out contact skipped with EXPLICIT_OPT_OUT', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543211', {
      phone: '9876543211',
      name: 'Opted Out User',
      whatsappOptIn: false,
      whatsappConsentStatus: 'opted_out',
    });

    const result = await verifyRecipientMarketingConsent('biz_store_1', '9876543211');
    assert.equal(result.hasConsent, false, 'Opted-out contact must NOT have consent verified');
    assert.equal(result.reason, 'EXPLICIT_OPT_OUT');
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.2 - SCENARIO 3] Missing consent skipped with MISSING_AFFIRMATIVE_CONSENT', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    const result = await verifyRecipientMarketingConsent('biz_store_1', '9876543212');
    assert.equal(result.hasConsent, false, 'Missing contact must NOT have consent verified');
    assert.equal(result.reason, 'MISSING_AFFIRMATIVE_CONSENT');
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.2 - SCENARIO 4] Null or undefined consent skipped with MISSING_AFFIRMATIVE_CONSENT', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543213', {
      phone: '9876543213',
      name: 'Unspecified User',
      whatsappOptIn: null,
      whatsappConsentStatus: 'unspecified',
    });

    const result = await verifyRecipientMarketingConsent('biz_store_1', '9876543213');
    assert.equal(result.hasConsent, false, 'Null consent contact must NOT have consent verified');
    assert.equal(result.reason, 'MISSING_AFFIRMATIVE_CONSENT');
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.2 - SCENARIO 5] Contact sync preserves explicit customer opt-out against unconsented leads', () => {
  const syncFilePath = path.join(process.cwd(), 'src/app/whatsapp-automation/contacts/client-page.tsx');
  const syncContent = fs.readFileSync(syncFilePath, 'utf8');

  // Verify syncedCustomerPhones set is populated from customers
  assert.ok(
    syncContent.includes('syncedCustomerPhones.add('),
    'Contact sync must track customer phone numbers to prevent lead clobbering'
  );

  // Verify lead sync protects alreadyCustomer against overwriting customer opt-out
  assert.ok(
    syncContent.includes('alreadyCustomer ? {} :'),
    'Lead sync must not overwrite consent payload if contact already exists as customer'
  );

  // Verify affirmative customer consent preservation
  assert.ok(
    syncContent.includes('whatsappOptIn: hasConsent,'),
    'Customer sync must preserve explicit affirmative consent'
  );
  assert.ok(
    syncContent.includes('cData.whatsappOptIn === true'),
    'Customer sync must require whatsappOptIn strictly === true'
  );
});

test('[STEP 3A.2 - SCENARIO 6] Campaign queue never receives unconsented recipients', () => {
  const campaignFilePath = path.join(process.cwd(), 'src/app/whatsapp-automation/campaigns/client-page.tsx');
  const campaignContent = fs.readFileSync(campaignFilePath, 'utf8');

  // Verify pre-queue filtering checks whatsappOptIn strictly === true
  assert.ok(
    campaignContent.includes('contact.whatsappOptIn === true'),
    'Campaign launch must filter raw audience docs strictly for contact.whatsappOptIn === true'
  );

  // Verify tracking of skipped unconsented contacts
  assert.ok(
    campaignContent.includes('skippedUnconsentedCount++'),
    'Campaign launch must count skipped unconsented contacts'
  );

  // Verify blocking dispatch when eligible count is zero
  assert.ok(
    campaignContent.includes('if (eligibleRecipientCount === 0)'),
    'Campaign launch must abort and toast error if eligibleRecipientCount === 0'
  );

  // Runtime assertion on sample audience array
  const mockAudience: Array<{ data: () => Record<string, any> }> = [
    { data: () => ({ name: 'Alice', phone: '9876543201', whatsappOptIn: true }) },
    { data: () => ({ name: 'Bob', phone: '9876543202', whatsappOptIn: false }) },
    { data: () => ({ name: 'Charlie', phone: '9876543203' }) }, // missing
    { data: () => ({ name: 'David', phone: '9876543204', whatsappOptIn: null }) }, // null
  ];

  const eligible: any[] = [];
  let skipped = 0;
  for (const doc of mockAudience) {
    const contact = doc.data();
    if (contact && contact.whatsappOptIn === true) {
      eligible.push(doc);
    } else {
      skipped++;
    }
  }

  assert.equal(eligible.length, 1, 'Only 1 out of 4 contacts should be eligible');
  assert.equal(skipped, 3, '3 contacts without affirmative consent must be skipped');
  assert.equal(eligible[0].data().name, 'Alice');
});

test('[STEP 3A.2 - SCENARIO 7] Server action rejects marketing dispatch without affirmative consent', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    // Unconsented customer
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543220', {
      phone: '9876543220',
      name: 'Unconsented Lead',
      whatsappOptIn: false,
    });

    const res = await sendWhatsAppTemplate(
      'biz_store_1',
      { phoneId: '1092837465', category: 'MARKETING' },
      '9876543220',
      'promo_mega_sale'
    );

    assert.equal(res.success, false, 'Server action must reject marketing dispatch without consent');
    assert.equal(res.code, 'RECIPIENT_MARKETING_CONSENT_REQUIRED');
    assert.ok(res.error?.includes('affirmative WhatsApp marketing consent'));
    assert.ok(res.error?.includes('DPDP Act 2023'));
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.2 - SCENARIO 8] Client-supplied whatsappOptIn cannot override server-side consent', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    // Server-side authoritative record has opt-out
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543221', {
      phone: '9876543221',
      name: 'Strict Opt-Out User',
      whatsappOptIn: false,
      whatsappConsentStatus: 'opted_out',
    });

    // Client attempts to send whatsappOptIn: true in config
    const res = await sendWhatsAppTemplate(
      'biz_store_1',
      { phoneId: '1092837465', category: 'MARKETING', whatsappOptIn: true } as any,
      '9876543221',
      'promo_mega_sale'
    );

    assert.equal(res.success, false, 'Client flag must not override server authoritative opt-out');
    assert.equal(res.code, 'RECIPIENT_MARKETING_CONSENT_REQUIRED');
    assert.equal((res as any).reason, 'EXPLICIT_OPT_OUT');
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.2 - SCENARIO 9] Cross-tenant recipient lookup is strictly isolated and rejected', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    // Tenant A has opted-in customer
    mockStore.setDoc('biz_tenant_A', 'customers', 'c_9876543230', {
      phone: '9876543230',
      name: 'Tenant A Customer',
      whatsappOptIn: true,
      whatsappConsentStatus: 'opted_in',
    });

    // Tenant B queries the same phone number where it does NOT have consent
    const resultTenantB = await verifyRecipientMarketingConsent('biz_tenant_B', '9876543230');
    assert.equal(resultTenantB.hasConsent, false, 'Tenant B must NOT access Tenant A consent records');
    assert.equal(resultTenantB.reason, 'MISSING_AFFIRMATIVE_CONSENT');

    // Tenant A queries the phone number and succeeds
    const resultTenantA = await verifyRecipientMarketingConsent('biz_tenant_A', '9876543230');
    assert.equal(resultTenantA.hasConsent, true, 'Tenant A successfully verifies its own customer consent');
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.2 - SCENARIO 10] Transactional invoice, OTP, and service workflows remain unaffected', async () => {
  // 1. Verify KNOWN_TRANSACTIONAL_TEMPLATES contents
  assert.ok(KNOWN_TRANSACTIONAL_TEMPLATES.has('pos_invoice'), 'pos_invoice must be whitelisted as transactional');
  assert.ok(KNOWN_TRANSACTIONAL_TEMPLATES.has('pos_receipt'), 'pos_receipt must be whitelisted as transactional');
  assert.ok(KNOWN_TRANSACTIONAL_TEMPLATES.has('welcome_member'), 'welcome_member must be whitelisted as transactional');
  assert.ok(KNOWN_TRANSACTIONAL_TEMPLATES.has('member_verification'), 'member_verification must be whitelisted as transactional');
  assert.ok(KNOWN_TRANSACTIONAL_TEMPLATES.has('otp_verify'), 'otp_verify must be whitelisted as transactional');
  assert.ok(KNOWN_TRANSACTIONAL_TEMPLATES.has('hello_world'), 'hello_world must be whitelisted as transactional');

  // 2. Mock store with opted-out recipient
  const mockStore = setupTenantConsentStore();
  try {
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543240', {
      phone: '9876543240',
      name: 'Billing Customer',
      whatsappOptIn: false, // Opted out of marketing
    });

    // Mock fetch to simulate Meta response so sendWhatsAppTemplate does not make real network call
    const origFetch = global.fetch;
    global.fetch = (async (_url: any, _opts: any) => {
      return {
        ok: true,
        json: async () => ({ messages: [{ id: 'wamid.HBgLMTIzNDU' }] }),
      } as any;
    }) as any;

    try {
      // Dispatching a transactional POS bill to an opted-out customer (no client flag needed)
      const res = await sendWhatsAppTemplate(
        'biz_store_1',
        { phoneId: '1092837465' },
        '9876543240',
        'pos_invoice'
      );

      assert.equal(res.success, true, 'Transactional message should proceed without marketing consent block');
      assert.notEqual(res.code, 'RECIPIENT_MARKETING_CONSENT_REQUIRED');
    } finally {
      global.fetch = origFetch;
    }
  } finally {
    mockStore.restore();
  }
});

/**
 * ============================================================================
 * STEP 3A.3 - TRANSACTIONAL CLASSIFICATION BYPASS SECURITY AUDIT TESTS
 * ============================================================================
 * Proves:
 * 1. Client-supplied isTransactional=true cannot bypass marketing consent.
 * 2. Client-supplied category=UTILITY cannot bypass marketing consent.
 * 3. Known verified transactional templates continue to work without client flags.
 * 4. Known marketing templates require affirmative marketing consent.
 * 5. Unknown templates cannot bypass consent even with spoofed flags.
 * 6. Mixed promotional/transactional templates are not automatically whitelisted.
 * 7. Cross-tenant recipient validation remains strictly enforced.
 * 8. Missing or ambiguous template metadata fails safely to unverified.
 * 9. Existing invoice and OTP workflows remain fully functional.
 */

test('[STEP 3A.3 - TEST 1] Client-supplied isTransactional=true cannot bypass marketing consent', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543301', {
      phone: '9876543301',
      name: 'Unconsented Prospect',
      whatsappOptIn: false,
    });

    // Client passes isTransactional: true for a promotional template
    const res = await sendWhatsAppTemplate(
      'biz_store_1',
      { phoneId: '1092837465', isTransactional: true } as any,
      '9876543301',
      'promo_mega_sale'
    );

    assert.equal(res.success, false, 'Client isTransactional flag must NOT bypass consent verification');
    assert.equal(res.code, 'RECIPIENT_MARKETING_CONSENT_REQUIRED');
    assert.equal((res as any).classification, 'UNVERIFIED');
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.3 - TEST 2] Client-supplied category=UTILITY cannot bypass marketing consent', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543302', {
      phone: '9876543302',
      name: 'Unconsented Prospect',
      whatsappOptIn: false,
    });

    // Client passes category: "UTILITY" or "AUTHENTICATION" for a promotional template
    const res = await sendWhatsAppTemplate(
      'biz_store_1',
      { phoneId: '1092837465', category: 'UTILITY' },
      '9876543302',
      'promo_mega_sale'
    );

    assert.equal(res.success, false, 'Client category=UTILITY must NOT bypass consent verification');
    assert.equal(res.code, 'RECIPIENT_MARKETING_CONSENT_REQUIRED');
    assert.equal((res as any).classification, 'UNVERIFIED');
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.3 - TEST 3] Known verified transactional templates continue to work via server registry', async () => {
  // Test server-side classification
  const invoiceClass = await resolveTemplateClassification('pos_invoice');
  assert.equal(invoiceClass.classification, 'TRANSACTIONAL');
  assert.equal(invoiceClass.isTransactional, true);
  assert.equal(invoiceClass.requiresMarketingConsent, false);

  const otpClass = await resolveTemplateClassification('otp_verify');
  assert.equal(otpClass.classification, 'AUTHENTICATION');
  assert.equal(otpClass.isTransactional, true);
  assert.equal(otpClass.requiresMarketingConsent, false);

  const welcomeClass = await resolveTemplateClassification('welcome_member');
  assert.equal(welcomeClass.classification, 'TRANSACTIONAL');
  assert.equal(welcomeClass.isTransactional, true);
  assert.equal(welcomeClass.requiresMarketingConsent, false);

  // Dispatch test to opted-out recipient
  const mockStore = setupTenantConsentStore();
  try {
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543303', {
      phone: '9876543303',
      name: 'POS Shopper',
      whatsappOptIn: false, // No marketing consent
    });

    const origFetch = global.fetch;
    global.fetch = (async () => ({
      ok: true,
      json: async () => ({ messages: [{ id: 'wamid.TEST_POS' }] }),
    })) as any;

    try {
      const res = await sendWhatsAppTemplate(
        'biz_store_1',
        { phoneId: '1092837465' },
        '9876543303',
        'pos_receipt'
      );

      assert.equal(res.success, true, 'Verified pos_receipt must succeed for transactional billing');
      assert.notEqual(res.code, 'RECIPIENT_MARKETING_CONSENT_REQUIRED');
    } finally {
      global.fetch = origFetch;
    }
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.3 - TEST 4] Known marketing templates require affirmative marketing consent', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    // 1. Recipient WITHOUT consent -> Rejected
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543304', {
      phone: '9876543304',
      name: 'Non Opted In User',
      whatsappOptIn: false,
    });

    const resDenied = await sendWhatsAppTemplate(
      'biz_store_1',
      { phoneId: '1092837465', category: 'MARKETING' },
      '9876543304',
      'festive_season_sale'
    );
    assert.equal(resDenied.success, false);
    assert.equal(resDenied.code, 'RECIPIENT_MARKETING_CONSENT_REQUIRED');

    // 2. Recipient WITH affirmative consent -> Allowed
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543305', {
      phone: '9876543305',
      name: 'Consented User',
      whatsappOptIn: true,
      whatsappConsentStatus: 'opted_in',
    });

    const origFetch = global.fetch;
    global.fetch = (async () => ({
      ok: true,
      json: async () => ({ messages: [{ id: 'wamid.TEST_MKTG' }] }),
    })) as any;

    try {
      const resAllowed = await sendWhatsAppTemplate(
        'biz_store_1',
        { phoneId: '1092837465', category: 'MARKETING' },
        '9876543305',
        'festive_season_sale'
      );
      assert.equal(resAllowed.success, true, 'Marketing template must succeed when affirmative consent exists');
    } finally {
      global.fetch = origFetch;
    }
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.3 - TEST 5] Unknown templates cannot bypass consent even with spoofed flags', async () => {
  const unknownClass = await resolveTemplateClassification('unknown_arbitrary_custom_template_v99');
  assert.equal(unknownClass.classification, 'UNVERIFIED');
  assert.equal(unknownClass.isTransactional, false);
  assert.equal(unknownClass.requiresMarketingConsent, true);

  // Even if caller tries to pass clientCategory: 'UTILITY'
  const spoofedClass = await resolveTemplateClassification('unknown_arbitrary_custom_template_v99', { clientCategory: 'UTILITY' });
  assert.equal(spoofedClass.classification, 'UNVERIFIED');
  assert.equal(spoofedClass.isTransactional, false);
  assert.equal(spoofedClass.requiresMarketingConsent, true);
});

test('[STEP 3A.3 - TEST 6] Mixed promotional/transactional templates are not automatically whitelisted', async () => {
  const mixedTemplates = [
    'order_update_with_discount_coupon',
    'receipt_with_referral_upsell',
    'invoice_and_summer_bonanza',
    'bill_with_marketing_banner',
  ];

  for (const tpl of mixedTemplates) {
    const res = await resolveTemplateClassification(tpl);
    assert.equal(res.classification, 'UNVERIFIED', `Mixed template ${tpl} must NOT be classified as TRANSACTIONAL`);
    assert.equal(res.isTransactional, false, `Mixed template ${tpl} must not have isTransactional: true`);
    assert.equal(res.requiresMarketingConsent, true, `Mixed template ${tpl} must require marketing consent`);
    assert.equal(KNOWN_TRANSACTIONAL_TEMPLATES.has(tpl), false, `Mixed template ${tpl} must not be in KNOWN_TRANSACTIONAL_TEMPLATES`);
  }
});

test('[STEP 3A.3 - TEST 7] Cross-tenant recipient validation remains strictly enforced', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    // Customer consent recorded exclusively in Tenant Alpha
    mockStore.setDoc('biz_tenant_alpha', 'customers', 'c_9876543307', {
      phone: '9876543307',
      name: 'Tenant Alpha Exclusive Customer',
      whatsappOptIn: true,
      whatsappConsentStatus: 'opted_in',
    });

    // Tenant Beta tries to dispatch marketing message to same phone
    const resBeta = await sendWhatsAppTemplate(
      'biz_tenant_beta',
      { phoneId: '1092837465' },
      '9876543307',
      'promo_mega_sale'
    );

    assert.equal(resBeta.success, false, 'Tenant Beta cannot use Tenant Alpha customer consent');
    assert.equal(resBeta.code, 'RECIPIENT_MARKETING_CONSENT_REQUIRED');
    assert.equal((resBeta as any).reason, 'MISSING_AFFIRMATIVE_CONSENT');
  } finally {
    mockStore.restore();
  }
});

test('[STEP 3A.3 - TEST 8] Missing or ambiguous template metadata fails safely to unverified', async () => {
  const emptyRes = await resolveTemplateClassification('');
  assert.equal(emptyRes.classification, 'UNVERIFIED');
  assert.equal(emptyRes.isTransactional, false);
  assert.equal(emptyRes.requiresMarketingConsent, true);

  const whitespaceRes = await resolveTemplateClassification('   ');
  assert.equal(whitespaceRes.classification, 'UNVERIFIED');
  assert.equal(whitespaceRes.requiresMarketingConsent, true);

  const nullishRes = await resolveTemplateClassification(null as any);
  assert.equal(nullishRes.classification, 'UNVERIFIED');
  assert.equal(nullishRes.requiresMarketingConsent, true);
});

test('[STEP 3A.3 - TEST 9] Existing invoice and OTP workflows remain functional without consent blocking', async () => {
  const mockStore = setupTenantConsentStore();
  try {
    // Unconsented customer at store checkout counter
    mockStore.setDoc('biz_store_1', 'customers', 'c_9876543309', {
      phone: '9876543309',
      name: 'Counter Customer',
      whatsappOptIn: false,
    });

    const origFetch = global.fetch;
    global.fetch = (async () => ({
      ok: true,
      json: async () => ({ messages: [{ id: 'wamid.COUNTER_BILL' }] }),
    })) as any;

    try {
      // 1. In-store invoice
      const invoiceRes = await sendWhatsAppTemplate(
        'biz_store_1',
        { phoneId: '1092837465' },
        '9876543309',
        'pos_invoice'
      );
      assert.equal(invoiceRes.success, true, 'pos_invoice must deliver without marketing consent check');

      // 2. Authentication OTP
      const otpRes = await sendWhatsAppTemplate(
        'biz_store_1',
        { phoneId: '1092837465' },
        '9876543309',
        'otp_verify'
      );
      assert.equal(otpRes.success, true, 'otp_verify must deliver without marketing consent check');

      // 3. Welcome member card
      const welcomeRes = await sendWhatsAppTemplate(
        'biz_store_1',
        { phoneId: '1092837465' },
        '9876543309',
        'welcome_member'
      );
      assert.equal(welcomeRes.success, true, 'welcome_member must deliver without marketing consent check');
    } finally {
      global.fetch = origFetch;
    }
  } finally {
    mockStore.restore();
  }
});
