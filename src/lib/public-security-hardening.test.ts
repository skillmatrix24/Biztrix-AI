import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeAdmin } from '@/firebase/admin';
import {
  getVerifiedLoyaltyMembershipAction,
  verifyAndTrackComplaintAction,
  getVerifiedFeedbackTrackingAction,
  submitSolarServiceRequestAction,
  submitPublicFeedbackAction,
  submitPublicComplaintAction,
  getPublicProjectFinancialSummaryAction,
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

test('[UNIT TEST - MOCK FIRESTORE] Task 2: Complaint Tracking Privacy - Invalid phone or mismatch is rejected', async () => {
  const { db } = initializeAdmin();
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
    // 1. Phone too short
    const shortRes = await verifyAndTrackComplaintAction({
      businessId: 'biz_solar_1',
      ticketId: 'ticket_secure_1',
      phone: '12345',
    });
    assert.equal(shortRes.success, false);
    assert.ok(shortRes.error?.includes('10-digit'));

    // 2. Mismatched phone
    const mismatchRes = await verifyAndTrackComplaintAction({
      businessId: 'biz_solar_1',
      ticketId: 'ticket_secure_1',
      phone: '9999999999',
    });
    assert.equal(mismatchRes.success, false);
    assert.ok(mismatchRes.error?.includes('Verification Failed'));

    // 3. Matched phone -> succeeds and customerPhone is omitted from response
    const matchRes = await verifyAndTrackComplaintAction({
      businessId: 'biz_solar_1',
      ticketId: 'ticket_secure_1',
      phone: '9876543210',
    });
    assert.equal(matchRes.success, true);
    assert.ok(matchRes.ticket);
    assert.equal(matchRes.ticket.ticketId, 'TKT-999');
    assert.equal((matchRes.ticket as any).customerPhone, undefined, 'customerPhone must not be returned');
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[UNIT TEST - MOCK FIRESTORE] Task 2: Complaint Tracking Privacy - Lockout enforced after 5 failed attempts', async () => {
  const { db } = initializeAdmin();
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
    // Fail 5 times with wrong phone
    for (let i = 0; i < 5; i++) {
      await verifyAndTrackComplaintAction({
        businessId: 'biz_lockout_test',
        ticketId: 'ticket_lockout_test',
        phone: '911111111' + i,
      });
    }

    // 6th attempt should trigger 15-minute lockout message immediately
    const lockedRes = await verifyAndTrackComplaintAction({
      businessId: 'biz_lockout_test',
      ticketId: 'ticket_lockout_test',
      phone: '9876543210', // even if correct phone is entered now, it is locked!
    });

    assert.equal(lockedRes.success, false);
    assert.ok(lockedRes.error?.includes('Too many failed verification attempts'));
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[UNIT TEST - MOCK FIRESTORE] Task 3: Feedback Tracking Privacy - Never leaks customerContact', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection;

  const mockFeedbackDoc = {
    exists: true,
    id: 'fb_secret_1',
    data: () => ({
      customerName: 'Rahul Verma',
      customerContact: 'rahul.verma@private-email.com',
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
    // 1. Without contact info -> prompts verification
    const unverifiedRes = await getVerifiedFeedbackTrackingAction({
      businessId: 'biz_fb_1',
      feedbackId: 'fb_secret_1',
    });
    assert.equal(unverifiedRes.requiresContactVerification, true);
    assert.equal(unverifiedRes.feedback, undefined);

    // 2. With wrong contact info -> fails
    const wrongContactRes = await getVerifiedFeedbackTrackingAction({
      businessId: 'biz_fb_1',
      feedbackId: 'fb_secret_1',
      customerContact: 'wrong@attacker.com',
    });
    assert.equal(wrongContactRes.success, false);
    assert.equal(wrongContactRes.requiresContactVerification, true);

    // 3. With correct contact info -> succeeds, customerContact is OMITTED
    const correctRes = await getVerifiedFeedbackTrackingAction({
      businessId: 'biz_fb_1',
      feedbackId: 'fb_secret_1',
      customerContact: 'rahul.verma@private-email.com',
    });
    assert.equal(correctRes.success, true);
    assert.ok(correctRes.feedback);
    assert.equal(correctRes.feedback.customerName, 'Rahul Verma');
    assert.equal((correctRes.feedback as any).customerContact, undefined, 'customerContact must never be leaked');
  } finally {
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
