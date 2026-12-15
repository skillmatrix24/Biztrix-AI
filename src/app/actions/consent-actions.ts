"use server";

import crypto from "crypto";
import { initializeAdmin } from "@/firebase/admin";
import { COMPLIANCE_CONSTANTS } from "@/lib/compliance-constants";

export type ConsentEvidenceType = "inbound_optin_msg_id" | "otp_verification_ref" | "paper_form_ref";

export interface TermsAcceptanceInput {
  idToken: string;
  termsAccepted: boolean;
  termsVersion?: string;
  privacyPolicyVersion?: string;
  source: "email_signup" | "google_signup" | "settings_upgrade" | "invite_acceptance";
}

export interface WhatsAppConsentInput {
  idToken: string;
  businessId: string;
  customerId: string;
  phone: string;
  optIn: boolean;
  source: string;
  textVersion?: string;
  evidenceType?: ConsentEvidenceType;
  evidenceRef?: string;
}

export interface ConsentAuditRecord {
  id: string;
  businessId?: string;
  targetId: string; // customerId or userId
  phone?: string;
  purpose: string;
  actionType: "granted" | "withdrawn" | "updated";
  status: "opted_in" | "opted_out" | "granted" | "withdrawn";
  policyVersion: string;
  source: string;
  actorId: string;
  actorEmail?: string;
  actorRole?: string;
  evidenceType?: ConsentEvidenceType;
  evidenceRef?: string;
  createdAt: string;
}

/**
 * Helper to authenticate caller token via Firebase Admin
 */
async function authenticateCaller(idToken: string) {
  if (!idToken || typeof idToken !== "string" || !idToken.trim()) {
    throw new Error("Missing authentication token.");
  }
  const { admin } = initializeAdmin();
  const decoded = await admin.auth().verifyIdToken(idToken);
  return {
    uid: decoded.uid,
    email: decoded.email || "",
    isPlatformOwner:
      decoded.email === "skillmatrix24@gmail.com" ||
      decoded.email === "gw7infra@gmail.com" ||
      decoded.uid === "sEM5J1HuMCW8RbBTbvnJ5EwaDYA2",
  };
}

/**
 * Verify tenant membership/admin status via Admin Firestore
 */
async function verifyTenantAccess(db: any, uid: string, isPlatformOwner: boolean, businessId: string, requireAdmin = false) {
  if (isPlatformOwner) return { isAllowed: true, role: "platform_owner" };
  if (!businessId) return { isAllowed: false, role: "none" };

  // Check business owner
  const bizSnap = await db.collection("businesses").doc(businessId).get();
  if (bizSnap.exists && bizSnap.data()?.ownerId === uid) {
    return { isAllowed: true, role: "owner" };
  }

  // Check user profile
  const userSnap = await db.collection("users").doc(uid).get();
  if (userSnap.exists) {
    const uData = userSnap.data();
    if (uData?.businessId === businessId) {
      const role = String(uData?.role || "Staff").toLowerCase();
      const isAdmin = ["admin", "manager", "owner"].includes(role);
      if (requireAdmin && !isAdmin) {
        return { isAllowed: false, role };
      }
      return { isAllowed: true, role };
    }
  }

  // Check business membership subcollection
  const memberSnap = await db.collection("businesses").doc(businessId).collection("users").doc(uid).get();
  if (memberSnap.exists) {
    const mData = memberSnap.data();
    const role = String(mData?.role || "Staff").toLowerCase();
    const isAdmin = ["admin", "manager", "owner"].includes(role);
    if (requireAdmin && !isAdmin) {
      return { isAllowed: false, role };
    }
    return { isAllowed: true, role };
  }

  return { isAllowed: false, role: "none" };
}

/**
 * Record Platform Terms & Conditions Acceptance and Privacy Notice Acknowledgement
 * Creates two distinct append-only audit events atomically with independent timestamps,
 * versions, and verified user identity.
 * Privacy Notice acknowledgement is strictly an informational notice and never grants marketing consent.
 */
