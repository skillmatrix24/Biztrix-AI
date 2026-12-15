import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeAdmin } from '@/firebase/admin';
import {
  getVerifiedLoyaltyMembershipAction,
  verifyAndTrackComplaintAction,
  submitComplaintChatAction,
  submitComplaintFeedbackAction,
  getVerifiedFeedbackTrackingAction,
  submitFeedbackCustomerReplyAction,
  submitSolarServiceRequestAction,
  submitPublicFeedbackAction,
  submitPublicComplaintAction,
  getPublicProjectFinancialSummaryAction,
  resetRateLimitStateForTesting,
  createIsolatedRateLimiterInstance,
} from '@/app/actions/public-service-actions';

/**
 * @fileOverview Step 2B Critical Customer Data Security Remediation Test Suite
 * 
 * EXPLICIT TEST CLASSIFICATION:
 * - Environment: Node.js Test Runner (v20+) with Mock Firebase Admin Auth & Firestore Mock Objects.
 * - Framework: node:test / node:assert/strict.
 * - Note on Emulator: Firebase Local Emulator is not running in this container environment (no Java JRE).
 *   All tests below are explicitly classified as Unit Tests with Mock Auth / Mock In-Memory Store,
 *   exercising server action invariant guards, cryptographic token validation branches, rate limiters,
 *   and payload sanitation routines.
 */

test('[UNIT TEST - MOCK AUTH] Task 1: Loyalty Membership Privacy - Missing token is rejected', async () => {
  const res = await getVerifiedLoyaltyMembershipAction({
    businessId: 'biz_demo_1',
    membershipId: 'mem_12345',
    // idToken omitted
  });

  assert.equal(res.success, false);
  assert.ok(res.error?.includes('UNAUTHORIZED'));
});

test('[UNIT TEST - MOCK AUTH] Task 1: Loyalty Membership Privacy - Cross-customer token access is rejected', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;

  // Mock token for Attacker (Phone 9999999999, UID attacker_uid)
  authInstance.verifyIdToken = (async () => ({
    uid: 'attacker_uid',
    phone_number: '+919999999999',
  })) as any;

  // Mock Firestore data: membership belongs to Customer with phone 9876543210
  const origDoc = db.collection('businesses').doc('biz_demo_1').collection('memberships').doc;
  const mockMemDoc = {
    exists: true,
    id: 'mem_victim_1',
    data: () => ({
      cardNumber: 'CARD-1001',
      customerName: 'Victim Customer',
      phone: '9876543210',
      customerId: 'cust_victim_1',
      tier: 'Gold',
      rewardPoints: 500,
      walletBalance: 250,
      status: 'active',
    }),
  };

  const mockCustDoc = {
    exists: true,
    id: 'cust_victim_1',
    data: () => ({
      name: 'Victim Customer',
      phone: '9876543210',
      userId: 'victim_firebase_uid',
    }),
  };

  // Mock collection / doc getters
  const origCollection = db.collection;
  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: (bizId: string) => ({
          collection: (subColl: string) => {
            if (subColl === 'memberships') {
              return {
                doc: (id: string) => ({
                  get: async () => mockMemDoc,
                }),
              };
            }
            if (subColl === 'customers') {
              return {
                doc: (id: string) => ({
                  get: async () => mockCustDoc,
                }),
              };
            }
            return { doc: () => ({ get: async () => ({ exists: false }) }) };
          },
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    const res = await getVerifiedLoyaltyMembershipAction({
      businessId: 'biz_demo_1',
      membershipId: 'mem_victim_1',
      idToken: 'attacker_token_claim',
    });

    assert.equal(res.success, false);
    assert.ok(res.error?.includes('FORBIDDEN'));
  } finally {
    authInstance.verifyIdToken = origVerify;
    (db as any).collection = origCollection;
  }
});

