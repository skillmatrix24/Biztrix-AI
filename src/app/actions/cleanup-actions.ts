"use server";

import { initializeAdmin } from "@/firebase/admin";
import { KNOWN_BUSINESS_SUBCOLLECTIONS, computeTenantInactivityDays } from "@/lib/cleanup-audit";
import { PLATFORM_OWNER_EMAILS, PLATFORM_OWNER_UIDS } from "@/firebase/server-auth";
import { revalidatePath } from "next/cache";
import { mirrorToBranches } from "@/lib/server/branches";

export interface PlatformOwnerAuthResult {
  authorized: boolean;
  email?: string;
  uid?: string;
  error?: string;
}

/**
 * Cryptographically verifies caller identity via Firebase Admin SDK
 * and enforces Platform Owner authorization policy server-side.
 * Never trusts client-supplied callerEmail or callerUid strings.
 */
export async function verifyPlatformOwnerToken(idToken?: string): Promise<PlatformOwnerAuthResult> {
  if (!idToken || typeof idToken !== "string" || !idToken.trim()) {
    return { authorized: false, error: "UNAUTHORIZED: Authentication token required" };
  }

  try {
    const { admin } = initializeAdmin();
    const decoded = await admin.auth().verifyIdToken(idToken);
    const email = decoded.email ? String(decoded.email).toLowerCase().trim() : "";
    const uid = decoded.uid;

    const isAuthorized =
      (decoded.email_verified === true && email && PLATFORM_OWNER_EMAILS.includes(email)) ||
      (uid && PLATFORM_OWNER_UIDS.includes(uid));

    if (!isAuthorized) {
      return { authorized: false, error: "FORBIDDEN: Platform Owner privilege required" };
    }

    return { authorized: true, email, uid };
  } catch (err: any) {
    const code = err?.code || "";
    if (code === "auth/id-token-expired") {
      return { authorized: false, error: "AUTH_TOKEN_EXPIRED: Session expired. Please re-authenticate." };
    }
    if (code === "auth/id-token-revoked") {
      return { authorized: false, error: "AUTH_TOKEN_REVOKED: Session has been revoked." };
    }
    return { authorized: false, error: `UNAUTHORIZED: Invalid token (${err?.message || "Verification failed"})` };
  }
}

/**
 * Inspects live document counts across subcollections of a business.
 * Strictly restricted to verified Platform Owners.
 */
export async function inspectBusinessSubcollectionsAction(
  businessId: string,
  idToken?: string
) {
  try {
    const auth = await verifyPlatformOwnerToken(idToken);
    if (!auth.authorized) {
      return { success: false, error: auth.error };
    }

    const { db } = initializeAdmin();
    const cleanId = String(businessId || "").trim();
    if (!cleanId) return { success: false, error: "Invalid business ID" };

    const bizDoc = await db.collection("businesses").doc(cleanId).get();
    if (!bizDoc.exists) {
      return { success: false, error: "Business document does not exist" };
    }

    const counts: Record<string, number> = {};
    const keySubcollections = [
      "products",
      "orders",
      "customers",
      "vendors",
      "cashbook",
      "leads",
      "tasks",
      "invoices",
      "users",
      "websites",
    ];

    for (const sub of keySubcollections) {
      const snap = await db
        .collection("businesses")
        .doc(cleanId)
        .collection(sub)
        .limit(250)
        .get();
      counts[sub] = snap.size;
    }

    return {
      success: true,
      businessId: cleanId,
      name: bizDoc.data()?.name || "Unnamed Business",
      status: bizDoc.data()?.status || "trial",
      counts,
    };
  } catch (err: any) {
    console.error("[inspectBusinessSubcollectionsAction] error:", err);
    return { success: false, error: err.message || "Failed to inspect business" };
  }
}

/**
 * Permanently deletes a business and all of its subcollections (Recursive Deep Clean).
 * Protected: Requires verified Platform Owner ID token. Client-supplied identity arguments are ignored.
 */
