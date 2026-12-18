import test from 'node:test';
import assert from 'node:assert/strict';
import { executeComprehensiveMigrationAndPurgeAction } from '@/app/actions/p0-migration';
import { initializeAdmin } from '@/firebase/admin';

// Dry runs enumerate every tenant, so they also require a platform owner token.
async function asPlatformOwner<T>(fn: () => Promise<T>): Promise<T> {
  const auth = initializeAdmin().admin.auth();
  const orig = auth.verifyIdToken;
  auth.verifyIdToken = (async () => ({ uid: 'sEM5J1HuMCW8RbBTbvnJ5EwaDYA2', email: 'skillmatrix24@gmail.com', email_verified: true })) as any;
  try {
    return await fn();
  } finally {
    auth.verifyIdToken = orig;
  }
}

test('[DRY RUN] executeComprehensiveMigrationAndPurgeAction dry-run safety verification', async () => {
  // Test dry-run execution
  const res = await asPlatformOwner(() => executeComprehensiveMigrationAndPurgeAction({ idToken: 'owner_token', dryRun: true }));

  // Verify that dryRun flag is strictly true
  assert.equal(res.dryRun, true, 'Dry-run flag must be true');

  // Verify that purged counts are strictly 0 in dry run mode
  assert.equal(res.whatsapp.purged, 0, 'No WhatsApp credentials may be purged during dry run');
  assert.equal(res.payments.purged, 0, 'No payment credentials may be purged during dry run');

  // Verify that the function handled execution gracefully without throwing
  assert.ok(typeof res.scannedBusinesses === 'number');
  assert.ok(typeof res.whatsapp.found === 'number');
  assert.ok(typeof res.payments.found === 'number');
  assert.ok(Array.isArray(res.tenantDetails));
});

test('[DRY RUN] Unauthenticated dry run is rejected', async () => {
  const res = await executeComprehensiveMigrationAndPurgeAction({ dryRun: true });
  assert.equal(res.success, false);
  assert.ok(res.error?.includes('UNAUTHORIZED'));
  assert.equal(res.scannedBusinesses, 0);
});

test('[DRY RUN] Unauthorized live execution is rejected', async () => {
  // Attempt live execution without idToken
  const res = await executeComprehensiveMigrationAndPurgeAction({ dryRun: false });
  assert.equal(res.success, false);
  assert.ok(res.error?.includes('UNAUTHORIZED'));
});

