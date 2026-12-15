'use server';
/**
 * @fileOverview P0 Security Hardening: Credential Migration & Purge Node.
 * Performs copy and purge of sensitive credentials.
 * Boundary: Server-only execution via privileged Firebase SDK.
 */

import { initializeFirebase } from '@/firebase';
import { initializeAdmin } from '@/firebase/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { isPermissionDeniedError, restGetDoc, restQueryCollection } from '@/firebase/firestore-rest';
import { verifyPlatformOwnerToken } from '@/app/actions/cleanup-actions';
import { syncPublicBusinessProjection, getPublicBusinessProjection } from '@/lib/public-business';
import { 
  collection, 
  doc, 
  getDocs, 
  getDoc, 
  setDoc, 
  serverTimestamp, 
  updateDoc,
  deleteField,
  query,
  where,
  limit
} from 'firebase/firestore';

export type MigrationReport = {
  whatsapp: {
    found: number;
    migrated: number;
    alreadyMigrated: number;
    skipped: number;
    failed: number;
  };
  payments: {
    found: number;
    migrated: number;
    alreadyMigrated: number;
    skipped: number;
    failed: number;
  };
  success: boolean;
};

/**
 * Executes the P0 Stage 2A Migration Protocol.
 * RULE: Copy only. Do NOT delete legacy data.
 */
export async function runCredentialMigration(idToken?: string): Promise<MigrationReport & { error?: string }> {
  if (!idToken) {
    return {
      whatsapp: { found: 0, migrated: 0, alreadyMigrated: 0, skipped: 0, failed: 0 },
      payments: { found: 0, migrated: 0, alreadyMigrated: 0, skipped: 0, failed: 0 },
      success: false,
      error: 'UNAUTHORIZED: Platform Owner ID token required',
    };
  }
  const auth = await verifyPlatformOwnerToken(idToken);
  if (!auth.authorized) {
    return {
      whatsapp: { found: 0, migrated: 0, alreadyMigrated: 0, skipped: 0, failed: 0 },
      payments: { found: 0, migrated: 0, alreadyMigrated: 0, skipped: 0, failed: 0 },
      success: false,
      error: auth.error,
    };
  }
  const { firestore } = initializeFirebase();
  const report: MigrationReport = {
    whatsapp: { found: 0, migrated: 0, alreadyMigrated: 0, skipped: 0, failed: 0 },
    payments: { found: 0, migrated: 0, alreadyMigrated: 0, skipped: 0, failed: 0 },
    success: false
  };

  try {
    const businessesSnap = await getDocs(collection(firestore, 'businesses'));
    
    for (const bizDoc of businessesSnap.docs) {
      const businessId = bizDoc.id;
      const bizData = bizDoc.data();

      // --- WHATSAPP MIGRATION ---
      const legacyToken = bizData.whatsappApiConfig?.accessToken;
      if (legacyToken) {
        report.whatsapp.found++;
        const privateWARef = doc(firestore, 'businesses', businessId, 'privateConfig', 'whatsapp');
        const privateWASnap = await getDoc(privateWARef);
        
        if (privateWASnap.exists() && privateWASnap.data().accessToken === legacyToken) {
          report.whatsapp.alreadyMigrated++;
        } else {
          try {
            await setDoc(privateWARef, { 
              accessToken: legacyToken, 
              migratedAt: serverTimestamp(),
              migrationSource: 'businesses/{id}.whatsappApiConfig'
            }, { merge: true });
            report.whatsapp.migrated++;
          } catch (e) {
    console.error(e);
            report.whatsapp.failed++;
          }
        }
      } else {
        report.whatsapp.skipped++;
      }

      // --- PAYMENTS MIGRATION (apiSecret & webhookSecret) ---
      const gatewaysRef = collection(firestore, 'businesses', businessId, 'paymentGatewayConfigs');
      const gatewaysSnap = await getDocs(gatewaysRef);
      
      if (!gatewaysSnap.empty) {
        const privateGatewaysRef = doc(firestore, 'businesses', businessId, 'privateConfig', 'gateways');
        const privateGatewaysSnap = await getDoc(privateGatewaysRef);
        const privateData = privateGatewaysSnap.exists() ? privateGatewaysSnap.data() : {};
        let needsUpdate = false;
        const newPrivateData: any = { ...privateData };

        for (const gwDoc of gatewaysSnap.docs) {
          const gwId = gwDoc.id;
          const gwData = gwDoc.data();
          const legacyApiSecret = gwData.apiSecret;
          const legacyWebhookSecret = gwData.webhookSecret;

          if (legacyApiSecret || legacyWebhookSecret) {
            report.payments.found++;
            const existingEntry = privateData[gwId] || {};
            const apiMigrated = !legacyApiSecret || existingEntry.apiSecret === legacyApiSecret;
            const webhookMigrated = !legacyWebhookSecret || existingEntry.webhookSecret === legacyWebhookSecret;

            if (apiMigrated && webhookMigrated) {
              report.payments.alreadyMigrated++;
            } else {
              newPrivateData[gwId] = {
                ...existingEntry,
                ...(legacyApiSecret ? { apiSecret: legacyApiSecret } : {}),
                ...(legacyWebhookSecret ? { webhookSecret: legacyWebhookSecret } : {}),
                migratedAt: new Date().toISOString()
              };
              needsUpdate = true;
              report.payments.migrated++;
            }
          }
        }

        if (needsUpdate) {
          try {
            await setDoc(privateGatewaysRef, {
              ...newPrivateData,
              updatedAt: serverTimestamp(),
              migrationSource: 'businesses/{id}/paymentGatewayConfigs/*'
            }, { merge: true });
          } catch (e) {
            console.error(e);
            report.payments.failed += (report.payments.found - report.payments.alreadyMigrated);
          }
        }
      }

      // Sync public projection in background
      try {
        await syncPublicBusinessProjection(businessId);
      } catch (projErr) {
        console.warn(`[runCredentialMigration] projection sync warning for ${businessId}:`, projErr);
      }
    }

    report.success = true;
    return report;
  } catch (error) {
    console.error("Migration Node Critical Failure:", error);
    return report;
  }
}