export async function purgeBusinessCompletelyAction(input: {
  businessId: string;
  idToken?: string;
  reason?: string;
  // Deprecated client inputs preserved for signature compatibility, strictly ignored for auth
  callerEmail?: string;
  callerUid?: string;
}) {
  try {
    const { businessId, idToken, reason } = input;
    const auth = await verifyPlatformOwnerToken(idToken);
    if (!auth.authorized) {
      return { success: false, error: auth.error };
    }

    const cleanId = String(businessId || "").trim();
    if (!cleanId) return { success: false, error: "Business ID is required" };

    const { db, admin } = initializeAdmin();
    const bizRef = db.collection("businesses").doc(cleanId);
    const bizSnap = await bizRef.get();

    if (!bizSnap.exists) {
      return { success: false, error: `Business "${cleanId}" not found in Firestore` };
    }

    const bizData = bizSnap.data();
    if (bizData?.status === "pro") {
      return {
        success: false,
        error: `SAFETY LOCK: Business "${bizData?.name || cleanId}" has an Active Pro license. Change status before purging.`,
      };
    }

    let totalDeletedDocs = 0;
    const deletedSubcollections: string[] = [];

    // 1. Delete all subcollections in batches
    for (const sub of KNOWN_BUSINESS_SUBCOLLECTIONS) {
      const subRef = bizRef.collection(sub);
      const docsSnap = await subRef.limit(500).get();

      if (!docsSnap.empty) {
        const batch = db.batch();
        for (const doc of docsSnap.docs) {
          batch.delete(doc.ref);
          totalDeletedDocs++;
        }
        await batch.commit();
        deletedSubcollections.push(sub);
      }
    }

    // 2. Remove associated staff users from /users collection (excluding platform owner)
    const associatedUsersSnap = await db
      .collection("users")
      .where("businessId", "==", cleanId)
      .limit(100)
      .get();

    if (!associatedUsersSnap.empty) {
      const userBatch = db.batch();
      for (const uDoc of associatedUsersSnap.docs) {
        const uEmail = uDoc.data()?.email?.toLowerCase();
        if (!PLATFORM_OWNER_EMAILS.includes(uEmail)) {
          userBatch.delete(uDoc.ref);
          totalDeletedDocs++;
        }
      }
      await userBatch.commit();
    }

    // 3. Delete parent business document
    await bizRef.delete();
    totalDeletedDocs++;

    // 4. Record audit log with verified caller identity
    await db.collection("system").doc("logs").collection("cleanup").add({
      action: "PURGE_BUSINESS_COMPLETELY",
      businessId: cleanId,
      businessName: bizData?.name || "Unnamed",
      deletedDocsCount: totalDeletedDocs,
      subcollectionsCleaned: deletedSubcollections,
      triggeredBy: auth.email || auth.uid || "platform_owner",
      reason: reason || "Manual owner purge",
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    revalidatePath("/owner/cleanup");
    revalidatePath("/owner");

    return {
      success: true,
      businessId: cleanId,
      name: bizData?.name || cleanId,
      totalDeletedDocs,
      deletedSubcollections,
    };
  } catch (err: any) {
    console.error("[purgeBusinessCompletelyAction] error:", err);
    return { success: false, error: err.message || "Failed to purge business" };
  }
}

/**
 * Batch purges all trial businesses that have been expired for more than X days.
 * Strictly restricted to verified Platform Owners.
 */
export async function batchPurgeStaleTenantsAction(input: {
  minDaysExpired: number;
  idToken?: string;
  callerEmail?: string;
  callerUid?: string;
}) {
  try {
    const { minDaysExpired = 60, idToken } = input;
    const auth = await verifyPlatformOwnerToken(idToken);
    if (!auth.authorized) {
      return { success: false, error: auth.error };
    }

    const { db } = initializeAdmin();
    const businessesSnap = await db.collection("businesses").get();
    const staleToPurge: Array<{ id: string; name: string; daysExpired: number }> = [];

    const now = new Date();
    for (const doc of businessesSnap.docs) {
      const data = doc.data();
      const status = String(data?.status || "").toLowerCase().trim();
      if (status === "pro" || status === "active") continue;

      const daysExpired = computeTenantInactivityDays(data, now);
      if (daysExpired >= minDaysExpired) {
        staleToPurge.push({
          id: doc.id,
          name: data?.name || doc.id,
          daysExpired,
        });
      }
    }

    if (staleToPurge.length === 0) {
      return {
        success: true,
        purgedCount: 0,
        message: `No trial businesses found expired for more than ${minDaysExpired} days.`,
      };
    }

    const purgedList: string[] = [];
    const errors: string[] = [];

    for (const biz of staleToPurge) {
      const result = await purgeBusinessCompletelyAction({
        businessId: biz.id,
        idToken,
        reason: `Auto batch purge: Expired ${biz.daysExpired} days ago (Threshold: ${minDaysExpired}d)`,
      });

      if (result.success) {
        purgedList.push(`${biz.name} (${biz.id})`);
      } else {
        errors.push(`${biz.id}: ${result.error}`);
      }
    }

    revalidatePath("/owner/cleanup");

    return {
      success: true,
      purgedCount: purgedList.length,
      purgedList,
      errors,
      message: `Successfully purged ${purgedList.length} stale businesses.`,
    };
  } catch (err: any) {
    console.error("[batchPurgeStaleTenantsAction] error:", err);
    return { success: false, error: err.message || "Failed to batch purge" };
  }
}

/**
 * Extends a tenant's trial by N days.
 * Strictly restricted to verified Platform Owners.
 */
export async function extendBusinessTrialAction(input: {
  businessId: string;
  additionalDays: number;
  idToken?: string;
  callerEmail?: string;
  callerUid?: string;
}) {
  try {
    const { businessId, additionalDays = 15, idToken } = input;
    const auth = await verifyPlatformOwnerToken(idToken);
    if (!auth.authorized) {
      return { success: false, error: auth.error };
    }

    const cleanId = String(businessId || "").trim();
    const { db, admin } = initializeAdmin();
    const bizRef = db.collection("businesses").doc(cleanId);
    const snap = await bizRef.get();

    if (!snap.exists) {
      return { success: false, error: "Business not found" };
    }

    const currentData = snap.data();
    const currentEnd =
      currentData?.trialEndDate?.toDate?.() ||
      (currentData?.trialEndDate ? new Date(currentData.trialEndDate) : new Date());

    const baseDate = currentEnd > new Date() ? currentEnd : new Date();
    const newEndDate = new Date(baseDate.getTime() + additionalDays * 24 * 60 * 60 * 1000);

    await bizRef.update({
      trialEndDate: admin.firestore.Timestamp.fromDate(newEndDate),
      status: "trial",
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    await mirrorToBranches(cleanId);

    revalidatePath("/owner/cleanup");
    revalidatePath("/owner");

    return {
      success: true,
      businessId: cleanId,
      newEndDate: newEndDate.toISOString(),
      message: `Trial for "${currentData?.name || cleanId}" extended by ${additionalDays} days.`,
    };
  } catch (err: any) {
    console.error("[extendBusinessTrialAction] error:", err);
    return { success: false, error: err.message || "Failed to extend trial" };
  }
}

/**
 * Updates the global deletion policy in Firestore.
 * Strictly restricted to verified Platform Owners.
 */
/** Reads the global retention policy; rules block every browser read of system/config/retention. */
export async function getGlobalRetentionPolicyAction(idToken?: string) {
  const auth = await verifyPlatformOwnerToken(idToken);
  if (!auth.authorized) return { success: false as const, error: auth.error };
  try {
    const { db } = initializeAdmin();
    const snap = await db.collection("system").doc("config").collection("retention").doc("policy").get();
    const data = snap.data();
    return { success: true as const, immediateHardDelete: data ? data.immediateHardDelete !== false : true };
  } catch (err: any) {
    return { success: false as const, error: err?.message || "Failed to read policy" };
  }
}

export async function updateGlobalRetentionPolicyAction(input: {
  immediateHardDelete: boolean;
  idToken?: string;
  callerEmail?: string;
  callerUid?: string;
}) {
  try {
    const { immediateHardDelete, idToken } = input;
    const auth = await verifyPlatformOwnerToken(idToken);
    if (!auth.authorized) {
      return { success: false, error: auth.error };
    }

    const { db, admin } = initializeAdmin();
    await db
      .collection("system")
      .doc("config")
      .collection("retention")
      .doc("policy")
      .set(
        {
          immediateHardDelete,
          softDeleteRetentionDays: immediateHardDelete ? 0 : 30,
          updatedBy: auth.email || auth.uid || "platform_owner",
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

    return {
      success: true,
      immediateHardDelete,
      message: immediateHardDelete
        ? "Global Policy set to Immediate Permanent Hard Delete."
        : "Global Policy set to Soft-Delete with Archive Protection.",
    };
  } catch (err: any) {
    console.error("[updateGlobalRetentionPolicyAction] error:", err);
    return { success: false, error: err.message || "Failed to update policy" };
  }
}