test('[DRY RUN] Tenant simulation verifies idempotent credential discovery without purge', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection.bind(db);

  // Simulated tenant fixtures
  const fakeBusinesses = [
    {
      id: 'biz_solar_delhi',
      data: () => ({
        name: 'Delhi Solar Tech',
        status: 'pro',
        whatsappApiConfig: { accessToken: 'WA_SECRET_TOKEN_DELHI' },
      }),
      ref: { update: async () => assert.fail('Dry run must not call update on business') },
    },
    {
      id: 'biz_retail_mumbai',
      data: () => ({
        name: 'Mumbai Retail Hub',
        status: 'active',
        // No legacy WA token
      }),
      ref: { update: async () => assert.fail('Dry run must not call update on business') },
    },
    {
      id: 'biz_agency_pune',
      data: () => ({
        name: 'Pune Agency Co',
        status: 'trial',
        whatsappApiConfig: { accessToken: 'WA_SECRET_TOKEN_PUNE' },
      }),
      ref: { update: async () => assert.fail('Dry run must not call update on business') },
    },
  ];

  // Mock db.collection
  (db as any).collection = (collName: string) => {
    if (collName === 'businesses') {
      return {
        get: async () => ({
          size: fakeBusinesses.length,
          docs: fakeBusinesses,
        }),
        doc: (id: string) => ({
          get: async () => fakeBusinesses.find(b => b.id === id) || { exists: false },
          collection: (subName: string) => {
            if (subName === 'privateConfig') {
              return {
                doc: (docName: string) => ({
                  get: async () => {
                    // Simulate that biz_solar_delhi is already migrated in privateConfig
                    if (id === 'biz_solar_delhi' && docName === 'whatsapp') {
                      return { exists: true, data: () => ({ accessToken: 'WA_SECRET_TOKEN_DELHI' }) };
                    }
                    return { exists: false, data: () => ({}) };
                  },
                  set: async () => assert.fail('Dry run must not call set on privateConfig'),
                }),
              };
            }
            if (subName === 'paymentGatewayConfigs') {
              return {
                get: async () => {
                  if (id === 'biz_solar_delhi') {
                    return {
                      empty: false,
                      docs: [
                        {
                          id: 'gw_rzp_1',
                          data: () => ({
                            provider: 'RAZORPAY',
                            apiSecret: 'RZP_SECRET_KEY_1',
                            webhookSecret: 'RZP_WHS_KEY_1',
                          }),
                          ref: { update: async () => assert.fail('Dry run must not update gateway') },
                        },
                      ],
                    };
                  }
                  return { empty: true, docs: [] };
                },
              };
            }
            return { get: async () => ({ empty: true, docs: [] }) };
          },
        }),
      };
    }
    if (collName === 'publicBusinesses') {
      return {
        doc: (id: string) => ({
          get: async () => ({ exists: id === 'biz_solar_delhi' }),
        }),
      };
    }
    return origCollection(collName);
  };

  try {
    const res = await asPlatformOwner(() => executeComprehensiveMigrationAndPurgeAction({ idToken: 'owner_token', dryRun: true }));

    assert.equal(res.success, true);
    assert.equal(res.dryRun, true);
    assert.equal(res.scannedBusinesses, 3);
    assert.equal(res.whatsapp.found, 2, 'Found 2 businesses with legacy WhatsApp tokens');
    assert.equal(res.whatsapp.alreadyMigrated, 1, '1 business already had matching private token');
    assert.equal(res.whatsapp.migrated, 1, '1 business flagged for migration');
    assert.equal(res.whatsapp.purged, 0, 'ZERO purged in dry run');
    assert.equal(res.payments.found, 1, 'Found 1 gateway with credentials');
    assert.equal(res.payments.purged, 0, 'ZERO payments purged in dry run');
    assert.equal(res.tenantDetails?.length, 3);
  } finally {
    (db as any).collection = origCollection;
  }
});

test('[LIVE] Gateway secrets are never deleted when saving the private copy fails', async () => {
  const { db } = initializeAdmin();
  const origCollection = db.collection.bind(db);
  let publicSecretDeleted = false;

  const gatewayDoc = {
    id: 'gw1',
    data: () => ({ apiSecret: 'live_secret' }),
    ref: { update: async () => { publicSecretDeleted = true; } },
  };
  const bizDoc = { id: 'biz_1', data: () => ({ name: 'Shop' }), ref: { update: async () => {} } };

  (db as any).collection = (name: string) => {
    if (name === 'businesses') {
      return {
        get: async () => ({ docs: [bizDoc] }),
        doc: () => ({
          collection: (sub: string) => ({
            get: async () => ({ empty: sub !== 'paymentGatewayConfigs', docs: sub === 'paymentGatewayConfigs' ? [gatewayDoc] : [] }),
            doc: () => ({
              get: async () => ({ exists: false, data: () => ({}) }),
              set: async () => { throw new Error('write failed'); },
            }),
          }),
        }),
      };
    }
    if (name === 'publicBusinesses') return { doc: () => ({ get: async () => ({ exists: true }) }) };
    return origCollection(name);
  };

  try {
    const res = await asPlatformOwner(() => executeComprehensiveMigrationAndPurgeAction({ idToken: 'owner_token', dryRun: false }));
    assert.equal(res.success, false, 'failed private write must surface as an error');
    assert.equal(publicSecretDeleted, false, 'public secret must survive a failed private write');
  } finally {
    (db as any).collection = origCollection;
  }
});