/**
 * Executes the P0 Stage 4B Purge Protocol.
 * RULE: Delete legacy fields ONLY if private counterparts are verified.
 * Purges both whatsappApiConfig.accessToken AND paymentGatewayConfigs (apiSecret + webhookSecret).
 */
export async function runCredentialPurge(idToken?: string) {
  if (!idToken) {
    return { whatsapp: 0, payments: 0, success: false, error: 'UNAUTHORIZED: Platform Owner ID token required' };
  }
  const auth = await verifyPlatformOwnerToken(idToken);
  if (!auth.authorized) {
    return { whatsapp: 0, payments: 0, success: false, error: auth.error };
  }
  const { firestore } = initializeFirebase();
  const report = { whatsapp: 0, payments: 0, success: false };

  try {
    const businessesSnap = await getDocs(collection(firestore, 'businesses'));
    
    for (const bizDoc of businessesSnap.docs) {
      const businessId = bizDoc.id;
      const bizData = bizDoc.data();

      // 1. WhatsApp Purge
      if (bizData.whatsappApiConfig?.accessToken) {
        const privateRef = doc(firestore, 'businesses', businessId, 'privateConfig', 'whatsapp');
        const privateSnap = await getDoc(privateRef);
        
        if (privateSnap.exists() && privateSnap.data().accessToken) {
          const bizRef = doc(firestore, 'businesses', businessId);
          await updateDoc(bizRef, {
            'whatsappApiConfig.accessToken': deleteField(),
            'whatsappApiConfig.hasToken': true
          });
          report.whatsapp++;
        }
      }

      // 2. Payments Purge (apiSecret & webhookSecret)
      const gatewaysRef = collection(firestore, 'businesses', businessId, 'paymentGatewayConfigs');
      const gatewaysSnap = await getDocs(gatewaysRef);
      
      if (!gatewaysSnap.empty) {
        const privateRef = doc(firestore, 'businesses', businessId, 'privateConfig', 'gateways');
        const privateSnap = await getDoc(privateRef);
        
        if (privateSnap.exists()) {
          const privateData = privateSnap.data();
          for (const gwDoc of gatewaysSnap.docs) {
            const gwId = gwDoc.id;
            const gwData = gwDoc.data();
            const gwPriv = privateData[gwId] || {};
            
            const updates: Record<string, any> = {};
            if (gwData.apiSecret && gwPriv.apiSecret) {
              updates.apiSecret = deleteField();
            }
            if (gwData.webhookSecret && gwPriv.webhookSecret) {
              updates.webhookSecret = deleteField();
            }

            if (Object.keys(updates).length > 0) {
              const gwRef = doc(firestore, 'businesses', businessId, 'paymentGatewayConfigs', gwId);
              await updateDoc(gwRef, updates);
              report.payments++;
            }
          }
        }
      }
    }
    report.success = true;
  } catch (e) {
    console.error("Purge Error:", e);
  }
  return report;
}