test('[UNIT TEST - MOCK AUTH] Task 1: Loyalty Membership Privacy - Legitimate member retrieves sanitized card without PII', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;

  // Mock token for Legitimate Customer (Phone 9876543210, UID cust_legit_uid)
  authInstance.verifyIdToken = (async () => ({
    uid: 'cust_legit_uid',
    phone_number: '+919876543210',
  })) as any;

  const mockMemDoc = {
    exists: true,
    id: 'mem_legit_1',
    data: () => ({
      cardNumber: 'CARD-1001',
      customerName: 'Legitimate Member',
      phone: '9876543210',
      customerId: 'cust_legit_1',
      tier: 'Platinum',
      rewardPoints: 1200,
      walletBalance: 450,
      status: 'active',
      internalNotes: 'VIP Customer - Private Cashier Memo',
      aadhaarNumber: '1234-5678-9012',
    }),
  };

  const origCollection = db.collection;
  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          collection: (subColl: string) => {
            if (subColl === 'memberships') {
              return {
                doc: () => ({
                  get: async () => mockMemDoc,
                }),
              };
            }
            if (subColl === 'customers') {
              return {
                doc: () => ({
                  get: async () => ({
                    exists: true,
                    data: () => ({ phone: '9876543210', userId: 'cust_legit_uid' }),
                  }),
                }),
              };
            }
            return { doc: () => ({ get: async () => ({ exists: false }) }) };
          },
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    const res = await getVerifiedLoyaltyMembershipAction({
      businessId: 'biz_demo_1',
      membershipId: 'mem_legit_1',
      idToken: 'legitimate_member_token',
    });

    assert.equal(res.success, true);
    assert.ok(res.member);
    assert.equal(res.member.cardNumber, 'CARD-1001');
    assert.equal(res.member.tier, 'Platinum');
    // Ensure internal notes or private identifiers are never in sanitized member return
    assert.equal((res.member as any).internalNotes, undefined);
    assert.equal((res.member as any).aadhaarNumber, undefined);
  } finally {
    authInstance.verifyIdToken = origVerify;
    (db as any).collection = origCollection;
  }
});

test('[UNIT TEST - MOCK FIRESTORE] Task 2: Complaint Tracking Privacy - ID token and ownership verification', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;
  const origCollection = db.collection;

  const mockComplaintDoc = {
    exists: true,
    id: 'ticket_secure_1',
    data: () => ({
      ticketId: 'TKT-999',
      customerName: 'Sunita Sharma',
      customerPhone: '9876543210',
      subject: 'Inverter tripping',
      description: 'System trips at peak noon hours',
      status: 'in_progress',
    }),
  };

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          collection: (subColl: string) => {
            if (subColl === 'complaints') {
              return {
                doc: () => ({
                  get: async () => mockComplaintDoc,
                  collection: () => ({
                    orderBy: () => ({ get: async () => ({ docs: [] }) }),
                  }),
                }),
              };
            }
            return { doc: () => ({ get: async () => ({ exists: false }) }) };
          },
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    // 1. Missing token -> rejected
    const noTokenRes = await verifyAndTrackComplaintAction({
      businessId: 'biz_solar_1',
      ticketId: 'ticket_secure_1',
      phone: '9876543210',
    });
    assert.equal(noTokenRes.success, false);
    assert.ok(noTokenRes.error?.includes('UNAUTHORIZED'));

    // 2. Mismatched token phone
    authInstance.verifyIdToken = (async () => ({
      uid: 'wrong_uid',
      phone_number: '+919999999999',
    })) as any;

    const mismatchRes = await verifyAndTrackComplaintAction({
      businessId: 'biz_solar_1',
      ticketId: 'ticket_secure_1',
      idToken: 'wrong_phone_token',
    });
    assert.equal(mismatchRes.success, false);
    assert.ok(mismatchRes.error?.includes('FORBIDDEN'));

    // 3. Matched token phone -> succeeds and customerPhone is omitted from response
    authInstance.verifyIdToken = (async () => ({
      uid: 'sunita_uid',
      phone_number: '+919876543210',
    })) as any;

    const matchRes = await verifyAndTrackComplaintAction({
      businessId: 'biz_solar_1',
      ticketId: 'ticket_secure_1',
      idToken: 'sunita_valid_token',
    });
    assert.equal(matchRes.success, true);
    assert.ok(matchRes.ticket);
    assert.equal(matchRes.ticket.ticketId, 'TKT-999');
    assert.equal((matchRes.ticket as any).customerPhone, undefined, 'customerPhone must not be returned');
  } finally {
    authInstance.verifyIdToken = origVerify;
    (db as any).collection = origCollection;
  }
});

