"use server";

import crypto from "crypto";
import { initializeAdmin } from "@/firebase/admin";
import {
  COMPLIANCE_CONSTANTS,
  type ConsentVerificationLevel,
  isAffirmativeWhatsAppOptInText,
} from "@/lib/compliance-constants";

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
  manualAttestationConfirmed?: boolean;
  manualAttestationStatement?: string;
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
  verificationLevel?: ConsentVerificationLevel;
  digitallyVerified?: boolean;
  manualAttestationConfirmed?: boolean;
  manualAttestationStatement?: string;
  verifiedInboundDocId?: string;
  verifiedBusinessPhoneNumberId?: string;
  verifiedInboundReceivedAt?: string;
  createdAt: string;
}

export interface AuthenticatedInboundMessageInput {
  businessId: string;
  businessPhoneNumberId: string;
  wamId: string;
  fromPhone: string;
  text: string;
  messageType?: string;
  webhookSignatureVerified: boolean;
}

export interface AuthenticatedInboundMessageRecord {
  id: string;
  wamId: string;
  businessId: string;
  businessPhoneNumberId: string;
  fromPhone: string;
  fromLast10: string;
  text: string;
  messageType: string;
  webhookSignatureVerified: true;
  isOptInAffirmative: boolean;
  isOptOutKeyword: boolean;
  receivedAt: string;
}

/**
 * Deterministic, privacy-preserving Firestore document ID for an inbound WhatsApp message.
 * Hashing prevents leaking phone numbers embedded in Meta wamid strings and avoids '/' path issues.
 */