/**
 * Idempotent Server Action for dry-run inspection and live credential remediation.
 * Strictly enforces Platform Owner authorization for mutations.
 * Never logs or prints actual credential values.
 */
export async function executeComprehensiveMigrationAndPurgeAction(options?: {
  idToken?: string;
  dryRun?: boolean;
  businessId?: string;
}): Promise<{
  success: boolean;
  dryRun: boolean;
  scannedBusinesses: number;
  whatsapp: { found: number; migrated: number; purged: number; alreadyMigrated: number };
  payments: { found: number; migrated: number; purged: number; alreadyMigrated: number };
  publicProjectionsSynced: number;
  tenantDetails?: Array<{
    businessId: string;
    hasLegacyWhatsApp: boolean;
    hasPrivateWhatsApp: boolean;
    hasLegacyGateways: boolean;
    hasPrivateGateways: boolean;
    publicProjectionExists: boolean;
  }>;
  error?: string;
}> {
  const dryRun = options?.dryRun ?? true;

  // Enforce Platform Owner authorization for live mutations
  if (!dryRun) {
    if (!options?.idToken) {
      return {
        success: false,
        dryRun,
        scannedBusinesses: 0,
        whatsapp: { found: 0, migrated: 0, purged: 0, alreadyMigrated: 0 },
        payments: { found: 0, migrated: 0, purged: 0, alreadyMigrated: 0 },
        publicProjectionsSynced: 0,
        error: 'UNAUTHORIZED: Platform Owner ID token required for live credential migration/purge',
      };
    }
    const auth = await verifyPlatformOwnerToken(options.idToken);
    if (!auth.authorized) {
      return {
        success: false,
        dryRun,
        scannedBusinesses: 0,
        whatsapp: { found: 0, migrated: 0, purged: 0, alreadyMigrated: 0 },
        payments: { found: 0, migrated: 0, purged: 0, alreadyMigrated: 0 },
        publicProjectionsSynced: 0,
        error: auth.error || 'FORBIDDEN: Platform Owner privilege required',
      };
    }
  }

  const { db } = initializeAdmin();

  const summary = {
    success: false,
    dryRun,
    scannedBusinesses: 0,
    whatsapp: { found: 0, migrated: 0, purged: 0, alreadyMigrated: 0 },
    payments: { found: 0, migrated: 0, purged: 0, alreadyMigrated: 0 },
    publicProjectionsSynced: 0,
    tenantDetails: [] as Array<{
      businessId: string;
      hasLegacyWhatsApp: boolean;
      hasPrivateWhatsApp: boolean;
      hasLegacyGateways: boolean;
      hasPrivateGateways: boolean;
      publicProjectionExists: boolean;
    }>,
  };

  try {
    // Tenant-scoped lookup if specific businessId is requested, else batch inspection
    let bizDocs: FirebaseFirestore.DocumentSnapshot[] = [];
    if (options?.businessId) {
      const singleDoc = await db.collection('businesses').doc(options.businessId).get();
      if (singleDoc.exists) bizDocs = [singleDoc];
    } else {
      const snap = await db.collection('businesses').get();
      bizDocs = snap.docs;
    }

    summary.scannedBusinesses = bizDocs.length;

    for (const bizDoc of bizDocs) {
      const bId = bizDoc.id;
      const bData = bizDoc.data() || {};

      let tenantHasLegacyWA = false;
      let tenantHasPrivateWA = false;
      let tenantHasLegacyGW = false;
      let tenantHasPrivateGW = false;
      let tenantHasPubProj = false;

      // 1. WhatsApp migration & purge inspection
      const waToken = bData?.whatsappApiConfig?.accessToken;
      if (waToken && typeof waToken === 'string' && waToken.trim()) {
        tenantHasLegacyWA = true;
        summary.whatsapp.found++;
        const privWaRef = db.collection('businesses').doc(bId).collection('privateConfig').doc('whatsapp');
        const privWaSnap = await privWaRef.get();

        if (privWaSnap.exists && privWaSnap.data()?.accessToken === waToken) {
          tenantHasPrivateWA = true;
          summary.whatsapp.alreadyMigrated++;
        } else {
          if (!dryRun) {
            await privWaRef.set({
              accessToken: waToken,
              updatedAt: new Date().toISOString(),
              migratedAt: new Date().toISOString()
            }, { merge: true });
          }
          summary.whatsapp.migrated++;
        }

        if (!dryRun) {
          await bizDoc.ref.update({
            'whatsappApiConfig.accessToken': FieldValue.delete(),
            'whatsappApiConfig.hasToken': true
          });
          summary.whatsapp.purged++;
        }
      } else {
        // Check if already in private config
        const privWaRef = db.collection('businesses').doc(bId).collection('privateConfig').doc('whatsapp');
        const privWaSnap = await privWaRef.get();
        if (privWaSnap.exists && privWaSnap.data()?.accessToken) {
          tenantHasPrivateWA = true;
        }
      }

      // 2. Gateway apiSecret and webhookSecret migration & purge inspection
      const gwSnaps = await db.collection('businesses').doc(bId).collection('paymentGatewayConfigs').get();
      if (!gwSnaps.empty) {
        const privGwRef = db.collection('businesses').doc(bId).collection('privateConfig').doc('gateways');
        const privGwSnap = await privGwRef.get();
        const privGwData = privGwSnap.exists ? privGwSnap.data() || {} : {};
        if (privGwSnap.exists && Object.keys(privGwData).length > 0) {
          tenantHasPrivateGW = true;
        }

        let hasNewData = false;
        const newPrivateEntry: Record<string, any> = { ...privGwData };

        for (const gDoc of gwSnaps.docs) {
          const gId = gDoc.id;
          const gData = gDoc.data();
          const apiSec = gData?.apiSecret;
          const webSec = gData?.webhookSecret;

          if (apiSec || webSec) {
            tenantHasLegacyGW = true;
            summary.payments.found++;
            const existing = privGwData[gId] || {};
            const isApiDone = !apiSec || existing.apiSecret === apiSec;
            const isWebDone = !webSec || existing.webhookSecret === webSec;

            if (isApiDone && isWebDone) {
              summary.payments.alreadyMigrated++;
            } else {
              newPrivateEntry[gId] = {
                ...existing,
                ...(apiSec ? { apiSecret: apiSec } : {}),
                ...(webSec ? { webhookSecret: webSec } : {}),
                migratedAt: new Date().toISOString()
              };
              hasNewData = true;
              summary.payments.migrated++;
            }

            if (!dryRun) {
              const deletes: Record<string, any> = {};
              if (apiSec) deletes.apiSecret = FieldValue.delete();
              if (webSec) deletes.webhookSecret = FieldValue.delete();
              if (Object.keys(deletes).length > 0) {
                await gDoc.ref.update(deletes);
                summary.payments.purged++;
              }
            }
          }
        }

        if (hasNewData && !dryRun) {
          await privGwRef.set(newPrivateEntry, { merge: true });
        }
      }

      // 3. PublicBusinesses projection inspection
      const pubProjSnap = await db.collection('publicBusinesses').doc(bId).get();
      if (pubProjSnap.exists) {
        tenantHasPubProj = true;
        summary.publicProjectionsSynced++;
      } else if (!dryRun) {
        const syncRes = await syncPublicBusinessProjection(bId);
        if (syncRes.success) {
          tenantHasPubProj = true;
          summary.publicProjectionsSynced++;
        }
      }

      summary.tenantDetails.push({
        businessId: bId,
        hasLegacyWhatsApp: tenantHasLegacyWA,
        hasPrivateWhatsApp: tenantHasPrivateWA,
        hasLegacyGateways: tenantHasLegacyGW,
        hasPrivateGateways: tenantHasPrivateGW,
        publicProjectionExists: tenantHasPubProj,
      });
    }

    summary.success = true;
    return summary;
  } catch (err: any) {
    console.error('[executeComprehensiveMigrationAndPurgeAction] Failure:', err?.message || 'Unknown error');
    return { ...summary, error: err.message || 'Migration failure' };
  }
}

