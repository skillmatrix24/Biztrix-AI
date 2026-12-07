import { initializeAdmin } from "@/firebase/admin";
import { FieldValue } from "firebase-admin/firestore";

export interface PublicBusinessProjection {
  id: string;
  name: string;
  businessName: string;
  slug?: string | null;
  address?: string;
  phone?: string;
  email?: string;
  status: string;
  websiteStatus?: string | null;
  currency: string;
  logoUrl?: string;
  faviconUrl?: string;
  gstMode?: string;
  defaultGstRate?: number;
  updatedAt?: any;
}

/**
 * Creates or updates the sanitized public projection of a business in `publicBusinesses/{businessId}`.
 * Only explicitly approved non-sensitive storefront fields are written.
 * Private credentials, ownerId, GSTIN, PAN, internal role configs, WhatsApp tokens,
 * and subscription internals are NEVER copied.
 */
export async function syncPublicBusinessProjection(businessId: string): Promise<{
  success: boolean;
  projection?: PublicBusinessProjection;
  error?: string;
}> {
  if (!businessId || typeof businessId !== "string") {
    return { success: false, error: "Invalid businessId" };
  }

  const cleanId = businessId.trim();
  const { db } = initializeAdmin();

  try {
    const bizRef = db.collection("businesses").doc(cleanId);
    const webRef = db.collection("businesses").doc(cleanId).collection("websites").doc("main");

    const [bizSnap, webSnap] = await Promise.all([bizRef.get(), webRef.get()]);

    if (!bizSnap.exists) {
      return { success: false, error: `Business ${cleanId} not found` };
    }

    const bizData = bizSnap.data() || {};
    const webData = webSnap.exists ? webSnap.data() || {} : {};

    const projection: PublicBusinessProjection = {
      id: cleanId,
      name: String(webData.storeName || bizData.name || "Business").trim(),
      businessName: String(bizData.name || "Business").trim(),
      slug: webData.slug || bizData.slug || null,
      address: String(webData.storeAddress || bizData.publicAddress || bizData.address || "").trim(),
      phone: String(webData.contactPhone || bizData.publicPhone || "").trim(),
      email: String(webData.contactEmail || bizData.publicEmail || "").trim(),
      status: String(bizData.status || "trial").trim(),
      websiteStatus: webData.status || null,
      currency: String(bizData.currency || "INR").trim(),
      logoUrl: webData.logoUrl || bizData.logoUrl || "",
      faviconUrl: webData.faviconUrl || bizData.faviconUrl || "",
      gstMode: bizData.gstMode || "exclusive",
      defaultGstRate: typeof bizData.defaultGstRate === "number" ? bizData.defaultGstRate : 18,
      updatedAt: FieldValue.serverTimestamp(),
    };

    await db.collection("publicBusinesses").doc(cleanId).set(projection, { merge: true });

    return { success: true, projection };
  } catch (err: any) {
    console.error(`[syncPublicBusinessProjection] Error syncing ${cleanId}:`, err);
    return { success: false, error: err.message || "Failed to sync public projection" };
  }
}

/**
 * Reads the public sanitized business projection using Admin SDK.
 * If not yet created, generates it on-the-fly and returns the sanitized payload.
 */
export async function getPublicBusinessProjection(businessId: string): Promise<PublicBusinessProjection | null> {
  if (!businessId || typeof businessId !== "string") return null;
  const cleanId = businessId.trim();
  const { db } = initializeAdmin();

  try {
    const docSnap = await db.collection("publicBusinesses").doc(cleanId).get();
    if (docSnap.exists) {
      return docSnap.data() as PublicBusinessProjection;
    }

    // Auto-sync on first access
    const res = await syncPublicBusinessProjection(cleanId);
    return res.projection || null;
  } catch (err) {
    console.error(`[getPublicBusinessProjection] Error reading ${cleanId}:`, err);
    return null;
  }
}
