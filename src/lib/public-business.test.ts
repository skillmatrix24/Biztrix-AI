import test from 'node:test';
import assert from 'node:assert/strict';
import { syncPublicBusinessProjection, PublicBusinessProjection } from './public-business';
import { initializeAdmin } from '@/firebase/admin';

test('[SECURITY] syncPublicBusinessProjection never copies sensitive business fields', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection.bind(db);

  const sensitiveTenantData = {
    name: 'Classified Enterprise',
    ownerId: 'sensitive_owner_uid_9999',
    gstin: '07AAAAA0000A1Z5',
    panNumber: 'ABCDE1234F',
    whatsappApiConfig: {
      accessToken: 'EAAB_CLASSIFIED_WHATSAPP_TOKEN',
      phoneNumberId: '10987654321',
    },
    paymentGatewayConfigs: {
      apiSecret: 'SECRET_API_KEY_999',
      webhookSecret: 'SECRET_WEBHOOK_999',
    },
    trialStartDate: '2026-01-01',
    trialEndDate: '2026-01-15',
    internalRoleConfig: { superAdmin: true },
    privateIntegrations: { meta: 'secret' },
    publicAddress: '123 Public Tech Park, Bengaluru',
    publicPhone: '+919876543210',
    publicEmail: 'contact@enterprise.com',
    currency: 'INR',
    logoUrl: 'https://cdn.example.com/logo.png',
  };

  let capturedProjection: any = null;

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: true,
            id,
            data: () => sensitiveTenantData,
          }),
          collection: (subName: string) => ({
            doc: (docName: string) => ({
              get: async () => ({ exists: false, data: () => ({}) }),
            }),
          }),
        }),
      };
    }
    if (collName === 'publicBusinesses') {
      return {
        doc: (id: string) => ({
          set: async (data: any) => {
            capturedProjection = data;
          },
        }),
      };
    }
    return origCollection(collName);
  };

  try {
    const res = await syncPublicBusinessProjection('biz_enterprise_1');
    assert.equal(res.success, true);
    assert.ok(capturedProjection, 'Projection must have been generated');

    // VERIFY: Approved public fields are present
    assert.equal(capturedProjection.id, 'biz_enterprise_1');
    assert.equal(capturedProjection.name, 'Classified Enterprise');
    assert.equal(capturedProjection.address, '123 Public Tech Park, Bengaluru');
    assert.equal(capturedProjection.phone, '+919876543210');
    assert.equal(capturedProjection.email, 'contact@enterprise.com');
    assert.equal(capturedProjection.currency, 'INR');
    assert.equal(capturedProjection.logoUrl, 'https://cdn.example.com/logo.png');

    // CRITICAL SECURITY AUDIT: Strictly verify NO sensitive fields were copied
    assert.equal(capturedProjection.ownerId, undefined, 'ownerId must NOT be in public projection');
    assert.equal(capturedProjection.gstin, undefined, 'gstin must NOT be in public projection');
    assert.equal(capturedProjection.panNumber, undefined, 'panNumber must NOT be in public projection');
    assert.equal(capturedProjection.whatsappApiConfig, undefined, 'whatsappApiConfig must NOT be in public projection');
    assert.equal(capturedProjection.accessToken, undefined, 'accessToken must NOT be in public projection');
    assert.equal(capturedProjection.paymentGatewayConfigs, undefined, 'paymentGatewayConfigs must NOT be in public projection');
    assert.equal(capturedProjection.apiSecret, undefined, 'apiSecret must NOT be in public projection');
    assert.equal(capturedProjection.webhookSecret, undefined, 'webhookSecret must NOT be in public projection');
    assert.equal(capturedProjection.trialStartDate, undefined, 'trialStartDate must NOT be in public projection');
    assert.equal(capturedProjection.trialEndDate, undefined, 'trialEndDate must NOT be in public projection');
    assert.equal(capturedProjection.internalRoleConfig, undefined, 'internalRoleConfig must NOT be in public projection');
    assert.equal(capturedProjection.privateIntegrations, undefined, 'privateIntegrations must NOT be in public projection');

    // Verify key set matches strictly approved schema
    const allowedKeys = new Set([
      'id', 'name', 'businessName', 'slug', 'address', 'phone', 'email',
      'status', 'websiteStatus', 'currency', 'logoUrl', 'faviconUrl',
      'gstMode', 'defaultGstRate', 'updatedAt'
    ]);
    for (const key of Object.keys(capturedProjection)) {
      assert.ok(allowedKeys.has(key), `Disallowed property found in public projection: ${key}`);
    }
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[PROJECTION SYNC] Profile & Storefront updates are accurately reflected in public projection', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection.bind(db);

  // Updated merchant profile & storefront settings
  const updatedBizData = {
    name: 'Apex Solar Technologies Pvt Ltd',
    publicAddress: 'Suite 404, Cyber City, Hyderabad, TG 500081',
    publicPhone: '+919988776655',
    publicEmail: 'support@apexsolar.in',
    status: 'pro',
    currency: 'INR',
    logoUrl: 'https://cdn.example.com/apex-logo-v2.png',
    faviconUrl: 'https://cdn.example.com/apex-fav-v2.png',
    gstMode: 'inclusive',
    defaultGstRate: 12,
    // Sensitive fields injected by accident or merchant state
    ownerId: 'uid_top_secret_owner',
    gstin: '36ABCDE1234F1Z5',
    panNumber: 'ABCDE1234F',
    bankDetails: {
      accountNumber: '12345678901234',
      ifsc: 'SBIN0001234',
    },
    whatsappApiConfig: {
      accessToken: 'EAAB_EXPOSED_SECRET_TOKEN',
      phoneNumberId: '9876543210',
    },
    razorpayConfig: {
      keySecret: 'rzp_live_secret_key_cannot_leak',
    },
  };

  const updatedWebData = {
    storeName: 'Apex Solar Online Store',
    slug: 'apex-solar',
    storeAddress: 'Suite 404, Cyber City, Hyderabad, TG 500081',
    contactPhone: '+919988776655',
    contactEmail: 'orders@apexsolar.in',
    status: 'published',
    logoUrl: 'https://cdn.example.com/apex-store-logo.png',
    faviconUrl: 'https://cdn.example.com/apex-fav-v2.png',
  };

  let syncedProjection: any = null;

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: true,
            id,
            data: () => updatedBizData,
          }),
          collection: (subName: string) => ({
            doc: (docName: string) => ({
              get: async () => ({
                exists: subName === 'websites' && docName === 'main',
                data: () => updatedWebData,
              }),
            }),
          }),
        }),
      };
    }
    if (collName === 'publicBusinesses') {
      return {
        doc: (id: string) => ({
          set: async (data: any) => {
            syncedProjection = data;
          },
        }),
      };
    }
    return origCollection(collName);
  };

  try {
    const res = await syncPublicBusinessProjection('biz_apex_42');
    assert.equal(res.success, true);
    assert.ok(syncedProjection, 'Projection must be saved');

    // 1. Updated storefront branding fields are reflected
    assert.equal(syncedProjection.id, 'biz_apex_42');
    assert.equal(syncedProjection.name, 'Apex Solar Online Store');
    assert.equal(syncedProjection.businessName, 'Apex Solar Technologies Pvt Ltd');
    assert.equal(syncedProjection.slug, 'apex-solar');
    assert.equal(syncedProjection.address, 'Suite 404, Cyber City, Hyderabad, TG 500081');
    assert.equal(syncedProjection.phone, '+919988776655');
    assert.equal(syncedProjection.email, 'orders@apexsolar.in');
    assert.equal(syncedProjection.websiteStatus, 'published');
    assert.equal(syncedProjection.status, 'pro');
    assert.equal(syncedProjection.logoUrl, 'https://cdn.example.com/apex-store-logo.png');
    assert.equal(syncedProjection.faviconUrl, 'https://cdn.example.com/apex-fav-v2.png');
    assert.equal(syncedProjection.gstMode, 'inclusive');
    assert.equal(syncedProjection.defaultGstRate, 12);

    // 2. Sensitive fields are NEVER copied
    assert.equal(syncedProjection.ownerId, undefined);
    assert.equal(syncedProjection.gstin, undefined);
    assert.equal(syncedProjection.panNumber, undefined);
    assert.equal(syncedProjection.bankDetails, undefined);
    assert.equal(syncedProjection.whatsappApiConfig, undefined);
    assert.equal(syncedProjection.razorpayConfig, undefined);
    assert.equal(syncedProjection.keySecret, undefined);
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[AUXILIARY ACTIONS] submitPublicFeedbackAction records feedback and notifies owner without leaking ownerId', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection.bind(db);

  let feedbackCreated: any = null;
  let notificationCreated: any = null;

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: id === 'biz_valid_123',
            data: () => ({ name: 'Clean Energy Co', ownerId: 'merchant_owner_uid_99' }),
          }),
          collection: (subName: string) => ({
            add: async (data: any) => {
              if (subName === 'feedback') {
                feedbackCreated = data;
                return { id: 'fb_doc_777' };
              }
              if (subName === 'notifications') {
                notificationCreated = data;
                return { id: 'notif_doc_888' };
              }
              return { id: 'mock_doc' };
            },
          }),
        }),
      };
    }
    return origCollection(collName);
  };

  try {
    const { submitPublicFeedbackAction } = await import('@/app/actions/public-service-actions');
    const res = await submitPublicFeedbackAction({
      businessId: 'biz_valid_123',
      formData: {
        customerName: 'Aarav Sharma',
        customerContact: '+919876543210',
        rating: 5,
        category: 'Service',
      },
      isVerified: true,
    });

    assert.equal(res.success, true);
    assert.equal(res.submissionId, 'fb_doc_777');
    assert.equal((res as any).ownerId, undefined, 'ownerId must NOT be returned to client');

    assert.ok(feedbackCreated);
    assert.equal(feedbackCreated.customerName, 'Aarav Sharma');
    assert.equal(feedbackCreated.rating, 5);
    assert.equal(feedbackCreated.isVerified, true);

    assert.ok(notificationCreated);
    assert.equal(notificationCreated.recipientId, 'merchant_owner_uid_99');
    assert.equal(notificationCreated.type, 'message');
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[AUXILIARY ACTIONS] submitPublicComplaintAction creates complaint, timeline, and notification', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection.bind(db);

  let complaintCreated: any = null;
  let timelineCreated: any = null;
  let notificationCreated: any = null;

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: id === 'biz_support_1',
            data: () => ({ name: 'Support Retailer', ownerId: 'owner_support_44' }),
          }),
          collection: (subName: string) => ({
            add: async (data: any) => {
              if (subName === 'complaints') {
                complaintCreated = data;
                return {
                  id: 'comp_doc_101',
                  collection: (childSub: string) => ({
                    add: async (timelineData: any) => {
                      timelineCreated = timelineData;
                      return { id: 'timeline_1' };
                    },
                  }),
                };
              }
              if (subName === 'notifications') {
                notificationCreated = data;
                return { id: 'notif_comp_1' };
              }
              return { id: 'mock_doc' };
            },
          }),
        }),
      };
    }
    return origCollection(collName);
  };

  try {
    const { submitPublicComplaintAction } = await import('@/app/actions/public-service-actions');
    const res = await submitPublicComplaintAction({
      businessId: 'biz_support_1',
      formData: {
        customerName: 'Priya Patel',
        customerPhone: '+919999988888',
        subject: 'Billing discrepancy',
        description: 'Incorrect invoice total',
      },
    });

    assert.equal(res.success, true);
    assert.equal(res.docId, 'comp_doc_101');
    assert.ok(res.ticketId?.startsWith('TKT-') || res.ticketId?.startsWith('T-'));

    assert.ok(complaintCreated);
    assert.equal(complaintCreated.customerName, 'Priya Patel');
    assert.equal(complaintCreated.status, 'new');

    assert.ok(timelineCreated);
    assert.equal(timelineCreated.action, 'Ticket Created');

    assert.ok(notificationCreated);
    assert.equal(notificationCreated.recipientId, 'owner_support_44');
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[AUXILIARY ACTIONS] getPublicProjectFinancialSummaryAction strictly isolates debit transactions and private projects', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection.bind(db);

  const mockProjectDoc = (sharePublic: boolean) => ({
    exists: true,
    data: () => ({
      name: 'Rooftop Solar Plant',
      sharePublic,
      estimatedValue: '50000',
    }),
  });

  const mockCashbookDocs = [
    { id: 'tx_credit_1', data: () => ({ amount: '20000', type: 'credit', particulars: 'Advance payment', date: '2026-02-01' }) },
    { id: 'tx_credit_2', data: () => ({ amount: '15000', type: 'credit', particulars: 'Milestone 2 payment', date: '2026-02-15' }) },
    // Debit expenses (must never be returned or counted)
    { id: 'tx_debit_secret', data: () => ({ amount: '12000', type: 'debit', particulars: 'Vendor raw materials payout' }) },
  ];

  let queryTypeFilter: string | null = null;

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: (id: string) => ({
          collection: (subName: string) => {
            if (subName === 'projects') {
              return {
                doc: (projId: string) => ({
                  get: async () => mockProjectDoc(projId === 'proj_public_1'),
                }),
              };
            }
            if (subName === 'cashbook') {
              return {
                where: (field: string, op: string, val: any) => {
                  if (field === 'type') queryTypeFilter = val;
                  return {
                    where: (f2: string, o2: string, v2: any) => {
                      if (f2 === 'type') queryTypeFilter = v2;
                      return {
                        get: async () => ({
                          docs: mockCashbookDocs.filter((d) => d.data().type === 'credit'),
                        }),
                      };
                    },
                    get: async () => ({
                      docs: mockCashbookDocs.filter((d) => d.data().type === 'credit'),
                    }),
                  };
                },
              };
            }
            return { doc: () => ({}) };
          },
        }),
      };
    }
    return origCollection(collName);
  };

  try {
    const { getPublicProjectFinancialSummaryAction } = await import('@/app/actions/public-service-actions');

    // 1. Private project is blocked
    const privateRes = await getPublicProjectFinancialSummaryAction({
      businessId: 'biz_1',
      projectId: 'proj_private_hidden',
    });
    assert.equal(privateRes.success, false);
    assert.equal(privateRes.error, 'Project tracking is private.');

    // 2. Public project returns sum of credits only
    const publicRes = await getPublicProjectFinancialSummaryAction({
      businessId: 'biz_1',
      projectId: 'proj_public_1',
    });
    assert.equal(publicRes.success, true);
    assert.equal(publicRes.revenue, 35000);
    assert.equal(publicRes.creditTransactions?.length, 2);
    assert.equal(publicRes.creditTransactions[0].amount, 20000);
    assert.equal(publicRes.creditTransactions[1].amount, 15000);
    assert.equal(queryTypeFilter, 'credit', 'Must query strictly credit transactions');
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[SLUG & METADATA RESOLVERS] getBusinessIdBySlug handles Admin SDK PERMISSION_DENIED gracefully with fallback', async () => {
  const { getBusinessIdBySlug, getPublicBusinessNode } = await import('@/app/actions/p0-migration');
  const { getPublicBusinessProjection } = await import('@/lib/public-business');

  // Passing non-existent slug returns null safely without throwing or unhandled rejection
  const res = await getBusinessIdBySlug('non-existent-test-slug-999');
  assert.equal(res, null);

  const node = await getPublicBusinessNode('non-existent-test-biz-999');
  assert.equal(node, null);

  const proj = await getPublicBusinessProjection('non-existent-test-biz-999');
  assert.equal(proj, null);
});