test('[UNIT TEST - MOCK FIRESTORE] Task 2: Complaint Tracking Privacy - Lockout enforced after 5 failed attempts', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;
  const origCollection = db.collection;

  const mockComplaintDoc = {
    exists: true,
    id: 'ticket_lockout_test',
    data: () => ({
      customerPhone: '9876543210',
    }),
  };

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          collection: (subColl: string) => {
            if (subColl === 'complaints') {
              return {
                doc: () => ({
                  get: async () => mockComplaintDoc,
                }),
              };
            }
            return { doc: () => ({ get: async () => ({ exists: false }) }) };
          },
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    // Attacker token
    authInstance.verifyIdToken = (async () => ({
      uid: 'attacker_uid',
      phone_number: '+919111111111',
    })) as any;

    // Fail 5 times with wrong token phone
    for (let i = 0; i < 5; i++) {
      await verifyAndTrackComplaintAction({
        businessId: 'biz_lockout_test',
        ticketId: 'ticket_lockout_test',
        idToken: 'attacker_token',
      });
    }

    // 6th attempt should trigger 15-minute lockout message immediately
    const lockedRes = await verifyAndTrackComplaintAction({
      businessId: 'biz_lockout_test',
      ticketId: 'ticket_lockout_test',
      idToken: 'attacker_token',
    });

    assert.equal(lockedRes.success, false);
    assert.ok(lockedRes.error?.includes('Too many failed verification attempts'));
  } finally {
    authInstance.verifyIdToken = origVerify;
    (db as any).collection = origCollection;
  }
});

test('[UNIT TEST - MOCK FIRESTORE] Task 3: Feedback Tracking Privacy - Token required and never leaks customerContact', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;
  const origCollection = db.collection;

  const mockFeedbackDoc = {
    exists: true,
    id: 'fb_secret_1',
    data: () => ({
      customerName: 'Rahul Verma',
      customerContact: '9876543210',
      category: 'Delivery',
      rating: 5,
      data: { experience: 'Great on-time delivery' },
      status: 'resolved',
      replies: [{ text: 'Thank you!', role: 'admin', timestamp: new Date().toISOString() }],
    }),
  };

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          collection: (subColl: string) => {
            if (subColl === 'feedback') {
              return {
                doc: () => ({
                  get: async () => mockFeedbackDoc,
                }),
              };
            }
            return { doc: () => ({ get: async () => ({ exists: false }) }) };
          },
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    // 1. Without token -> prompts authentication
    const unverifiedRes = await getVerifiedFeedbackTrackingAction({
      businessId: 'biz_fb_1',
      feedbackId: 'fb_secret_1',
    });
    assert.equal(unverifiedRes.requiresAuthentication, true);
    assert.equal(unverifiedRes.feedback, undefined);

    // 2. With wrong token phone -> fails
    authInstance.verifyIdToken = (async () => ({
      uid: 'wrong_uid',
      phone_number: '+919999999999',
    })) as any;

    const wrongContactRes = await getVerifiedFeedbackTrackingAction({
      businessId: 'biz_fb_1',
      feedbackId: 'fb_secret_1',
      idToken: 'wrong_token',
    });
    assert.equal(wrongContactRes.success, false);
    assert.ok(wrongContactRes.error?.includes('FORBIDDEN'));

    // 3. With matching token -> succeeds, customerContact is OMITTED
    authInstance.verifyIdToken = (async () => ({
      uid: 'rahul_uid',
      phone_number: '+919876543210',
    })) as any;

    const correctRes = await getVerifiedFeedbackTrackingAction({
      businessId: 'biz_fb_1',
      feedbackId: 'fb_secret_1',
      idToken: 'valid_rahul_token',
    });
    assert.equal(correctRes.success, true);
    assert.ok(correctRes.feedback);
    assert.equal(correctRes.feedback.customerName, 'Rahul Verma');
    assert.equal((correctRes.feedback as any).customerContact, undefined, 'customerContact must never be leaked');
  } finally {
    authInstance.verifyIdToken = origVerify;
    (db as any).collection = origCollection;
  }
});