export async function recordTermsAcceptanceAction(input: TermsAcceptanceInput) {
  try {
    if (!input.termsAccepted) {
      return {
        success: false,
        error: "Terms & Conditions acceptance is mandatory to create or access an account.",
        code: "TERMS_NOT_ACCEPTED",
      };
    }

    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const serverNow = new Date().toISOString();
    const termsVer = input.termsVersion || COMPLIANCE_CONSTANTS.TERMS_VERSION;
    const privacyVer = input.privacyPolicyVersion || COMPLIANCE_CONSTANTS.PRIVACY_POLICY_VERSION;

    const termsPayload = {
      termsAccepted: true,
      termsVersion: termsVer,
      privacyPolicyVersion: privacyVer,
      termsAcceptedAt: serverNow,
      termsAcceptedSource: input.source || "email_signup",
      privacyNoticeAcknowledgedAt: serverNow,
      privacyNoticeAcknowledgedSource: input.source || "email_signup",
      updatedAt: serverNow,
    };

    // Use non-PII audit record IDs
    const termsAuditId = `cr_${crypto.randomUUID()}`;
    const privacyAuditId = `cr_${crypto.randomUUID()}`;

    // Event 1: PLATFORM_TERMS acceptance event
    const termsAuditRecord: ConsentAuditRecord = {
      id: termsAuditId,
      targetId: caller.uid,
      purpose: COMPLIANCE_CONSTANTS.PURPOSES.PLATFORM_TERMS,
      actionType: "granted",
      status: "granted",
      policyVersion: termsVer,
      source: input.source,
      actorId: caller.uid,
      actorEmail: caller.email,
      createdAt: serverNow,
    };

    // Event 2: PRIVACY_NOTICE transparency acknowledgement event (distinct from marketing consent)
    const privacyAuditRecord: ConsentAuditRecord = {
      id: privacyAuditId,
      targetId: caller.uid,
      purpose: COMPLIANCE_CONSTANTS.PURPOSES.PRIVACY_NOTICE,
      actionType: "granted",
      status: "granted",
      policyVersion: privacyVer,
      source: input.source,
      actorId: caller.uid,
      actorEmail: caller.email,
      createdAt: serverNow,
    };

    // Atomic batch write ensuring all records succeed together
    const batch = db.batch();

    const userRef = db.collection("users").doc(caller.uid);
    batch.set(userRef, termsPayload, { merge: true });

    const termsAuditRef = db
      .collection("users")
      .doc(caller.uid)
      .collection("consentAudit")
      .doc(termsAuditId);
    batch.set(termsAuditRef, termsAuditRecord);

    const privacyAuditRef = db
      .collection("users")
      .doc(caller.uid)
      .collection("consentAudit")
      .doc(privacyAuditId);
    batch.set(privacyAuditRef, privacyAuditRecord);

    await batch.commit();

    return {
      success: true,
      data: {
        userId: caller.uid,
        termsVersion: termsVer,
        privacyPolicyVersion: privacyVer,
        acceptedAt: serverNow,
        termsAuditId,
        privacyAuditId,
      },
    };
  } catch (error: any) {
    console.error("recordTermsAcceptanceAction error:", error);
    return {
      success: false,
      error: error?.message || "Failed to record Terms acceptance.",
      code: "TERMS_RECORD_FAILED",
    };
  }
}

/**
 * Record or update Customer WhatsApp Marketing Consent (Tenant-scoped)
 *
 * Strict Compliance:
 * 1. A staff toggle alone CANNOT grant marketing consent under DPDP Act / TRAI rules.
 *    Affirmative opt-in requires verifiable evidence:
 *    - 'inbound_optin_msg_id' (inbound customer WhatsApp message)
 *    - 'otp_verification_ref' (OTP confirmation transaction)
 *    - 'paper_form_ref' (physical/signed customer form)
 * 2. Consent withdrawal (opt-out) requires NO evidence and must always succeed frictionlessly.
 * 3. Audit IDs must be privacy-preserving (cr_${uuid}) without leaking customer phone numbers.
 */
