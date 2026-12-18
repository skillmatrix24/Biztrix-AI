import crypto from "crypto";
import { initializeAdmin } from "@/firebase/admin";
import { COMPLIANCE_CONSTANTS, isAffirmativeWhatsAppOptInText } from "@/lib/compliance-constants";
import type { ConsentAuditRecord } from "@/app/actions/consent-actions";

/**
 * Server-only WhatsApp inbound helpers. Deliberately NOT a 'use server' module:
 * these trust webhook-verified input, so they must never be callable from the browser.
 */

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
export function buildInboundMessageDocId(wamId: string): string {
  const digest = crypto.createHash("sha256").update(wamId.trim(), "utf8").digest("hex").slice(0, 32);
  return `inmsg_${digest}`;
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
 * Validates Meta WhatsApp Webhook POST HMAC-SHA256 signature (X-Hub-Signature-256).
 * Fails closed if the secret is unconfigured, if signature header is missing,
 * malformed, or if timing-safe digest comparison fails.
 */
export function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  appSecret: string | undefined
): { isValid: boolean; status?: number; error?: string } {
  // Fail closed: Webhook secret must be present in environment
  if (!appSecret || !appSecret.trim()) {
    return {
      isValid: false,
      status: 403,
      error: 'WHATSAPP_APP_SECRET is not configured on server',
    };
  }

  // Reject missing signature
  if (!signatureHeader || !signatureHeader.trim()) {
    return {
      isValid: false,
      status: 401,
      error: 'Missing X-Hub-Signature-256 header',
    };
  }

  // Check prefix format sha256=
  if (!signatureHeader.startsWith('sha256=')) {
    return {
      isValid: false,
      status: 401,
      error: 'Malformed signature header: missing sha256= prefix',
    };
  }

  const signatureHex = signatureHeader.slice(7).trim();
  // Digest must be 64 hexadecimal characters
  if (!/^[0-9a-fA-F]{64}$/.test(signatureHex)) {
    return {
      isValid: false,
      status: 401,
      error: 'Invalid signature digest format: expected 64 hex characters',
    };
  }

  const expectedHex = crypto
    .createHmac('sha256', appSecret.trim())
    .update(rawBody, 'utf8')
    .digest('hex');

  const sigBuffer = Buffer.from(signatureHex.toLowerCase(), 'hex');
  const expectedBuffer = Buffer.from(expectedHex.toLowerCase(), 'hex');

  if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
    return {
      isValid: false,
      status: 401,
      error: 'Invalid webhook signature',
    };
  }

  return { isValid: true };
}