test('[UNIT TEST - MOCK AUTH] Task 4: Solar Service Request Authorization - Forged or unauthorized token rejected', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;

  // 1. Missing token
  const noTokenRes = await submitSolarServiceRequestAction({
    idToken: '',
    businessId: 'biz_solar_test',
    installationId: 'inst_1',
    category: 'GENERAL_SERVICE',
    description: 'Quarterly checkup',
  });
  assert.equal(noTokenRes.success, false);
  assert.ok(noTokenRes.error?.includes('UNAUTHORIZED'));

  // 2. Caller phone does not match installation owner
  authInstance.verifyIdToken = (async () => ({
    uid: 'impostor_uid',
    phone_number: '+919999999999',
  })) as any;

  const mockInstallDoc = {
    exists: true,
    id: 'inst_1',
    data: () => ({
      businessId: 'biz_solar_test',
      customerId: 'cust_real_solar_owner',
      capacityKw: 5,
    }),
  };

  const mockCustomerDoc = {
    exists: true,
    id: 'cust_real_solar_owner',
    data: () => ({
      name: 'Pooja Hegde',
      phone: '9876543210',
      userId: 'pooja_real_uid',
    }),
  };

  const origCollection = db.collection;
  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: (bId: string) => ({
          get: async () => ({ exists: true, data: () => ({ name: 'Solar Co' }) }),
          collection: (subColl: string) => {
            if (subColl === 'solarInstallations') {
              return { doc: () => ({ get: async () => mockInstallDoc }) };
            }
            if (subColl === 'customers') {
              return { doc: () => ({ get: async () => mockCustomerDoc }) };
            }
            return { doc: () => ({ get: async () => ({ exists: false }) }) };
          },
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    const impostorRes = await submitSolarServiceRequestAction({
      idToken: 'impostor_valid_jwt',
      businessId: 'biz_solar_test',
      installationId: 'inst_1',
      category: 'SYSTEM_FAULT',
      description: 'System offline',
    });

    assert.equal(impostorRes.success, false);
    assert.ok(impostorRes.error?.includes('FORBIDDEN'));
  } finally {
    authInstance.verifyIdToken = origVerify;
    (db as any).collection = origCollection;
  }
});

test('[UNIT TEST - MOCK AUTH] Task 4: Solar Service Request Authorization - Cross-tenant installation is rejected', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;

  authInstance.verifyIdToken = (async () => ({
    uid: 'legit_uid_solar',
    phone_number: '+919876543210',
  })) as any;

  // Installation belongs to 'biz_other_solar_tenant', but request targets 'biz_attacker_tenant'
  const mockCrossTenantInstallDoc = {
    exists: true,
    id: 'inst_cross_tenant_1',
    data: () => ({
      businessId: 'biz_other_solar_tenant',
      customerId: 'cust_solar_1',
    }),
  };

  const origCollection = db.collection;
  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          get: async () => ({ exists: true, data: () => ({ name: 'Attacker Co' }) }),
          collection: (subColl: string) => {
            if (subColl === 'solarInstallations') {
              return { doc: () => ({ get: async () => mockCrossTenantInstallDoc }) };
            }
            return { doc: () => ({ get: async () => ({ exists: false }) }) };
          },
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    const res = await submitSolarServiceRequestAction({
      idToken: 'valid_jwt_token',
      businessId: 'biz_attacker_tenant',
      installationId: 'inst_cross_tenant_1',
      category: 'GENERAL_SERVICE',
      description: 'Quarterly maintenance',
    });

    assert.equal(res.success, false);
    assert.ok(res.error?.includes('Tenant mismatch'));
  } finally {
    authInstance.verifyIdToken = origVerify;
    (db as any).collection = origCollection;
  }
});

test('[UNIT TEST] Task 5: Public Form Abuse Protection - Rate-limit rejection on burst submissions', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection;
  const mockBizDoc = { exists: true, data: () => ({ ownerId: 'owner_1' }) };

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          get: async () => mockBizDoc,
          collection: () => ({
            add: async () => ({ id: 'new_doc_id', collection: () => ({ add: async () => {} }) }),
          }),
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    const burstPhone = '9777777777';
    let rateLimited = false;

    // The limit is 5 submissions per 10 minutes per phone
    for (let i = 0; i < 7; i++) {
      const res = await submitPublicComplaintAction({
        businessId: 'biz_ratelimit_test',
        formData: {
          customerName: 'Burst Submitter',
          customerPhone: burstPhone,
          subject: `Complaint subject ${i} ${Date.now()}`,
          description: `Description text for issue number ${i}`,
        },
      });

      if (!res.success && res.error?.includes('Too many ticket submissions')) {
        rateLimited = true;
        break;
      }
    }

    assert.equal(rateLimited, true, 'Rate limiter must reject burst submissions beyond allowed threshold');
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[UNIT TEST] Task 5: Public Form Abuse Protection - String length bounds, URL validation & deduplication', async () => {
  // 1. Rating out of bounds (< 1 or > 5)
  const badRatingRes = await submitPublicFeedbackAction({
    businessId: 'biz_abuse_test',
    formData: {
      customerName: 'Tester',
      rating: 10,
      data: {},
    },
  });
  assert.equal(badRatingRes.success, false);
  assert.ok(badRatingRes.error?.includes('Rating must be between 1 and 5'));

  // 2. Dangerous media URL scheme (e.g. javascript:)
  const maliciousUrlRes = await submitPublicComplaintAction({
    businessId: 'biz_abuse_test',
    formData: {
      customerName: 'Attacker',
      customerPhone: '9876543210',
      subject: 'Complaint',
      description: 'Description here',
      mediaUrls: ['javascript:alert(document.cookie)'],
    },
  });
  assert.equal(maliciousUrlRes.success, false);
  assert.ok(maliciousUrlRes.error?.includes('Invalid media attachment URL'));

  // 3. Name exceeding length limits (> 100 chars)
  const hugeNameRes = await submitPublicComplaintAction({
    businessId: 'biz_abuse_test',
    formData: {
      customerName: 'A'.repeat(150),
      customerPhone: '9876543210',
      subject: 'Valid subject',
      description: 'Valid description',
    },
  });
  assert.equal(hugeNameRes.success, false);
  assert.ok(hugeNameRes.error?.includes('100 characters'));
});

