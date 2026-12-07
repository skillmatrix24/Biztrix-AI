"use server";

import { initializeAdmin } from "@/firebase/admin";
import { authenticateMerchantServer } from "@/firebase/server-auth";
import { syncPublicBusinessProjection } from "@/lib/public-business";
import { FieldValue } from "firebase-admin/firestore";

export interface GeneralBusinessSettingsUpdates {
  name?: string;
  address?: string;
  phone?: string;
  email?: string;
  currency?: string;
  openingBalance?: number;
  openingBalanceDate?: string;
  bankDetails?: {
    accountName?: string;
    bankName?: string;
    accountNumber?: string;
    ifsc?: string;
  };
  logoUrl?: string;
  faviconUrl?: string;
}

/**
 * Server Action: Update General Business Settings and synchronize the sanitized public projection.
 * Authenticates caller via Firebase ID token and ensures owner or admin role.
 */
export async function saveGeneralBusinessSettingsAction(input: {
  idToken: string;
  businessId: string;
  updates: GeneralBusinessSettingsUpdates;
}): Promise<{
  success: boolean;
  message?: string;
}> {
  if (!input.idToken || !input.businessId) {
    return { success: false, message: "Missing required authentication or business identifier." };
  }

  const auth = await authenticateMerchantServer({
    idToken: input.idToken,
    requiredBusinessId: input.businessId,
    allowedRoles: ["owner", "admin"],
  });

  if (!auth.authenticated || !auth.context) {
    return { success: false, message: auth.error || "Unauthorized request." };
  }

  const { businessId } = auth.context;
  const { db } = initializeAdmin();

  const safeUpdates: Record<string, any> = {
    updatedAt: FieldValue.serverTimestamp(),
  };

  const { updates } = input;
  if (typeof updates.name === "string") safeUpdates.name = updates.name.trim();
  if (typeof updates.address === "string") safeUpdates.address = updates.address.trim();
  if (typeof updates.phone === "string") safeUpdates.phone = updates.phone.trim();
  if (typeof updates.email === "string") safeUpdates.email = updates.email.trim();
  if (typeof updates.currency === "string") safeUpdates.currency = updates.currency.trim();
  if (typeof updates.openingBalance === "number") safeUpdates.openingBalance = updates.openingBalance;
  if (typeof updates.openingBalanceDate === "string") safeUpdates.openingBalanceDate = updates.openingBalanceDate.trim();
  if (updates.bankDetails && typeof updates.bankDetails === "object") {
    safeUpdates.bankDetails = updates.bankDetails;
  }
  if (typeof updates.logoUrl === "string") safeUpdates.logoUrl = updates.logoUrl.trim();
  if (typeof updates.faviconUrl === "string") safeUpdates.faviconUrl = updates.faviconUrl.trim();

  try {
    await db.collection("businesses").doc(businessId).set(safeUpdates, { merge: true });

    // Synchronize sanitized public projection
    const syncRes = await syncPublicBusinessProjection(businessId);
    if (!syncRes.success) {
      console.warn("[saveGeneralBusinessSettingsAction] syncPublicBusinessProjection warning:", syncRes.error);
    }

    return {
      success: true,
      message: "General settings saved and public business projection synchronized.",
    };
  } catch (err: any) {
    console.error("[saveGeneralBusinessSettingsAction] Error saving settings:", err);
    return {
      success: false,
      message: err.message || "Failed to save settings.",
    };
  }
}

/**
 * Server Action: Explicitly trigger public projection sync for a business.
 */
export async function syncBusinessPublicProjectionAction(input: {
  idToken: string;
  businessId: string;
}): Promise<{
  success: boolean;
  message?: string;
}> {
  if (!input.idToken || !input.businessId) {
    return { success: false, message: "Missing required parameters." };
  }

  const auth = await authenticateMerchantServer({
    idToken: input.idToken,
    requiredBusinessId: input.businessId,
    allowedRoles: ["owner", "admin", "manager"],
  });

  if (!auth.authenticated || !auth.context) {
    return { success: false, message: auth.error || "Unauthorized" };
  }

  const syncRes = await syncPublicBusinessProjection(auth.context.businessId);
  return {
    success: syncRes.success,
    message: syncRes.success ? "Public projection synchronized." : syncRes.error,
  };
}
