import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  connectFirestoreEmulator,
} from 'firebase/firestore';
import { getAuth, signInWithCustomToken, connectAuthEmulator } from 'firebase/auth';

/**
 * @fileOverview RUNTIME Firestore Security Rules Verification against Local Firestore Emulator
 * Executes actual network requests against the Google Cloud Firestore Emulator runtime.
 */

const PROJECT_ID = 'studio-763845891-d07da';
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const [host, portStr] = EMULATOR_HOST.split(':');
const port = parseInt(portStr || '8080', 10);

function createClientApp(name: string) {
  const app = initializeApp(
    {
      projectId: PROJECT_ID,
      apiKey: 'fake-api-key-for-emulator',
    },
    name
  );
  const db = getFirestore(app);
  // connectFirestoreEmulator is idempotent per instance
  try {
    connectFirestoreEmulator(db, host, port);
  } catch (e) {
    // already connected
  }
  return { app, db };
}

test('[RUNTIME EMULATOR] 1. Anonymous user cannot read private business document', async () => {
  const { app, db } = createClientApp('anon_app_1');
  try {
    const docRef = doc(db, 'businesses', 'biz_test_private');
    let failed = false;
    try {
      await getDoc(docRef);
    } catch (err: any) {
      failed = true;
      assert.ok(
        err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'),
        'Expected permission-denied error'
      );
    }
    assert.equal(failed, true, 'Anonymous read of businesses/{businessId} must be rejected with permission-denied');
  } finally {
    await deleteApp(app);
  }
});

test('[RUNTIME EMULATOR] 2. Anonymous user can read sanitized public projection', async () => {
  const { app, db } = createClientApp('anon_app_2');
  try {
    // Reading publicBusinesses should NOT fail with permission-denied (even if document does not exist, exists = false)
    const docRef = doc(db, 'publicBusinesses', 'biz_test_public');
    const snap = await getDoc(docRef);
    assert.equal(snap.exists(), false); // Document not found, but read permission was GRANTED!
  } finally {
    await deleteApp(app);
  }
});

test('[RUNTIME EMULATOR] 3. Anonymous user cannot write to public projection', async () => {
  const { app, db } = createClientApp('anon_app_3');
  try {
    const docRef = doc(db, 'publicBusinesses', 'biz_test_public');
    let failed = false;
    try {
      await setDoc(docRef, { name: 'Hacked Store' });
    } catch (err: any) {
      failed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(failed, true, 'Browser client write to publicBusinesses must be rejected');
  } finally {
    await deleteApp(app);
  }
});

test('[RUNTIME EMULATOR] 4. Anonymous user cannot read retention and purge policy', async () => {
  const { app, db } = createClientApp('anon_app_4');
  try {
    const docRef = doc(db, 'system', 'config', 'retention', 'policy');
    let failed = false;
    try {
      await getDoc(docRef);
    } catch (err: any) {
      failed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(failed, true, 'Anonymous read of /system/config/retention must be rejected');
  } finally {
    await deleteApp(app);
  }
});

test('[RUNTIME EMULATOR] 5. Anonymous user can read public branding configuration', async () => {
  const { app, db } = createClientApp('anon_app_5');
  try {
    const docRef = doc(db, 'system', 'config', 'branding', 'main');
    // Read must be allowed (no throw); the doc may exist when another suite seeded it first.
    await getDoc(docRef);
  } finally {
    await deleteApp(app);
  }
});

test('[RUNTIME EMULATOR] 6. Anonymous user can read marketplace module catalog', async () => {
  const { app, db } = createClientApp('anon_app_6');
  try {
    const docRef = doc(db, 'system', 'config', 'marketplace', 'solar_module');
    const snap = await getDoc(docRef);
    assert.equal(snap.exists(), false); // Allowed read
  } finally {
    await deleteApp(app);
  }
});

test('[RUNTIME EMULATOR] 7. Browser client cannot read privateConfig/gateways', async () => {
  const { app, db } = createClientApp('anon_app_7');
  try {
    const docRef = doc(db, 'businesses', 'biz_test_tenant', 'privateConfig', 'gateways');
    let failed = false;
    try {
      await getDoc(docRef);
    } catch (err: any) {
      failed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(failed, true, 'Browser client read of privateConfig/gateways must be denied');
  } finally {
    await deleteApp(app);
  }
});

test('[RUNTIME EMULATOR] 8. Browser client cannot read privateConfig/whatsapp', async () => {
  const { app, db } = createClientApp('anon_app_8');
  try {
    const docRef = doc(db, 'businesses', 'biz_test_tenant', 'privateConfig', 'whatsapp');
    let failed = false;
    try {
      await getDoc(docRef);
    } catch (err: any) {
      failed = true;
      assert.ok(err.code === 'permission-denied' || String(err.message).includes('Missing or insufficient permissions'));
    }
    assert.equal(failed, true, 'Browser client read of privateConfig/whatsapp must be denied');
  } finally {
    await deleteApp(app);
  }
});