test('[UNIT TEST] Task 6: Project Financial Summary Privacy - Particulars sanitization', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection;

  const mockProjectDoc = {
    exists: true,
    id: 'proj_financial_1',
    data: () => ({
      sharePublic: true,
      title: 'Commercial Solar 50kW',
    }),
  };

  const mockCashbookDocs = [
    {
      id: 'cb_1',
      data: () => ({
        type: 'credit',
        amount: 50000,
        category: 'Project Revenue',
        projectId: 'proj_financial_1',
        // Private merchant particulars with sensitive bank details and memo
        particulars: 'Initial advance received via HDFC Bank A/C 9876543210123 Ref #998822 with 5% discount',
        date: '2026-11-01',
      }),
    },
    {
      id: 'cb_2',
      data: () => ({
        type: 'credit',
        amount: 75000,
        category: 'Project Revenue',
        projectId: 'proj_financial_1',
        particulars: 'Milestone 2 payment received from client',
        date: '2026-11-15',
      }),
    },
  ];

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          collection: (subColl: string) => {
            if (subColl === 'projects') {
              return { doc: () => ({ get: async () => mockProjectDoc }) };
            }
            if (subColl === 'cashbook') {
              return {
                where: () => ({
                  where: () => ({
                    get: async () => ({ docs: mockCashbookDocs }),
                  }),
                }),
              };
            }
            return { doc: () => ({ get: async () => ({ exists: false }) }) };
          },
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    const res = await getPublicProjectFinancialSummaryAction({
      businessId: 'biz_proj_1',
      projectId: 'proj_financial_1',
    });

    assert.equal(res.success, true);
    assert.equal(res.revenue, 125000);
    assert.equal(res.creditTransactions?.length, 2);

    // Verify sanitization: private bank account number is stripped and normalized to "Advance Payment"
    const firstPayment = res.creditTransactions![0];
    assert.equal(firstPayment.particulars, 'Advance Payment');
    assert.equal(res.creditTransactions![1].particulars, 'Milestone Payment');
  } finally {
    (db as any).collection = origCollection;
  }
});

// ==============================================================================
// TASK 4: MANDATORY NEGATIVE SECURITY TESTS (STEP 2B HARDENING)
// ==============================================================================

