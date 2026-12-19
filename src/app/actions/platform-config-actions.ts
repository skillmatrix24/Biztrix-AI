'use server';

/**
 * Platform-owner config that Firestore rules keep away from every browser
 * (system/config/gateways, system/private/integrations/meta_whatsapp).
 * Each action verifies the owner's ID token, then uses the Admin SDK.
 */

import { initializeAdmin } from '@/firebase/admin';
import { verifyPlatformOwnerToken } from '@/app/actions/cleanup-actions';

type Result<T> = ({ success: true } & T) | { success: false; error: string };

const MASK = '••••';
const GATEWAY_FIELDS = ['id', 'name', 'provider', 'isActive', 'apiKey', 'apiSecret', 'merchantId'] as const;

async function ownerDb(idToken: string) {
  const auth = await verifyPlatformOwnerToken(idToken);
  if (!auth.authorized) throw new Error(auth.error || 'FORBIDDEN');
  return { db: initializeAdmin().db, email: auth.email || 'platform_owner' };
}

function fail(err: unknown): { success: false; error: string } {
  return { success: false, error: err instanceof Error ? err.message : 'Request failed' };
}

export async function listPlatformGatewaysAction(idToken: string): Promise<Result<{ gateways: any[] }>> {
  try {
    const { db } = await ownerDb(idToken);
    const snap = await db.collection('system').doc('config').collection('gateways').get();
    // The secret never goes back to the browser; the edit form shows a mask and keeps the stored value.
    const gateways = snap.docs.map((d) => {
      const data = d.data();
      return { ...data, id: d.id, apiSecret: data.apiSecret ? MASK : '' };
    });
    return { success: true, gateways };
  } catch (err) {
    return fail(err);
  }
}

export async function savePlatformGatewayAction(idToken: string, gateway: Record<string, unknown>): Promise<Result<{}>> {
  try {
    const { db } = await ownerDb(idToken);
    const id = String(gateway?.id || '').trim();
    if (!id || id.includes('/') || !String(gateway?.name || '').trim()) {
      return { success: false, error: 'Gateway ID and name are required.' };
    }
    const data: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    for (const key of GATEWAY_FIELDS) if (key in gateway) data[key] = gateway[key];
    data.id = id;
    if (!data.apiSecret || data.apiSecret === MASK) delete data.apiSecret;
    await db.collection('system').doc('config').collection('gateways').doc(id).set(data, { merge: true });
    return { success: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deletePlatformGatewayAction(idToken: string, id: string): Promise<Result<{}>> {
  try {
    const { db } = await ownerDb(idToken);
    if (!id || id.includes('/')) return { success: false, error: 'Invalid gateway ID.' };
    await db.collection('system').doc('config').collection('gateways').doc(id).delete();
    return { success: true };
  } catch (err) {
    return fail(err);
  }
}

function metaDoc(db: FirebaseFirestore.Firestore) {
  return db.collection('system').doc('private').collection('integrations').doc('meta_whatsapp');
}

export async function getPlatformMetaConfigAction(idToken: string): Promise<Result<{ config: Record<string, any> | null }>> {
  try {
    const { db } = await ownerDb(idToken);
    const snap = await metaDoc(db).get();
    // Owner-only: the token is needed in the browser to verify the number and sync templates.
    return { success: true, config: snap.exists ? (snap.data() as Record<string, any>) : null };
  } catch (err) {
    return fail(err);
  }
}

export async function savePlatformMetaConfigAction(idToken: string, config: Record<string, any>): Promise<Result<{}>> {
  try {
    const { db, email } = await ownerDb(idToken);
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      return { success: false, error: 'Invalid configuration.' };
    }
    await metaDoc(db).set({ ...config, updatedAt: new Date().toISOString(), updatedBy: email }, { merge: true });
    return { success: true };
  } catch (err) {
    return fail(err);
  }
}