let adminAccessUnavailable = false;

/**
 * PRIVILEGED METADATA RESOLVERS (Phase 16)
 * Returns non-secret business info for public pages when rules block direct read.
 * Gracefully falls back to publicBusinesses and websites/main via REST client.
 */
export async function getPublicBusinessNode(businessId: string) {
  if (!businessId || typeof businessId !== 'string') return null;
  const cleanId = businessId.trim();

  if (!adminAccessUnavailable) {
    try {
      const { db } = initializeAdmin();
      const bizRef = db.collection('businesses').doc(cleanId);
      const webRef = db.collection('businesses').doc(cleanId).collection('websites').doc('main');

      const [snap, webSnap] = await Promise.all([bizRef.get(), webRef.get()]);
      if (snap.exists) {
        const data = snap.data() || {};
        const webData = webSnap.exists ? webSnap.data() || {} : {};

        // Auto-sync publicBusinesses projection
        syncPublicBusinessProjection(cleanId).catch((err) => {
          console.warn('[getPublicBusinessNode] background projection sync warning:', err);
        });

        return {
          id: snap.id,
          name: webData.storeName || data.name || 'Store',
          businessName: data.name || 'Business',
          address: webData.storeAddress || data.publicAddress || data.address || '',
          phone: webData.contactPhone || data.publicPhone || '',
          email: webData.contactEmail || data.publicEmail || '',
          status: data.status || 'trial',
          websiteStatus: webData.status || null,
          currency: data.currency || 'INR',
          logoUrl: webData.logoUrl || data.logoUrl || '',
          faviconUrl: webData.faviconUrl || data.faviconUrl || '',
          gstMode: data.gstMode || 'exclusive',
          defaultGstRate: typeof data.defaultGstRate === 'number' ? data.defaultGstRate : 18,
          cardConfig: data.cardConfig,
          offerGroups: data.offerGroups || [],
          slug: webData.slug || data.slug || null,
          websiteConfig: webSnap.exists
            ? {
                storeName: webData.storeName || data.name || '',
                primaryColor: webData.primaryColor || '#0C83B3',
                uiStyle: webData.uiStyle || 'modern',
                whatsappOrderEnabled: webData.whatsappOrderEnabled ?? true,
                codEnabled: webData.codEnabled ?? true,
                showDiscount: webData.showDiscount ?? true,
                logoUrl: webData.logoUrl || data.logoUrl || '',
                faviconUrl: webData.faviconUrl || data.faviconUrl || '',
                contactPhone: webData.contactPhone || data.publicPhone || '',
                contactEmail: webData.contactEmail || data.publicEmail || '',
                storeAddress: webData.storeAddress || data.publicAddress || data.address || '',
                seoDescription: webData.seoDescription || '',
                sections: Array.isArray(webData.sections) ? webData.sections : null,
                status: webData.status || null,
              }
            : null,
        };
      }
    } catch (err: any) {
      if (isPermissionDeniedError(err)) {
        adminAccessUnavailable = true;
      } else {
        console.error(`[getPublicBusinessNode] Error fetching public node for ${cleanId}:`, err);
        return null;
      }
    }
  }

  // Fallback: REST client read of publicBusinesses and websites/main
  try {
    const [pubSnap, webSnap] = await Promise.all([
      restGetDoc(`publicBusinesses/${cleanId}`),
      restGetDoc(`businesses/${cleanId}/websites/main`),
    ]);

    if (!pubSnap.exists && !webSnap.exists) return null;

    const pubData = pubSnap.exists ? pubSnap.data() || {} : {};
    const webData = webSnap.exists ? webSnap.data() || {} : {};

    return {
      id: cleanId,
      name: webData.storeName || pubData.name || 'Store',
      businessName: pubData.businessName || pubData.name || 'Business',
      address: webData.storeAddress || pubData.address || '',
      phone: webData.contactPhone || pubData.phone || '',
      email: webData.contactEmail || pubData.email || '',
      status: pubData.status || 'trial',
      websiteStatus: webData.status || pubData.websiteStatus || null,
      currency: pubData.currency || 'INR',
      logoUrl: webData.logoUrl || pubData.logoUrl || '',
      faviconUrl: webData.faviconUrl || pubData.faviconUrl || '',
      gstMode: pubData.gstMode || 'exclusive',
      defaultGstRate: typeof pubData.defaultGstRate === 'number' ? pubData.defaultGstRate : 18,
      cardConfig: undefined,
      offerGroups: [],
      slug: webData.slug || pubData.slug || null,
      websiteConfig: webSnap.exists
        ? {
            storeName: webData.storeName || pubData.name || '',
            primaryColor: webData.primaryColor || '#0C83B3',
            uiStyle: webData.uiStyle || 'modern',
            whatsappOrderEnabled: webData.whatsappOrderEnabled ?? true,
            codEnabled: webData.codEnabled ?? true,
            showDiscount: webData.showDiscount ?? true,
            logoUrl: webData.logoUrl || pubData.logoUrl || '',
            faviconUrl: webData.faviconUrl || pubData.faviconUrl || '',
            contactPhone: webData.contactPhone || pubData.phone || '',
            contactEmail: webData.contactEmail || pubData.email || '',
            storeAddress: webData.storeAddress || pubData.address || '',
            seoDescription: webData.seoDescription || '',
            sections: Array.isArray(webData.sections) ? webData.sections : null,
            status: webData.status || null,
          }
        : null,
    };
  } catch (restErr: any) {
    if (!isPermissionDeniedError(restErr)) {
      console.warn(`[getPublicBusinessNode] REST fallback error for ${cleanId}:`, restErr?.message || restErr);
    }
    return null;
  }
}