test('[NEGATIVE TEST - AUTH] 1. Complaint access using a correct phone number but without a verified Firebase ID token', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection;

  const mockComplaintDoc = {
    exists: true,
    id: 'tkt_neg_1',
    data: () => ({
      ticketId: 'TKT-001',
      customerPhone: '9876543210',
      customerName: 'Authentic User',
      subject: 'Valid ticket',
    }),
  };

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          collection: () => ({
            doc: () => ({ get: async () => mockComplaintDoc }),
            where: () => ({ limit: () => ({ get: async () => ({ docs: [mockComplaintDoc], empty: false }) }) }),
          }),
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    // Client supplies the EXACT matching phone number '9876543210' but OMITS idToken
    const res = await verifyAndTrackComplaintAction({
      businessId: 'biz_demo_1',
      ticketId: 'tkt_neg_1',
      phone: '9876543210',
      // idToken is undefined
    });

    assert.equal(res.success, false);
    assert.ok(res.error?.includes('UNAUTHORIZED'));
    assert.equal(res.ticket, undefined, 'Complaint data must never be returned without a verified ID token');
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[NEGATIVE TEST - AUTH] 2. Complaint access with a verified token belonging to another customer', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;
  const origCollection = db.collection;

  // Attacker has a valid Firebase token, but for their own phone (9999999999) and UID (attacker_uid)
  authInstance.verifyIdToken = (async () => ({
    uid: 'attacker_uid',
    phone_number: '+919999999999',
  })) as any;

  // Stored ticket belongs to victim with phone 9876543210 and customerId cust_victim
  const mockComplaintDoc = {
    exists: true,
    id: 'tkt_victim_1',
    data: () => ({
      ticketId: 'TKT-VICTIM-1',
      customerPhone: '9876543210',
      customerId: 'cust_victim_uid',
      customerName: 'Victim Customer',
      subject: 'Private complaint details',
    }),
  };

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          collection: () => ({
            doc: () => ({ get: async () => mockComplaintDoc }),
            where: () => ({ limit: () => ({ get: async () => ({ docs: [mockComplaintDoc], empty: false }) }) }),
          }),
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    const res = await verifyAndTrackComplaintAction({
      businessId: 'biz_demo_1',
      ticketId: 'tkt_victim_1',
      idToken: 'valid_attacker_token',
    });

    assert.equal(res.success, false);
    assert.ok(res.error?.includes('FORBIDDEN'));
    assert.equal(res.ticket, undefined, 'Complaint data must be denied to non-owning customers');
  } finally {
    authInstance.verifyIdToken = origVerify;
    (db as any).collection = origCollection;
  }
});

test('[NEGATIVE TEST - AUTH] 3. Feedback history access without a verified token', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection;

  const mockFeedbackDoc = {
    exists: true,
    id: 'fb_neg_1',
    data: () => ({
      customerName: 'Private Feedback Owner',
      customerContact: '9876543210',
      category: 'Support',
      status: 'new',
    }),
  };

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          collection: () => ({
            doc: () => ({ get: async () => mockFeedbackDoc }),
          }),
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    // Calling with matching customerContact string alone without an idToken
    const res = await getVerifiedFeedbackTrackingAction({
      businessId: 'biz_demo_1',
      feedbackId: 'fb_neg_1',
      customerContact: '9876543210',
      // idToken is undefined
    });

    assert.equal(res.success, false);
    assert.equal(res.requiresAuthentication, true);
    assert.ok(res.error?.includes('UNAUTHORIZED'));
    assert.equal(res.feedback, undefined, 'Private feedback data must not be disclosed without token authentication');
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[NEGATIVE TEST - AUTH] 4. Feedback access with another customer token', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;
  const origCollection = db.collection;

  // Attacker token
  authInstance.verifyIdToken = (async () => ({
    uid: 'unauthorized_uid',
    phone_number: '+919999999999',
    email: 'attacker@evil.com',
  })) as any;

  // Stored feedback belongs to customer with phone 9876543210
  const mockFeedbackDoc = {
    exists: true,
    id: 'fb_victim_1',
    data: () => ({
      customerName: 'Target Customer',
      customerContact: '9876543210',
      category: 'Billing',
      status: 'resolved',
      replies: [{ text: 'Private resolution message', role: 'admin' }],
    }),
  };

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          collection: () => ({
            doc: () => ({ get: async () => mockFeedbackDoc }),
          }),
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    const res = await getVerifiedFeedbackTrackingAction({
      businessId: 'biz_demo_1',
      feedbackId: 'fb_victim_1',
      idToken: 'attacker_token',
    });

    assert.equal(res.success, false);
    assert.ok(res.error?.includes('FORBIDDEN'));
    assert.equal(res.feedback, undefined);
  } finally {
    authInstance.verifyIdToken = origVerify;
    (db as any).collection = origCollection;
  }
});