function buildInboundMessageDocId(wamId: string): string {
  const digest = crypto.createHash("sha256").update(wamId.trim(), "utf8").digest("hex").slice(0, 32);
  return `inmsg_${digest}`;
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
 * Server-only helper invoked by the Meta-HMAC-authenticated WhatsApp Webhook
 * to persist an authoritative, tenant-scoped inbound message record.
 * Client writes to `whatsappInboundMessages` are blocked by Firestore security rules.
 */
export async function recordAuthenticatedInboundWhatsAppMessage(
  input: AuthenticatedInboundMessageInput
): Promise<{
  success: boolean;
  code?: string;
  error?: string;
  docId?: string;
  isOptInAffirmative?: boolean;
}> {
  // Fail closed: never persist unverified webhook messages
  if (input?.webhookSignatureVerified !== true) {
    return {
      success: false,
      code: "WEBHOOK_SIGNATURE_NOT_VERIFIED",
      error: "Inbound message cannot be persisted without verified Meta POST HMAC signature.",
    };
  }

  const businessId = String(input.businessId || "").trim();
  const businessPhoneNumberId = String(input.businessPhoneNumberId || "").trim();
  const wamId = String(input.wamId || "").trim();
  const cleanPhone = String(input.fromPhone || "").replace(/\D/g, "");
  const fromLast10 = cleanPhone.slice(-10);

  if (!businessId || !businessPhoneNumberId || !wamId || !fromLast10) {
    return {
      success: false,
      code: "INVALID_INBOUND_MESSAGE_DATA",
      error: "Missing required tenant, WhatsApp phone_number_id, message ID, or sender phone.",
    };
  }

  const cleanText = String(input.text || "").trim();
  const normalizedUpper = cleanText.toUpperCase().trim();
  const isOptOutKeyword = (COMPLIANCE_CONSTANTS.OPT_OUT_KEYWORDS as readonly string[]).includes(normalizedUpper);
  const isOptInAffirmative = !isOptOutKeyword && isAffirmativeWhatsAppOptInText(cleanText);

  const { db } = initializeAdmin();
  const docId = buildInboundMessageDocId(wamId);
  const serverNow = new Date().toISOString();

  const record: AuthenticatedInboundMessageRecord = {
    id: docId,
    wamId,
    businessId,
    businessPhoneNumberId,
    fromPhone: cleanPhone,
    fromLast10,
    text: cleanText.slice(0, 500),
    messageType: String(input.messageType || "text").trim() || "text",
    webhookSignatureVerified: true,
    isOptInAffirmative,
    isOptOutKeyword,
    receivedAt: serverNow,
  };

  await db
    .collection("businesses")
    .doc(businessId)
    .collection("whatsappInboundMessages")
    .doc(docId)
    .set(record, { merge: false });

  return {
    success: true,
    docId,
    isOptInAffirmative,
  };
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
 * Step 3B.3.3 Authoritative Evidence Verification:
 * 1. A staff toggle or arbitrary reference string alone CANNOT grant marketing consent.
 * 2. Supported opt-in evidence sources:
 *    - 'inbound_optin_msg_id': Independently verified against authoritative, tenant-scoped,
 *      Meta-HMAC-authenticated inbound WhatsApp messages matching business account, customer phone,
 *      and explicit affirmative opt-in text.
 *    - 'paper_form_ref': Classified strictly as MANUALLY ATTESTED physical consent (not digitally
 *      verified). Requires an authorized tenant actor, non-sensitive slip reference, and explicit
 *      attestation declaration (`manualAttestationConfirmed === true`).
 * 3. Rejected opt-in evidence sources:
 *    - 'otp_verification_ref': Rejected (`OTP_VERIFICATION_NOT_SUPPORTED`) because no authoritative
 *      server-verified OTP consent mechanism exists. Client-supplied OTP claims are never accepted.
 *    - Any unrecognized evidence type: Rejected (`INVALID_EVIDENCE_TYPE`).
 * 4. Consent withdrawal (opt-out) requires NO evidence and always succeeds frictionlessly.
 * 5. Audit IDs are privacy-preserving (cr_${uuid}) without customer phone numbers or user IDs.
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
    if (!last10 || last10.length < 10) {
      return { success: false, error: "Valid 10-digit phone number is required.", code: "INVALID_PHONE" };
    }

    const isOptIn = Boolean(input.optIn);
    const serverNow = new Date().toISOString();
    const consentStatus = isOptIn ? "opted_in" : "opted_out";
    const actionType = isOptIn ? "granted" : "withdrawn";
    const textVersion = input.textVersion || COMPLIANCE_CONSTANTS.TERMS_VERSION;

    let verificationLevel: ConsentVerificationLevel = COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS.NONE;
    let digitallyVerified = false;
    let resolvedSource = input.source || "staff_opt_out";
    let refClean = "";
    let verifiedInboundMeta: {
      docId: string;
      businessPhoneNumberId: string;
      receivedAt: string;
    } | null = null;
    let attestationStatement: string | undefined = undefined;

    // Authoritative Server-Side Evidence Verification for Affirmative Opt-In
    if (isOptIn) {
      if (!input.evidenceType || !input.evidenceRef) {
        return {
          success: false,
          error:
            "Affirmative marketing consent requires verifiable evidence (an HMAC-verified inbound WhatsApp opt-in message ID or a manually attested physical consent form). Uncorroborated staff toggles cannot grant consent.",
          code: "CONSENT_EVIDENCE_REQUIRED",
        };
      }

      // Rule 2B: Reject otp_verification_ref — no authoritative server-verified OTP consent mechanism exists
      if (input.evidenceType === "otp_verification_ref") {
        return {
          success: false,
          error:
            "OTP-based marketing consent verification is not supported because no authoritative server-verified OTP mechanism exists for marketing opt-in. Client-supplied OTP claims are rejected.",
          code: "OTP_VERIFICATION_NOT_SUPPORTED",
        };
      }

      if (input.evidenceType !== "inbound_optin_msg_id" && input.evidenceType !== "paper_form_ref") {
        return {
          success: false,
          error: `Unsupported consent evidence type: ${String(input.evidenceType)}. Supported types: inbound_optin_msg_id (server-verified), paper_form_ref (manually attested).`,
          code: "INVALID_EVIDENCE_TYPE",
        };
      }

      refClean = String(input.evidenceRef || "").trim();

      if (input.evidenceType === "inbound_optin_msg_id") {
        // Rule 2A: Real server-side verification against authoritative tenant-scoped inbound messages
        if (refClean.length < 4 || refClean.length > 256 || /\s/.test(refClean)) {
          return {
            success: false,
            error: "Invalid inbound WhatsApp message ID format.",
            code: "INVALID_EVIDENCE_REF",
          };
        }

        const inboundColl = db
          .collection("businesses")
          .doc(input.businessId)
          .collection("whatsappInboundMessages");

        const expectedDocId = buildInboundMessageDocId(refClean);
        let msgDocSnap = await inboundColl.doc(expectedDocId).get();
        let msgRecord: any = msgDocSnap.exists ? msgDocSnap.data() : null;
        let matchedDocId: string = expectedDocId;

        if (!msgRecord) {
          const querySnap = await inboundColl.where("wamId", "==", refClean).limit(1).get();
          if (!querySnap.empty) {
            matchedDocId = querySnap.docs[0].id;
            msgRecord = querySnap.docs[0].data();
          }
        }

        // 1. Verify referenced message exists in this tenant's authoritative inbound records
        if (!msgRecord || msgRecord.businessId !== input.businessId || msgRecord.wamId !== refClean) {
          return {
            success: false,
            error:
              "Referenced inbound WhatsApp message ID was not found in this business's authenticated inbound message records.",
            code: "INBOUND_MSG_NOT_FOUND",
          };
        }

        // 2. Verify inbound webhook was authenticated using valid Meta POST HMAC
        if (msgRecord.webhookSignatureVerified !== true) {
          return {
            success: false,
            error:
              "Referenced inbound message was not authenticated via valid Meta POST HMAC signature.",
            code: "INBOUND_MSG_UNAUTHENTICATED",
          };
        }

        // 3. Verify message belongs to this business's configured WhatsApp Business Account phone_number_id
        const bizSnap = await db.collection("businesses").doc(input.businessId).get();
        const configuredPhoneId = String(bizSnap.exists ? bizSnap.data()?.whatsappApiConfig?.phoneId || "" : "").trim();
        const msgPhoneId = String(msgRecord.businessPhoneNumberId || "").trim();

        if (!configuredPhoneId || !msgPhoneId || msgPhoneId !== configuredPhoneId) {
          return {
            success: false,
            error:
              "Referenced inbound message does not match this business's configured WhatsApp phone number ID.",
            code: "INBOUND_MSG_ACCOUNT_MISMATCH",
          };
        }

        // 4. Verify message sender matches the customer's WhatsApp number
        const msgSenderLast10 = String(msgRecord.fromLast10 || msgRecord.fromPhone || "")
          .replace(/\D/g, "")
          .slice(-10);
        if (!msgSenderLast10 || msgSenderLast10 !== last10) {
          return {
            success: false,
            error:
              "Referenced inbound message sender phone number does not match the customer's WhatsApp number.",
            code: "INBOUND_MSG_SENDER_MISMATCH",
          };
        }

        // 5. Verify message contains an explicit affirmative opt-in action (and is not STOP/unrelated)
        const isAffirmative =
          msgRecord.isOptInAffirmative === true &&
          msgRecord.isOptOutKeyword !== true &&
          isAffirmativeWhatsAppOptInText(msgRecord.text);

        if (!isAffirmative) {
          return {
            success: false,
            error:
              "Referenced inbound WhatsApp message does not contain an explicit affirmative opt-in action.",
            code: "INBOUND_MSG_NOT_AFFIRMATIVE",
          };
        }

        verificationLevel = COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS.VERIFIED_INBOUND;
        digitallyVerified = true;
        resolvedSource = "whatsapp_inbound_verified";
        verifiedInboundMeta = {
          docId: matchedDocId,
          businessPhoneNumberId: msgPhoneId,
          receivedAt: String(msgRecord.receivedAt || serverNow),
        };
      } else if (input.evidenceType === "paper_form_ref") {
        // Rule 2C: Physical paper forms cannot be digitally verified; classify strictly as manually attested
        if (refClean.length < 4 || refClean.length > 64 || !/^[A-Za-z0-9._\-\/ ]+$/.test(refClean)) {
          return {
            success: false,
            error:
              "Invalid physical paper form reference format. Must be 4 to 64 non-sensitive characters (letters, digits, '.', '_', '-', '/').",
            code: "INVALID_EVIDENCE_REF",
          };
        }

        if (input.manualAttestationConfirmed !== true) {
          return {
            success: false,
            error:
              "Physical paper form consent requires an explicit actor attestation declaration confirming genuine signed customer permission was obtained. Paper references are never treated as digitally verified.",
            code: "MANUAL_ATTESTATION_REQUIRED",
          };
        }

        verificationLevel = COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS.MANUALLY_ATTESTED;
        digitallyVerified = false;
        resolvedSource = "paper_form_manual_attestation";
        attestationStatement = String(
          input.manualAttestationStatement?.trim() || COMPLIANCE_CONSTANTS.MANUAL_PAPER_ATTESTATION_STATEMENT
        ).slice(0, 300);
      }
    } else {
      // Opt-out / consent withdrawal: frictionless, requires no evidence
      verificationLevel = COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS.NONE;
      digitallyVerified = false;
      resolvedSource = input.source || "staff_opt_out";
    }

    const customerDocId = input.customerId || `c_${last10}`;
    const custRef = db.collection("businesses").doc(input.businessId).collection("customers").doc(customerDocId);

    const consentCustomerPayload: Record<string, any> = {
      whatsappOptIn: isOptIn,
      whatsappConsentStatus: consentStatus,
      whatsappConsentVerificationLevel: verificationLevel,
      whatsappConsentDigitallyVerified: digitallyVerified,
      whatsappConsentTimestamp: serverNow,
      whatsappConsentSource: resolvedSource,
      whatsappConsentTextVersion: textVersion,
      updatedAt: serverNow,
    };

    if (isOptIn) {
      consentCustomerPayload.whatsappConsentEvidenceType = input.evidenceType;
      consentCustomerPayload.whatsappConsentEvidenceRef = refClean;
      if (verificationLevel === COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS.MANUALLY_ATTESTED) {
        consentCustomerPayload.whatsappConsentAttestedByUid = caller.uid;
        consentCustomerPayload.whatsappConsentAttestedByEmail = caller.email;
        consentCustomerPayload.whatsappConsentAttestedByRole = access.role;
        consentCustomerPayload.whatsappConsentAttestationStatement = attestationStatement;
      }
      if (verifiedInboundMeta) {
        consentCustomerPayload.whatsappConsentVerifiedInboundDocId = verifiedInboundMeta.docId;
        consentCustomerPayload.whatsappConsentVerifiedPhoneNumberId = verifiedInboundMeta.businessPhoneNumberId;
      }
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
      source: resolvedSource,
      actorId: caller.uid,
      actorEmail: caller.email,
      actorRole: access.role,
      verificationLevel,
      digitallyVerified,
      createdAt: serverNow,
      ...(isOptIn
        ? {
            evidenceType: input.evidenceType,
            evidenceRef: refClean,
            ...(verificationLevel === COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS.MANUALLY_ATTESTED
              ? {
                  manualAttestationConfirmed: true,
                  manualAttestationStatement: attestationStatement,
                }
              : {}),
            ...(verifiedInboundMeta
              ? {
                  verifiedInboundDocId: verifiedInboundMeta.docId,
                  verifiedBusinessPhoneNumberId: verifiedInboundMeta.businessPhoneNumberId,
                  verifiedInboundReceivedAt: verifiedInboundMeta.receivedAt,
                }
              : {}),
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
        verificationLevel,
        digitallyVerified,
        source: resolvedSource,
        recordedAt: serverNow,
        auditId: auditRecord.id,
        evidenceType: isOptIn ? input.evidenceType : undefined,
        evidenceRef: isOptIn ? refClean : undefined,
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

  const optOutFields = {
    whatsappOptIn: false,
    whatsappConsentStatus: "opted_out",
    whatsappConsentVerificationLevel: COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS.NONE,
    whatsappConsentDigitallyVerified: false,
    whatsappConsentTimestamp: serverNow,
    whatsappConsentSource: "whatsapp_inbound_stop",
    whatsappConsentTextVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
    updatedAt: serverNow,
  };

  await custRef.set(optOutFields, { merge: true });

  // 2. Update globalContacts
  const contactRef = db.collection("businesses").doc(businessId).collection("globalContacts").doc(last10);
  await contactRef.set(
    {
      phone: last10,
      ...optOutFields,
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
    verificationLevel: COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS.NONE,
    digitallyVerified: false,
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