export async function recordWhatsAppConsentEventAction(input: WhatsAppConsentInput) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const access = await verifyTenantAccess(db, caller.uid, caller.isPlatformOwner, input.businessId, false);
    if (!access.isAllowed) {
      return {
        success: false,
        error: "Unauthorized: Caller does not have permissions for this business tenant.",
        code: "TENANT_ACCESS_DENIED",
      };
    }

    const cleanPhone = String(input.phone || "").replace(/\D/g, "");
    const last10 = cleanPhone.slice(-10);
    if (!last10) {
      return { success: false, error: "Valid 10-digit phone number is required.", code: "INVALID_PHONE" };
    }

    const isOptIn = Boolean(input.optIn);
    const serverNow = new Date().toISOString();
    const consentStatus = isOptIn ? "opted_in" : "opted_out";
    const actionType = isOptIn ? "granted" : "withdrawn";
    const textVersion = input.textVersion || COMPLIANCE_CONSTANTS.TERMS_VERSION;

    // Strict Evidence Verification for Affirmative Opt-In
    if (isOptIn) {
      if (!input.evidenceType || !input.evidenceRef) {
        return {
          success: false,
          error: "Affirmative marketing consent requires verified evidence (inbound message ID, OTP verification ref, or paper form ref). Uncorroborated staff toggles cannot grant consent under statutory compliance rules.",
          code: "CONSENT_EVIDENCE_REQUIRED",
        };
      }

      const supportedTypes: ConsentEvidenceType[] = [
        "inbound_optin_msg_id",
        "otp_verification_ref",
        "paper_form_ref",
      ];

      if (!supportedTypes.includes(input.evidenceType)) {
        return {
          success: false,
          error: `Unsupported consent evidence type: ${input.evidenceType}. Supported types: inbound_optin_msg_id, otp_verification_ref, paper_form_ref.`,
          code: "INVALID_EVIDENCE_TYPE",
        };
      }

      const refClean = String(input.evidenceRef || "").trim();
      if (refClean.length < 4) {
        return {
          success: false,
          error: `Invalid evidence reference format for ${input.evidenceType}. Reference must be at least 4 characters.`,
          code: "INVALID_EVIDENCE_REF",
        };
      }
    }

    const customerDocId = input.customerId || `c_${last10}`;
    const custRef = db.collection("businesses").doc(input.businessId).collection("customers").doc(customerDocId);

    const consentCustomerPayload: Record<string, any> = {
      whatsappOptIn: isOptIn,
      whatsappConsentStatus: consentStatus,
      whatsappConsentTimestamp: serverNow,
      whatsappConsentSource: input.source || (isOptIn ? "verified_evidence" : "staff_opt_out"),
      whatsappConsentTextVersion: textVersion,
      updatedAt: serverNow,
    };

    if (isOptIn) {
      consentCustomerPayload.whatsappConsentEvidenceType = input.evidenceType;
      consentCustomerPayload.whatsappConsentEvidenceRef = input.evidenceRef?.trim();
    }

    // Update customer doc
    await custRef.set(consentCustomerPayload, { merge: true });

    // Update globalContacts
    const contactRef = db.collection("businesses").doc(input.businessId).collection("globalContacts").doc(last10);
    await contactRef.set(
      {
        phone: last10,
        ...consentCustomerPayload,
      },
      { merge: true }
    );

    // Privacy-preserving non-PII audit record ID
    const auditRecordId = `cr_${crypto.randomUUID()}`;

    // Append-only audit record in businesses/{businessId}/consentRecords
    const auditRecord: ConsentAuditRecord = {
      id: auditRecordId,
      businessId: input.businessId,
      targetId: customerDocId,
      phone: last10,
      purpose: COMPLIANCE_CONSTANTS.PURPOSES.WHATSAPP_MARKETING,
      actionType,
      status: consentStatus,
      policyVersion: textVersion,
      source: input.source || (isOptIn ? "verified_evidence" : "staff_opt_out"),
      actorId: caller.uid,
      actorEmail: caller.email,
      actorRole: access.role,
      createdAt: serverNow,
      ...(isOptIn
        ? {
            evidenceType: input.evidenceType,
            evidenceRef: input.evidenceRef?.trim(),
          }
        : {}),
    };

    await db
      .collection("businesses")
      .doc(input.businessId)
      .collection("consentRecords")
      .doc(auditRecord.id)
      .set(auditRecord);

    return {
      success: true,
      data: {
        customerId: customerDocId,
        phone: last10,
        whatsappOptIn: isOptIn,
        whatsappConsentStatus: consentStatus,
        recordedAt: serverNow,
        auditId: auditRecord.id,
        evidenceType: isOptIn ? input.evidenceType : undefined,
        evidenceRef: isOptIn ? input.evidenceRef?.trim() : undefined,
      },
    };
  } catch (error: any) {
    console.error("recordWhatsAppConsentEventAction error:", error);
    return {
      success: false,
      error: error?.message || "Failed to record WhatsApp marketing consent.",
      code: "CONSENT_RECORD_FAILED",
    };
  }
}