/**
 * PRIVILEGED SLUG RESOLVER (Phase 2B + Storefront Sync)
 * Resolves businessId from a public slug across businesses root & publicBusinesses projection.
 * Gracefully falls back to Firestore REST client when Admin SDK lacks IAM permissions.
 */
export async function getBusinessIdBySlug(slug: string): Promise<string | null> {
  const cleanSlug = String(slug || '').toLowerCase().trim();
  if (!cleanSlug) return null;

  // 1. Try privileged Admin SDK if access is available
  if (!adminAccessUnavailable) {
    try {
      const { db } = initializeAdmin();

      // Check sanitized publicBusinesses projection first (fast, public, multi-tenant safe)
      const pubSnap = await db.collection('publicBusinesses')
        .where('slug', '==', cleanSlug)
        .limit(1)
        .get();
      if (!pubSnap.empty) return pubSnap.docs[0].id;

      // Fallback: check businesses collection via Admin SDK
      const bizSnap = await db.collection('businesses')
        .where('slug', '==', cleanSlug)
        .limit(1)
        .get();
      if (!bizSnap.empty) return bizSnap.docs[0].id;

      // Fallback: resolve from websites collectionGroup via Admin SDK
      const webSnap = await db.collectionGroup('websites')
        .where('slug', '==', cleanSlug)
        .limit(1)
        .get();
      if (!webSnap.empty) {
        const pathParts = webSnap.docs[0].ref.path.split('/');
        return pathParts[1] || null;
      }
      return null;
    } catch (err: any) {
      if (isPermissionDeniedError(err)) {
        adminAccessUnavailable = true;
      } else {
        console.error('[getBusinessIdBySlug] lookup error:', err);
        return null;
      }
    }
  }

  // 2. Fallback: Firestore REST client (works seamlessly on Starter Tier & preview environments)
  try {
    // 2a. Check sanitized publicBusinesses projection via REST query
    const pubDocs = await restQueryCollection('', 'publicBusinesses', {
      where: [{ field: 'slug', op: 'EQUAL', value: cleanSlug }],
      limit: 1,
    });
    if (pubDocs.length > 0) return pubDocs[0].id;

    // 2b. Check if slug matches a direct document ID in publicBusinesses
    const directPub = await restGetDoc(`publicBusinesses/${cleanSlug}`);
    if (directPub.exists) return directPub.id;

    // 2c. Direct check on businesses/{slug}/websites/main
    const directWeb = await restGetDoc(`businesses/${cleanSlug}/websites/main`);
    if (directWeb.exists) return cleanSlug;
  } catch (restErr: any) {
    if (!isPermissionDeniedError(restErr)) {
      console.warn('[getBusinessIdBySlug] REST fallback notice:', restErr?.message || restErr);
    }
  }

  return null;
}

/**
 * PRIVILEGED GATEWAY METADATA
 * Lists active gateways without exposing secrets.
 */
export async function listGatewayMetadata(businessId: string) {
  const { firestore } = initializeFirebase();
  const collRef = collection(firestore, 'businesses', businessId, 'paymentGatewayConfigs');
  const snap = await getDocs(collRef);
  return snap.docs.map(d => {
    const data = d.data();
    return {
      id: d.id,
      name: data.name,
      provider: data.provider,
      apiKey: data.apiKey,
      isActive: data.isActive
    };
  });
}