test('[NEGATIVE TEST - AUTH] 5. Customer reply using a forged UID or phone', async () => {
  const { admin, db } = initializeAdmin();
  const authInstance = admin.auth();
  const origVerify = authInstance.verifyIdToken;
  const origCollection = db.collection;

  // Attacker token claims Phone 9999999999, but attempts to forge authorName as "System Administrator"
  authInstance.verifyIdToken = (async () => ({
    uid: 'attacker_uid',
    phone_number: '+919999999999',
  })) as any;

  const mockFeedbackDoc = {
    exists: true,
    id: 'fb_target_reply',
    data: () => ({
      customerName: 'Genuine User',
      customerContact: '9876543210',
      replies: [],
    }),
  };

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          collection: () => ({
            doc: () => ({
              get: async () => mockFeedbackDoc,
              update: async () => {},
            }),
          }),
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    // 1. Reply with token that doesn't own the ticket -> Rejected with FORBIDDEN
    const rejectRes = await submitFeedbackCustomerReplyAction({
      businessId: 'biz_demo_1',
      feedbackId: 'fb_target_reply',
      replyText: 'Forged message injection',
      idToken: 'attacker_token',
      authorName: 'System Administrator',
    });

    assert.equal(rejectRes.success, false);
    assert.ok(rejectRes.error?.includes('FORBIDDEN'));

    // 2. Reply without token -> Rejected with UNAUTHORIZED
    const noTokenRes = await submitFeedbackCustomerReplyAction({
      businessId: 'biz_demo_1',
      feedbackId: 'fb_target_reply',
      replyText: 'Attempt without token',
    });
    assert.equal(noTokenRes.success, false);
    assert.ok(noTokenRes.error?.includes('UNAUTHORIZED'));
  } finally {
    authInstance.verifyIdToken = origVerify;
    (db as any).collection = origCollection;
  }
});

test('[NEGATIVE TEST - RATE LIMIT] 6. Rate-limit reset after simulated server restart', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection;
  const mockBizDoc = { exists: true, data: () => ({ ownerId: 'owner_rate_test' }) };

  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        doc: () => ({
          get: async () => mockBizDoc,
          collection: () => ({
            add: async () => ({ id: 'new_ticket_id', collection: () => ({ add: async () => {} }) }),
          }),
        }),
      };
    }
    return origCollection.call(db, collName);
  };

  try {
    const testPhone = '9666666666';
    let hitLimit = false;

    // Burst submissions to exhaust in-memory limit (5 per 10 minutes)
    for (let i = 0; i < 7; i++) {
      const res = await submitPublicComplaintAction({
        businessId: 'biz_restart_test',
        formData: {
          customerName: 'Rate Test',
          customerPhone: testPhone,
          subject: `Rate subject ${i}`,
          description: `Description ${i}`,
        },
      });
      if (!res.success && res.error?.includes('Too many ticket submissions')) {
        hitLimit = true;
        break;
      }
    }
    assert.equal(hitLimit, true, 'Rate limit threshold must trigger on excessive submissions');

    // Simulate container cold-start / server restart
    await resetRateLimitStateForTesting();

    // After restart, counter is reset -> next submission succeeds
    const postRestartRes = await submitPublicComplaintAction({
      businessId: 'biz_restart_test',
      formData: {
        customerName: 'Rate Test Post Restart',
        customerPhone: testPhone,
        subject: 'Legitimate complaint post restart',
        description: 'New issue details after container restart',
      },
    });
    assert.equal(postRestartRes.success, true, 'In-memory counter resets after simulated server restart');
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[NEGATIVE TEST - RATE LIMIT] 7. Rate-limit behavior across simulated multiple instances', async () => {
  // Simulate two isolated server instances (Instance A and Instance B) running separate heaps
  const instanceA = await createIsolatedRateLimiterInstance();
  const instanceB = await createIsolatedRateLimiterInstance();

  const callerKey = 'ip_203_0_113_50_route_complaint';
  const maxRequests = 5;
  const windowMs = 600000; // 10 minutes

  // 1. Exhaust quota on Instance A
  for (let i = 0; i < maxRequests; i++) {
    const allowed = instanceA.check(callerKey, maxRequests, windowMs);
    assert.equal(allowed, true);
  }

  // 2. Next request to Instance A is blocked
  const blockedOnA = instanceA.check(callerKey, maxRequests, windowMs);
  assert.equal(blockedOnA, false, 'Instance A must block requests exceeding max threshold');

  // 3. Same caller routed to Instance B (fresh container heap)
  // Mathematical verification of multi-instance limitation:
  // Because in-memory maps are NOT distributed, Instance B has no record of Instance A's counts
  const allowedOnB = instanceB.check(callerKey, maxRequests, windowMs);
  assert.equal(allowedOnB, true, 'Instance B allows request because in-memory state is single-instance only');
});