/**
 * Server-only helper invoked by WhatsApp Webhook to process inbound STOP / opt-out
 * Generates privacy-preserving non-PII audit IDs (cr_${uuid})
 */
export async function recordInboundWhatsAppStop(businessId: string, fromPhone: string) {
  if (!businessId || !fromPhone) {
    return { success: false, error: "Missing businessId or phone" };
  }

  const { db } = initializeAdmin();
  const cleanPhone = String(fromPhone).replace(/\D/g, "");
  const last10 = cleanPhone.slice(-10);
  const serverNow = new Date().toISOString();

  // 1. Update customer doc
  const customerDocId = `c_${last10}`;
  const custRef = db.collection("businesses").doc(businessId).collection("customers").doc(customerDocId);
  const custSnap = await custRef.get();

  const wasAlreadyOptedOut = custSnap.exists && custSnap.data()?.whatsappOptIn === false;

  await custRef.set(
    {
      whatsappOptIn: false,
      whatsappConsentStatus: "opted_out",
      whatsappConsentTimestamp: serverNow,
      whatsappConsentSource: "whatsapp_inbound_stop",
      whatsappConsentTextVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
      updatedAt: serverNow,
    },
    { merge: true }
  );

  // 2. Update globalContacts
  const contactRef = db.collection("businesses").doc(businessId).collection("globalContacts").doc(last10);
  await contactRef.set(
    {
      phone: last10,
      whatsappOptIn: false,
      whatsappConsentStatus: "opted_out",
      whatsappConsentTimestamp: serverNow,
      whatsappConsentSource: "whatsapp_inbound_stop",
      whatsappConsentTextVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
      updatedAt: serverNow,
    },
    { merge: true }
  );

  // 3. Privacy-preserving non-PII audit record ID
  const auditRecordId = `cr_${crypto.randomUUID()}`;

  // Append-only audit record
  const auditRecord: ConsentAuditRecord = {
    id: auditRecordId,
    businessId,
    targetId: customerDocId,
    phone: last10,
    purpose: COMPLIANCE_CONSTANTS.PURPOSES.WHATSAPP_MARKETING,
    actionType: "withdrawn",
    status: "opted_out",
    policyVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
    source: "whatsapp_inbound_stop",
    actorId: "customer_inbound_webhook",
    actorRole: "customer",
    createdAt: serverNow,
  };

  await db
    .collection("businesses")
    .doc(businessId)
    .collection("consentRecords")
    .doc(auditRecord.id)
    .set(auditRecord);

  return {
    success: true,
    wasAlreadyOptedOut,
    auditId: auditRecord.id,
    phone: last10,
  };
}

/**
 * Fetch tenant consent audit trail (Protected to Business Admins & Platform Owner)
 */
export async function getConsentAuditHistoryAction(input: {
  idToken: string;
  businessId: string;
  customerId?: string;
  limit?: number;
}) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const access = await verifyTenantAccess(db, caller.uid, caller.isPlatformOwner, input.businessId, true);
    if (!access.isAllowed) {
      return {
        success: false,
        error: "Unauthorized: Only workspace admins can view consent audit history.",
        code: "UNAUTHORIZED_ADMIN_ONLY",
      };
    }

    let queryRef = db
      .collection("businesses")
      .doc(input.businessId)
      .collection("consentRecords")
      .orderBy("createdAt", "desc");

    if (input.customerId) {
      queryRef = queryRef.where("targetId", "==", input.customerId);
    }

    const maxLimit = Math.min(input.limit || 50, 100);
    const snap = await queryRef.limit(maxLimit).get();

    const records = snap.docs.map((docSnap: any) => ({
      id: docSnap.id,
      ...docSnap.data(),
    }));

    return {
      success: true,
      records,
      count: records.length,
    };
  } catch (error: any) {
    console.error("getConsentAuditHistoryAction error:", error);
    return {
      success: false,
      error: error?.message || "Failed to retrieve consent audit records.",
      code: "QUERY_FAILED",
    };
  }
}
