'use server';

import { initializeAdmin } from '@/firebase/admin';

export interface ResolvePortalCustomerResult {
  success: boolean;
  businessId?: string;
  customer?: any;
  error?: string;
}

/**
 * Resolves the authenticated customer's linked businessId and profile safely.
 * Requires cryptographically verified Firebase ID token.
 * Prevents client-side scanning/enumeration of the entire businesses collection.
 */
export async function resolvePortalCustomerBusinessAction(input: {
  idToken: string;
  preferredBusinessId?: string | null;
}): Promise<ResolvePortalCustomerResult> {
  const { idToken, preferredBusinessId } = input;

  if (!idToken || typeof idToken !== 'string' || !idToken.trim()) {
    return { success: false, error: 'AUTHENTICATION_REQUIRED' };
  }

  try {
    const { admin, db } = initializeAdmin();
    const decoded = await admin.auth().verifyIdToken(idToken);

    // An unverified email is just a string the user typed; never treat it as identity.
    const verifiedEmail = decoded.email_verified && decoded.email ? decoded.email.toLowerCase() : '';
    const rawPhone = decoded.phone_number || '';
    const cleanPhone = rawPhone.replace(/^\+91/, '').trim();

    if (!cleanPhone && !verifiedEmail) {
      return { success: false, error: 'NO_VERIFIED_PHONE_OR_EMAIL' };
    }

    const cleanBId = preferredBusinessId ? String(preferredBusinessId).trim() : null;

    // 1. If businessId is provided via URL context, check that specific tenant first
    if (cleanBId) {
      const custCol = db.collection('businesses').doc(cleanBId).collection('customers');
      let custSnap = cleanPhone ? await custCol.where('phone', '==', cleanPhone).limit(1).get() : null;
      if (!custSnap || custSnap.empty) {
        if (cleanPhone) custSnap = await custCol.where('phone', '==', `+91${cleanPhone}`).limit(1).get();
      }
      if (!custSnap || custSnap.empty) {
        if (verifiedEmail) custSnap = await custCol.where('email', '==', verifiedEmail).limit(1).get();
      }

      if (custSnap && !custSnap.empty) {
        const doc = custSnap.docs[0];
        return {
          success: true,
          businessId: cleanBId,
          customer: { id: doc.id, ...doc.data() },
        };
      }
    }

    // 2. Fallback: Search customers collectionGroup using authenticated customer identity (O(1) index query)
    if (cleanPhone) {
      let cgSnap = await db.collectionGroup('customers').where('phone', '==', cleanPhone).limit(1).get();
      if (cgSnap.empty) {
        cgSnap = await db.collectionGroup('customers').where('phone', '==', `+91${cleanPhone}`).limit(1).get();
      }
      if (!cgSnap.empty) {
        const doc = cgSnap.docs[0];
        const parentBizId = doc.ref.parent.parent?.id;
        if (parentBizId) {
          return {
            success: true,
            businessId: parentBizId,
            customer: { id: doc.id, ...doc.data() },
          };
        }
      }
    }

    if (verifiedEmail) {
      const cgSnap = await db.collectionGroup('customers').where('email', '==', verifiedEmail).limit(1).get();
      if (!cgSnap.empty) {
        const doc = cgSnap.docs[0];
        const parentBizId = doc.ref.parent.parent?.id;
        if (parentBizId) {
          return {
            success: true,
            businessId: parentBizId,
            customer: { id: doc.id, ...doc.data() },
          };
        }
      }
    }

    return { success: false, error: 'NO_CUSTOMER_RECORD_FOUND' };
  } catch (err: any) {
    console.error('[resolvePortalCustomerBusinessAction] Error:', err);
    return { success: false, error: err.message || 'RESOLUTION_FAILED' };
  }
}
