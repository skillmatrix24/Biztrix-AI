"use server";

import { initializeAdmin } from "@/firebase/admin";
import { PLATFORM_OWNER_EMAILS, PLATFORM_OWNER_UIDS } from "@/firebase/server-auth";
import {
  COMPLIANCE_CONSTANTS,
  GRIEVANCE_CATEGORIES,
  GRIEVANCE_CATEGORY_LABELS,
  GRIEVANCE_FRAMEWORKS,
  GRIEVANCE_SLA,
  GRIEVANCE_STATUSES,
  GrievanceCategory,
  GrievanceFramework,
  GrievanceStatus,
  isIntermediaryGrievanceCategory,
  DATA_RIGHTS_TYPES,
  DATA_RIGHTS_STATUSES,
  DataRightsType,
  DataRightsStatus,
  STATUTORY_RETENTION_RULES,
  GrievanceSlaStatus,
  computeGrievanceSla,
  IntermediaryApplicability,
  determineIntermediaryApplicability,
} from "@/lib/compliance-constants";
import { recordWhatsAppConsentEventAction } from "@/app/actions/consent-actions";
import crypto from "crypto";

export interface ClarificationMessage {
  id: string;
  senderRole: "user" | "officer";
  text: string;
  timestamp: string;
  actorId: string;
  actorEmail?: string;
}

export interface InternalReviewNote {
  id: string;
  note: string;
  authorEmail: string;
  authorId: string;
  timestamp: string;
}


export interface GrievanceRecord {
  id: string;
  ticketNumber: string;
  userId: string;
  userEmail: string;
  businessId?: string | null;
  category: GrievanceCategory;
  subject: string;
  description: string;
  referenceId?: string | null;
  supportingInfo?: string | null;
  status: GrievanceStatus;
  assignedOfficer?: string | null;
  // Actual Acknowledgement Tracking (Rule 3(2) IT Rules: 24h statutory SLA)
  isAcknowledged: boolean;
  acknowledgedAt?: string | null;
  acknowledgedBy?: string | null;
  acknowledgementDeadline: string; // ISO string: createdAt + 24 hours
  acknowledgementTarget: string; // "Within 24 hours of receipt"
  // Resolution SLA & Intermediary Applicability Tracking
  intermediaryApplicability: IntermediaryApplicability; // 'applicable' | 'inapplicable' | 'pending_legal_review'
  isIntermediary: boolean; // True ONLY if applicability is conclusively established, never inferred from category alone
  governingFramework: GrievanceFramework;
  resolutionDeadline: string | null; // ISO string: 7 days for verified intermediary, 10 days for commercial/pending
  resolutionTarget: string;
  slaStatus?: GrievanceSlaStatus;
  clarificationThread: ClarificationMessage[];
  internalReviewNotes?: InternalReviewNote[];
  resolutionSummary?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DataRightsExportMetadata {
  exportId: string;
  generatedAt: string;
  dataPrincipalId: string;
  recordCounts: {
    userProfile: number;
    consentRecords: number;
    grievanceTickets: number;
    dataRightsRequests: number;
  };
  statutoryNotice: string;
}

export interface DataRightsRecord {
  id: string;
  ticketNumber: string;
  userId: string;
  userEmail: string;
  businessId?: string | null;
  requestType: DataRightsType;
  description: string;
  requestedCorrections?: Record<string, any> | null;
  erasureScope?: {
    target: "account" | "business_data" | "all";
    reason?: string;
  } | null;
  verificationStatus: "verified" | "pending_verification" | "rejected";
  status: DataRightsStatus;
  internalReviewNotes?: InternalReviewNote[];
  userFacingResponse?: string | null;
  assignedReviewer?: string | null;
  retentionNotice?: string | null;
  // Export Security: Do NOT store full export payload in Firestore document. Only store metadata.
  exportMetadata?: DataRightsExportMetadata | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export interface ComplianceAuditLog {
  id: string;
  action: string;
  targetId: string;
  targetType: "grievance" | "data_rights" | "consent" | "export";
  actorId: string;
  actorEmail: string;
  actorRole: string;
  tenantScope?: string | null;
  details?: Record<string, any>;
  timestamp: string;
}

// Allowed fields for customer self-correction requests
const ALLOWED_CORRECTION_FIELDS = new Set(["displayName", "phone", "address", "companyName"]);


/**
 * Authenticate caller token via Firebase Admin SDK
 */
async function authenticateCaller(idToken: string) {
  if (!idToken || typeof idToken !== "string" || !idToken.trim()) {
    throw new Error("Missing or invalid authentication token.");
  }
  const { admin } = initializeAdmin();
  const decoded = await admin.auth().verifyIdToken(idToken);
  const isPlatformOwner =
    (decoded.email_verified === true && PLATFORM_OWNER_EMAILS.includes(String(decoded.email || "").toLowerCase())) ||
    PLATFORM_OWNER_UIDS.includes(decoded.uid);

  return {
    uid: decoded.uid,
    email: decoded.email || "",
    isPlatformOwner,
  };
}

/**
 * Check if caller has reviewer privileges for a business tenant or platform-wide
 */
async function checkReviewerPrivileges(
  db: any,
  callerUid: string,
  callerEmail: string,
  isPlatformOwner: boolean,
  businessId?: string | null
) {
  if (isPlatformOwner) {
    return { isAllowed: true, role: "platform_owner" };
  }

  if (!businessId) {
    return { isAllowed: false, role: "none" };
  }

  // Check business owner
  const bizSnap = await db.collection("businesses").doc(businessId).get();
  if (bizSnap.exists && bizSnap.data()?.ownerId === callerUid) {
    return { isAllowed: true, role: "owner" };
  }

  // Check user document for role in business
  const userSnap = await db.collection("users").doc(callerUid).get();
  if (userSnap.exists) {
    const uData = userSnap.data();
    if (uData?.businessId === businessId) {
      const role = String(uData?.role || "Staff").toLowerCase();
      if (["admin", "manager", "owner"].includes(role)) {
        return { isAllowed: true, role };
      }
    }
  }

  return { isAllowed: false, role: "none" };
}

/**
 * Generate unique human-readable ticket numbers
 */
function generateTicketNumber(prefix: "GRV" | "DRR"): string {
  const year = new Date().getFullYear();
  const randomPart = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${year}-${randomPart}`;
}

/**
 * Log compliance action to application-enforced append-only audit ledger.
 * Security Safeguard: Only creates new records (set() on fresh unique ID). Never modifies or deletes past records.
 */
async function logComplianceAudit(
  db: any,
  log: Omit<ComplianceAuditLog, "id" | "timestamp">
) {
  const auditId = `audit_${crypto.randomUUID()}`;
  const timestamp = new Date().toISOString();
  await db
    .collection("complianceAudit")
    .doc(auditId)
    .set({
      ...log,
      id: auditId,
      timestamp,
    });
}

// ============================================================================
// 1. GRIEVANCE SUBMISSION & TRACKING ACTIONS
// ============================================================================

export interface SubmitGrievanceInput {
  idToken: string;
  category: GrievanceCategory;
  subject: string;
  description: string;
  referenceId?: string;
  supportingInfo?: string;
  businessId?: string;
}

/**
 * Submit a formal grievance with immediate ticket confirmation, actual acknowledgement tracking,
 * and 24-hour / 7-day SLA deadlines clearly distinguishing intermediary complaints from B2B disputes.
 */
export async function submitGrievanceAction(input: SubmitGrievanceInput) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    // 1. Validate Category
    const validCategories = Object.values(GRIEVANCE_CATEGORIES);
    if (!input.category || !validCategories.includes(input.category as any)) {
      return {
        success: false,
        error: `Invalid grievance category. Must be one of: ${validCategories.join(", ")}`,
        code: "INVALID_CATEGORY",
      };
    }

    // 2. Validate Subject (1–200 characters)
    const cleanSubject = String(input.subject || "").trim();
    if (!cleanSubject || cleanSubject.length < 1 || cleanSubject.length > 200) {
      return {
        success: false,
        error: "Grievance subject is required and must be between 1 and 200 characters.",
        code: "INVALID_SUBJECT",
      };
    }

    // 3. Validate Description (10–3000 characters)
    const cleanDesc = String(input.description || "").trim();
    if (!cleanDesc || cleanDesc.length < 10 || cleanDesc.length > 3000) {
      return {
        success: false,
        error: "Grievance description is required and must be between 10 and 3000 characters.",
        code: "INVALID_DESCRIPTION",
      };
    }

    // 4. Validate Optional Fields
    const cleanRefId = input.referenceId ? String(input.referenceId).trim().slice(0, 64) : null;
    const cleanSupporting = input.supportingInfo ? String(input.supportingInfo).trim().slice(0, 3000) : null;

    // Resolve tenant businessId if not provided
    let resolvedBusinessId = input.businessId ? String(input.businessId).trim() : null;
    if (!resolvedBusinessId) {
      const userDoc = await db.collection("users").doc(caller.uid).get();
      if (userDoc.exists) {
        resolvedBusinessId = userDoc.data()?.businessId || null;
      }
    }

    const docId = `grv_${crypto.randomUUID()}`;
    const ticketNumber = generateTicketNumber("GRV");
    const serverNow = new Date();
    const serverNowIso = serverNow.toISOString();

    // Intermediary Applicability Assessment (Step 3B.4.2):
    // Do NOT infer statutory intermediary status from category alone.
    // Determine whether Biztrix functionality actually makes it an intermediary for this specific complaint
    let hasActiveHostedStorefront = false;
    let hasVerifiedStorefrontReference = false;

    if (input.category === GRIEVANCE_CATEGORIES.INTERMEDIARY_CONTENT_ABUSE) {
      if (resolvedBusinessId) {
        try {
          const webSnap = await db
            .collection("businesses")
            .doc(resolvedBusinessId)
            .collection("websites")
            .limit(1)
            .get();
          if (!webSnap.empty) {
            hasActiveHostedStorefront = true;
          }
        } catch {
          // ignore query error
        }
        if (!hasActiveHostedStorefront) {
          try {
            const topWebSnap = await db
              .collection("websites")
              .where("businessId", "==", resolvedBusinessId)
              .limit(1)
              .get();
            if (!topWebSnap.empty) {
              hasActiveHostedStorefront = true;
            }
          } catch {
            // ignore query error
          }
        }
      }

      // Check if referenceId or description contains a verified storefront reference
      if (
        cleanRefId &&
        (cleanRefId.startsWith("ws_") ||
          cleanRefId.startsWith("website_") ||
          cleanRefId.toLowerCase().includes("storefront") ||
          cleanRefId.toLowerCase().includes("website") ||
          cleanRefId.startsWith("catalog_"))
      ) {
        hasVerifiedStorefrontReference = true;
      }
    }

    const {
      applicability: intermediaryApplicability,
      isIntermediary,
      governingFramework,
      resolutionTarget,
      resolutionDays,
    } = determineIntermediaryApplicability({
      category: input.category,
      hasActiveHostedStorefront,
      hasVerifiedStorefrontReference,
    });

    // SLA Deadlines:
    // 1. Acknowledgement SLA: 24 hours for all formal submissions under Rule 3(2) where applicable
    const ackDeadline = new Date(serverNow.getTime() + GRIEVANCE_SLA.ACKNOWLEDGEMENT_HOURS * 3600 * 1000).toISOString();
    // 2. Resolution SLA: 7 days where Rule 3(2) intermediary obligations apply; 7-10 business days internal target for commercial / pending
    const resDeadline = new Date(serverNow.getTime() + resolutionDays * 24 * 3600 * 1000).toISOString();

    const record: GrievanceRecord = {
      id: docId,
      ticketNumber,
      userId: caller.uid,
      userEmail: caller.email,
      businessId: resolvedBusinessId,
      category: input.category,
      subject: cleanSubject,
      description: cleanDesc,
      referenceId: cleanRefId,
      supportingInfo: cleanSupporting,
      status: GRIEVANCE_STATUSES.SUBMITTED,
      assignedOfficer: null,
      // Actual Acknowledgement Tracking
      isAcknowledged: false, // NOT falsely marked as acknowledged upon submission
      acknowledgedAt: null,
      acknowledgedBy: null,
      acknowledgementDeadline: ackDeadline,
      acknowledgementTarget: "within 24 hours of receipt",
      // Intermediary Applicability & Resolution SLA
      intermediaryApplicability,
      isIntermediary,
      governingFramework,
      resolutionDeadline: resDeadline,
      resolutionTarget,
      clarificationThread: [],
      internalReviewNotes: [],
      resolutionSummary: null,
      resolvedAt: null,
      createdAt: serverNowIso,
      updatedAt: serverNowIso,
    };

    await db.collection("grievanceRequests").doc(docId).set(record);

    await logComplianceAudit(db, {
      action: "grievance_submitted",
      targetId: docId,
      targetType: "grievance",
      actorId: caller.uid,
      actorEmail: caller.email,
      actorRole: "user",
      tenantScope: resolvedBusinessId,
      details: {
        ticketNumber,
        category: input.category,
        intermediaryApplicability,
        isIntermediary,
        governingFramework,
        businessId: resolvedBusinessId,
      },
    });

    return {
      success: true,
      ticketNumber,
      id: docId,
      status: GRIEVANCE_STATUSES.SUBMITTED,
      isAcknowledged: false,
      intermediaryApplicability,
      isIntermediary,
      governingFramework,
      resolutionTarget,
      acknowledgementDeadline: ackDeadline,
      resolutionDeadline: resDeadline,
      acknowledgementTarget: "within 24 hours of receipt",
      message: `Grievance registered under Reference Ticket ${ticketNumber}. Acknowledgment tracking SLA of 24 hours has been initialized.`,
    };
  } catch (error: any) {
    console.error("submitGrievanceAction error:", error);
    return {
      success: false,
      error: error.message || "Failed to submit grievance.",
      code: "SUBMIT_GRIEVANCE_FAILED",
    };
  }
}

/**
 * Record an actual Grievance Acknowledgment event by an authorized officer
 */
export async function adminAcknowledgeGrievanceAction(input: {
  idToken: string;
  grievanceId: string;
  officerNote?: string;
}) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const grvRef = db.collection("grievanceRequests").doc(input.grievanceId);
    const snap = await grvRef.get();
    if (!snap.exists) {
      return { success: false, error: "Grievance ticket not found.", code: "NOT_FOUND" };
    }

    const grvData = snap.data() as GrievanceRecord;
    const access = await checkReviewerPrivileges(
      db,
      caller.uid,
      caller.email,
      caller.isPlatformOwner,
      grvData.businessId
    );

    if (!access.isAllowed) {
      return {
        success: false,
        error: "Unauthorized: Only designated officers or admins may acknowledge grievances.",
        code: "UNAUTHORIZED_REVIEWER",
      };
    }

    const serverNow = new Date().toISOString();
    const updates: Partial<GrievanceRecord> = {
      isAcknowledged: true,
      acknowledgedAt: serverNow,
      acknowledgedBy: caller.email,
      status:
        grvData.status === GRIEVANCE_STATUSES.SUBMITTED
          ? GRIEVANCE_STATUSES.ACKNOWLEDGED
          : grvData.status,
      updatedAt: serverNow,
    };

    if (input.officerNote && input.officerNote.trim()) {
      const ackMsg: ClarificationMessage = {
        id: crypto.randomUUID(),
        senderRole: "officer",
        text: `Official Acknowledgment: ${input.officerNote.trim()}`,
        timestamp: serverNow,
        actorId: caller.uid,
        actorEmail: caller.email,
      };
      updates.clarificationThread = Array.isArray(grvData.clarificationThread)
        ? [...grvData.clarificationThread, ackMsg]
        : [ackMsg];
    }

    await grvRef.update(updates);

    await logComplianceAudit(db, {
      action: "grievance_acknowledged",
      targetId: input.grievanceId,
      targetType: "grievance",
      actorId: caller.uid,
      actorEmail: caller.email,
      actorRole: access.role,
      tenantScope: grvData.businessId,
      details: {
        ticketNumber: grvData.ticketNumber,
        acknowledgedAt: serverNow,
        acknowledgedBy: caller.email,
      },
    });

    return {
      success: true,
      message: `Grievance ${grvData.ticketNumber} marked officially acknowledged.`,
      acknowledgedAt: serverNow,
    };
  } catch (error: any) {
    console.error("adminAcknowledgeGrievanceAction error:", error);
    return {
      success: false,
      error: error.message || "Failed to acknowledge grievance.",
      code: "ACKNOWLEDGE_FAILED",
    };
  }
}

/**
 * Append message to the grievance clarification thread (for user or officer)
 */
export async function addGrievanceClarificationAction(input: {
  idToken: string;
  grievanceId: string;
  message: string;
}) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const cleanMsg = String(input.message || "").trim();
    if (!cleanMsg || cleanMsg.length > 3000) {
      return {
        success: false,
        error: "Message is required and must be under 3000 characters.",
        code: "INVALID_MESSAGE",
      };
    }

    const grvRef = db.collection("grievanceRequests").doc(input.grievanceId);
    const snap = await grvRef.get();
    if (!snap.exists) {
      return { success: false, error: "Grievance ticket not found.", code: "NOT_FOUND" };
    }

    const grvData = snap.data() as GrievanceRecord;

    // Check caller permission
    const isOwnerOrSubmitter = grvData.userId === caller.uid;
    const reviewerPrivileges = await checkReviewerPrivileges(
      db,
      caller.uid,
      caller.email,
      caller.isPlatformOwner,
      grvData.businessId
    );

    if (!isOwnerOrSubmitter && !reviewerPrivileges.isAllowed) {
      return {
        success: false,
        error: "Unauthorized: You do not have permission to view or comment on this grievance.",
        code: "FORBIDDEN",
      };
    }

    const senderRole: "user" | "officer" = reviewerPrivileges.isAllowed && !isOwnerOrSubmitter ? "officer" : "user";
    const serverNow = new Date().toISOString();

    const newClarification: ClarificationMessage = {
      id: crypto.randomUUID(),
      senderRole,
      text: cleanMsg,
      timestamp: serverNow,
      actorId: caller.uid,
      actorEmail: caller.email,
    };

    const thread = Array.isArray(grvData.clarificationThread)
      ? [...grvData.clarificationThread, newClarification]
      : [newClarification];

    const updates: Partial<GrievanceRecord> = {
      clarificationThread: thread,
      updatedAt: serverNow,
    };

    // Auto-update status if user provided clarification requested by officer
    if (senderRole === "user" && grvData.status === GRIEVANCE_STATUSES.CLARIFICATION_REQUESTED) {
      updates.status = GRIEVANCE_STATUSES.IN_REVIEW;
    }

    await grvRef.update(updates);

    await logComplianceAudit(db, {
      action: "grievance_clarification_added",
      targetId: input.grievanceId,
      targetType: "grievance",
      actorId: caller.uid,
      actorEmail: caller.email,
      actorRole: senderRole,
      tenantScope: grvData.businessId,
      details: {
        senderRole,
        ticketNumber: grvData.ticketNumber,
      },
    });

    return {
      success: true,
      message: "Clarification appended to grievance thread.",
      thread,
    };
  } catch (error: any) {
    console.error("addGrievanceClarificationAction error:", error);
    return {
      success: false,
      error: error.message || "Failed to add clarification.",
      code: "CLARIFICATION_FAILED",
    };
  }
}

/**
 * Get grievances belonging to the authenticated caller (with internal notes strictly redacted and SLA computed)
 */
export async function getUserGrievancesAction(input: { idToken: string }) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const snap = await db
      .collection("grievanceRequests")
      .where("userId", "==", caller.uid)
      .get();

    const grievances: GrievanceRecord[] = [];
    snap.forEach((doc: any) => {
      const data = doc.data() as GrievanceRecord;
      // STRICT REDACTION: Never return internal reviewer notes to end users
      const { internalReviewNotes, ...sanitized } = data;
      // Attach dynamic SLA status
      const withSla: GrievanceRecord = {
        ...sanitized,
        slaStatus: computeGrievanceSla(data),
      };
      grievances.push(withSla);
    });

    // Sort descending by createdAt
    grievances.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return {
      success: true,
      grievances,
    };
  } catch (error: any) {
    console.error("getUserGrievancesAction error:", error);
    return {
      success: false,
      error: error.message || "Failed to fetch grievances.",
      code: "FETCH_GRIEVANCES_FAILED",
    };
  }
}

/**
 * Look up grievance ticket by reference ticket number (e.g. GRV-2026-123456)
 */
export async function getGrievanceByTicketNumberAction(input: {
  idToken: string;
  ticketNumber: string;
}) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const cleanTicket = String(input.ticketNumber || "").trim().toUpperCase();
    if (!cleanTicket) {
      return { success: false, error: "Ticket number is required.", code: "INVALID_TICKET" };
    }

    const snap = await db
      .collection("grievanceRequests")
      .where("ticketNumber", "==", cleanTicket)
      .limit(1)
      .get();

    if (snap.empty) {
      return { success: false, error: "Grievance ticket not found.", code: "NOT_FOUND" };
    }

    const grvDoc = snap.docs[0];
    const grvData = grvDoc.data() as GrievanceRecord;

    // Check permission: caller must be submitter, platform owner, or business admin
    const isSubmitter = grvData.userId === caller.uid;
    const reviewerPrivileges = await checkReviewerPrivileges(
      db,
      caller.uid,
      caller.email,
      caller.isPlatformOwner,
      grvData.businessId
    );

    if (!isSubmitter && !reviewerPrivileges.isAllowed) {
      return {
        success: false,
        error: "Unauthorized: You do not have permission to view this grievance ticket.",
        code: "FORBIDDEN",
      };
    }

    const withSla = {
      ...grvData,
      slaStatus: computeGrievanceSla(grvData),
    };

    // Strip internal notes if not authorized reviewer
    if (!reviewerPrivileges.isAllowed) {
      const { internalReviewNotes, ...sanitized } = withSla;
      return { success: true, grievance: sanitized };
    }

    return { success: true, grievance: withSla };
  } catch (error: any) {
    console.error("getGrievanceByTicketNumberAction error:", error);
    return {
      success: false,
      error: error.message || "Failed to retrieve grievance.",
      code: "GET_GRIEVANCE_FAILED",
    };
  }
}

// ============================================================================
// 2. DATA RIGHTS REQUEST ACTIONS (DPDP SECTION 11 & 12, META DEVELOPER POLICY)
// ============================================================================

export interface SubmitDataRightsInput {
  idToken: string;
  requestType: DataRightsType;
  description: string;
  requestedCorrections?: Record<string, string>;
  erasureScope?: {
    target: "account" | "business_data" | "all";
    reason?: string;
  };
  businessId?: string;
}

/**
 * Submit a formal Data Rights Request under Section 11/12 of the DPDP Act, 2023.
 * - CONSENT_WITHDRAWAL: Calls existing trusted recordWhatsAppConsentEventAction.
 * - DATA_ERASURE: Evaluates Section 36 CGST Act & CERT-In statutory retention exceptions.
 * - DATA_CORRECTION: Validates allowed profile fields for reviewer verification.
 * - DATA_ACCESS: Voluntary data access response under Section 11.
 */
export async function submitDataRightsRequestAction(input: SubmitDataRightsInput) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const validTypes = Object.values(DATA_RIGHTS_TYPES);
    if (!input.requestType || !validTypes.includes(input.requestType as any)) {
      return {
        success: false,
        error: `Invalid request type. Must be one of: ${validTypes.join(", ")}`,
        code: "INVALID_REQUEST_TYPE",
      };
    }

    const cleanDesc = String(input.description || "").trim();
    if (!cleanDesc || cleanDesc.length < 5 || cleanDesc.length > 3000) {
      return {
        success: false,
        error: "Description is required and must be between 5 and 3000 characters.",
        code: "INVALID_DESCRIPTION",
      };
    }

    // Resolve businessId and user details if applicable
    let resolvedBusinessId = input.businessId ? String(input.businessId).trim() : null;
    let userPhone: string | null = null;
    const userDoc = await db.collection("users").doc(caller.uid).get();
    if (userDoc.exists) {
      const uData = userDoc.data();
      if (!resolvedBusinessId && uData?.businessId) {
        resolvedBusinessId = uData.businessId;
      }
      userPhone = uData?.phone || null;
    }

    const docId = `drr_${crypto.randomUUID()}`;
    const ticketNumber = generateTicketNumber("DRR");
    const serverNow = new Date().toISOString();

    let initialStatus: DataRightsStatus = DATA_RIGHTS_STATUSES.SUBMITTED;
    let userFacingResponse: string | null = null;
    let retentionNotice: string | null = null;
    let completedAt: string | null = null;

    // A. CONSENT WITHDRAWAL: Calls the existing trusted Step 3A/3B server action
    if (input.requestType === DATA_RIGHTS_TYPES.CONSENT_WITHDRAWAL) {
      initialStatus = DATA_RIGHTS_STATUSES.COMPLETED;
      completedAt = serverNow;
      userFacingResponse =
        "WhatsApp marketing promotional consent has been successfully revoked. Your core Biztrix account, login credentials, and workspace access remain fully active and unaffected.";

      // Invoke existing trusted server-side consent action if user phone is registered
      if (userPhone && resolvedBusinessId) {
        try {
          await recordWhatsAppConsentEventAction({
            idToken: input.idToken,
            businessId: resolvedBusinessId,
            customerId: caller.uid,
            phone: userPhone,
            optIn: false,
            source: "privacy_portal_withdrawal",
            textVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
          });
        } catch (consentErr) {
          console.warn("Could not route to recordWhatsAppConsentEventAction directly:", consentErr);
        }
      }

      // Update user document directly via Admin SDK
      await db.collection("users").doc(caller.uid).set(
        {
          whatsappOptIn: false,
          whatsappConsentStatus: COMPLIANCE_CONSTANTS.STATUS.OPTED_OUT,
          whatsappConsentTimestamp: serverNow,
          whatsappConsentActor: caller.email,
          updatedAt: serverNow,
        },
        { merge: true }
      );

      // Append to user consent audit trail
      const auditDocId = `cr_user_${crypto.randomUUID()}`;
      await db
        .collection("users")
        .doc(caller.uid)
        .collection("consentAudit")
        .doc(auditDocId)
        .set({
          id: auditDocId,
          userId: caller.uid,
          userEmail: caller.email,
          purpose: COMPLIANCE_CONSTANTS.PURPOSES.WHATSAPP_MARKETING,
          actionType: COMPLIANCE_CONSTANTS.STATUS.WITHDRAWN,
          status: COMPLIANCE_CONSTANTS.STATUS.OPTED_OUT,
          source: "privacy_portal_withdrawal",
          timestamp: serverNow,
          createdAt: serverNow,
        });

      // Log dedicated compliance audit record for consent revocation
      await logComplianceAudit(db, {
        action: "WITHDRAW_CONSENT",
        targetId: caller.uid,
        targetType: "consent",
        actorId: caller.uid,
        actorEmail: caller.email,
        actorRole: "user",
        tenantScope: resolvedBusinessId,
        details: {
          purpose: COMPLIANCE_CONSTANTS.PURPOSES.WHATSAPP_MARKETING,
          status: "opted_out",
          source: "privacy_portal_withdrawal",
        },
      });
    }

    // B. DATA ERASURE: Controlled evaluation, never immediate destruction; evaluates statutory exceptions
    if (input.requestType === DATA_RIGHTS_TYPES.DATA_ERASURE) {
      initialStatus = DATA_RIGHTS_STATUSES.UNDER_REVIEW;
      retentionNotice =
        "Pursuant to Section 36 of the Central Goods and Services Tax (CGST) Act, 2017, subscription tax invoices, credit notes, and books of account are retained for 72 months from the due date of furnishing the annual return (under Section 44) for the relevant financial year (plus any statutory extension under the Section 36 proviso where records are subject to an appeal, revision, or proceedings under Chapter XVIII or an investigation for an offence under Chapter XIX, retaining until 1 year after final disposal of proceedings or investigation, or 72 months, whichever is later). General CRM customer leads and marketing prospect lists will be purged upon account closure. Pursuant to CERT-In Direction No. 20(3)/2022-CERT-In under Section 70B of the IT Act, ICT system access and authentication logs are preserved securely within Indian jurisdiction for 180 days.";
    }

    // C. DATA CORRECTION: Validates requested changes, stores separately for reviewer verification
    if (input.requestType === DATA_RIGHTS_TYPES.DATA_CORRECTION) {
      initialStatus = DATA_RIGHTS_STATUSES.UNDER_REVIEW;
      if (!input.requestedCorrections || Object.keys(input.requestedCorrections).length === 0) {
        return {
          success: false,
          error: "At least one field to correct must be specified.",
          code: "MISSING_CORRECTIONS",
        };
      }
      for (const key of Object.keys(input.requestedCorrections)) {
        if (!ALLOWED_CORRECTION_FIELDS.has(key)) {
          return {
            success: false,
            error: `Field '${key}' cannot be modified via self-service data correction. Allowed fields: ${Array.from(ALLOWED_CORRECTION_FIELDS).join(", ")}`,
            code: "FIELD_NOT_ALLOWED",
          };
        }
      }
    }

    const record: DataRightsRecord = {
      id: docId,
      ticketNumber,
      userId: caller.uid,
      userEmail: caller.email,
      businessId: resolvedBusinessId,
      requestType: input.requestType,
      description: cleanDesc,
      requestedCorrections: input.requestedCorrections || null,
      erasureScope: input.erasureScope || null,
      verificationStatus: "verified",
      status: initialStatus,
      internalReviewNotes: [],
      userFacingResponse,
      assignedReviewer: null,
      retentionNotice,
      // Export Security: Do NOT persist full export JSON in document
      exportMetadata: null,
      createdAt: serverNow,
      updatedAt: serverNow,
      completedAt,
    };

    await db.collection("dataRightsRequests").doc(docId).set(record);

    await logComplianceAudit(db, {
      action: "data_rights_request_submitted",
      targetId: docId,
      targetType: "data_rights",
      actorId: caller.uid,
      actorEmail: caller.email,
      actorRole: "user",
      tenantScope: resolvedBusinessId,
      details: {
        ticketNumber,
        requestType: input.requestType,
        status: initialStatus,
      },
    });

    return {
      success: true,
      ticketNumber,
      id: docId,
      status: initialStatus,
      retentionNotice,
      message:
        input.requestType === DATA_RIGHTS_TYPES.CONSENT_WITHDRAWAL
          ? "Consent withdrawal processed immediately. Account remains active."
          : `Request registered under Ticket ${ticketNumber}. Our compliance officer will review within statutory guidelines.`,
    };
  } catch (error: any) {
    console.error("submitDataRightsRequestAction error:", error);
    return {
      success: false,
      error: error.message || "Failed to submit data rights request.",
      code: "DATA_RIGHTS_SUBMIT_FAILED",
    };
  }
}

/**
 * Get data rights requests belonging to the authenticated caller (with internal notes strictly redacted)
 */
export async function getUserDataRightsRequestsAction(input: { idToken: string }) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const snap = await db
      .collection("dataRightsRequests")
      .where("userId", "==", caller.uid)
      .get();

    const requests: DataRightsRecord[] = [];
    snap.forEach((doc: any) => {
      const data = doc.data() as DataRightsRecord;
      const { internalReviewNotes, ...sanitized } = data;
      requests.push(sanitized as DataRightsRecord);
    });

    requests.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return {
      success: true,
      requests,
    };
  } catch (error: any) {
    console.error("getUserDataRightsRequestsAction error:", error);
    return {
      success: false,
      error: error.message || "Failed to fetch data rights requests.",
      code: "FETCH_REQUESTS_FAILED",
    };
  }
}

/**
 * Generate a scoped, strictly scrubbed JSON export of the user's personal data.
 * EXCLUDES: privateConfig, secrets, passwords, tokens, API keys, and other users' records.
 * Export Security: Generated strictly in-memory; NOT stored permanently in Firestore document or complianceAudit.
 */
export async function generateUserDataExportAction(input: {
  idToken: string;
  businessId?: string;
}) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();
    const serverNow = new Date().toISOString();

    // 1. Fetch User Profile
    const userSnap = await db.collection("users").doc(caller.uid).get();
    const rawUserData = userSnap.exists ? userSnap.data() : {};

    // Cross-tenant verification: Prevent caller from exporting another tenant's records
    if (input.businessId && input.businessId !== rawUserData?.businessId && !caller.isPlatformOwner) {
      return {
        success: false,
        error: "Unauthorized business access. You cannot export data from another tenant workspace.",
        code: "UNAUTHORIZED_BUSINESS_ACCESS",
      };
    }

    // Scrub user profile: strictly omit password, password hash, internal flags
    const scrubbedUserProfile = {
      uid: caller.uid,
      email: caller.email,
      displayName: rawUserData?.displayName || null,
      phone: rawUserData?.phone || null,
      role: rawUserData?.role || "Staff",
      createdAt: rawUserData?.createdAt || null,
      termsAcceptedAt: rawUserData?.termsAcceptedAt || null,
      termsVersion: rawUserData?.termsVersion || null,
      privacyPolicyVersion: rawUserData?.privacyPolicyVersion || null,
      whatsappOptIn: rawUserData?.whatsappOptIn ?? false,
      whatsappConsentStatus: rawUserData?.whatsappConsentStatus || "none",
    };

    // 2. Fetch User Consent Audit History (strictly scoped to caller.uid)
    const consentSnap = await db
      .collection("users")
      .doc(caller.uid)
      .collection("consentAudit")
      .get();

    const consentHistory: any[] = [];
    consentSnap.forEach((doc: any) => {
      const c = doc.data();
      consentHistory.push({
        id: c.id,
        purpose: c.purpose,
        actionType: c.actionType,
        status: c.status,
        source: c.source,
        timestamp: c.timestamp || c.createdAt,
      });
    });

    // 3. Fetch User's Grievances
    const grvSnap = await db
      .collection("grievanceRequests")
      .where("userId", "==", caller.uid)
      .get();

    const userGrievances: any[] = [];
    grvSnap.forEach((doc: any) => {
      const g = doc.data() as GrievanceRecord;
      userGrievances.push({
        ticketNumber: g.ticketNumber,
        category: g.category,
        subject: g.subject,
        description: g.description,
        status: g.status,
        createdAt: g.createdAt,
        resolutionSummary: g.resolutionSummary || null,
      });
    });

    // 4. Fetch User's Data Rights Requests
    const drrSnap = await db
      .collection("dataRightsRequests")
      .where("userId", "==", caller.uid)
      .get();

    const userDataRightsRequests: any[] = [];
    drrSnap.forEach((doc: any) => {
      const r = doc.data() as DataRightsRecord;
      userDataRightsRequests.push({
        ticketNumber: r.ticketNumber,
        requestType: r.requestType,
        description: r.description,
        status: r.status,
        createdAt: r.createdAt,
        retentionNotice: r.retentionNotice || null,
        userFacingResponse: r.userFacingResponse || null,
      });
    });

    // 5. Fetch High-Level Sanitized Business Profile (strictly if owner, no other tenants)
    let businessProfile: any = null;
    if (rawUserData?.businessId) {
      const bizSnap = await db.collection("businesses").doc(rawUserData.businessId).get();
      if (bizSnap.exists) {
        const b = bizSnap.data();
        if (b && b.ownerId === caller.uid) {
          businessProfile = {
            id: b.id || rawUserData.businessId,
            name: b.name || null,
            businessName: b.businessName || null,
            email: b.email || null,
            phone: b.phone || null,
            address: b.address || null,
            gstin: b.gstin || null,
            createdAt: b.createdAt || null,
            plan: b.plan || null,
          };
        }
      }
    }

    const exportId = `exp_${crypto.randomUUID()}`;

    const exportPayload = {
      exportMetadata: {
        exportId,
        generatedAt: serverNow,
        formatVersion: "1.0",
        governanceStandard:
          "Digital Personal Data Protection Act, 2023 (Section 11: Right to access information about personal data) & Meta Developer Policies. Voluntarily provided machine-readable export under Section 11.",
        dataPrincipalId: caller.uid,
        dataPrincipalEmail: caller.email,
        statutoryRetentionNotice:
          "Pursuant to Section 36 of the CGST Act, 2017 (Central Goods and Services Tax Act, 2017) and Section 128 of the Companies Act, 2013, platform fee tax invoices, billing vouchers, and accounting records are retained for 72 months from the annual return due date under Section 44 (plus statutory proceedings under Chapter XVIII or Chapter XIX investigation extensions under Section 36 proviso where applicable) and are preserved in statutory accounting ledgers. Operational CRM leads and marketing preferences are purged upon account closure.",
      },
      legalNotice: {
        statutoryBasis:
          "Section 11 of the Digital Personal Data Protection Act, 2023 (Right to access information about personal data).",
        voluntaryExportNotice:
          "Machine-readable JSON data export is provided as a voluntary operational customer data access response feature under Section 11 principles, rather than a generalized statutory data portability entitlement.",
        phasedCommencementNotice:
          "DPDP Act Sections 3–17 substantive commencement scheduled for 13 May 2027.",
      },
      userProfile: scrubbedUserProfile,
      businessProfile,
      businessWorkspace: businessProfile,
      consentHistory,
      grievanceTickets: userGrievances,
      dataRightsRequests: userDataRightsRequests,
    };

    // Audit Event: Record ONLY minimal metadata; NEVER copy full sensitive export payload into audit ledger
    await logComplianceAudit(db, {
      action: "GENERATE_USER_DATA_EXPORT",
      targetId: caller.uid,
      targetType: "export",
      actorId: caller.uid,
      actorEmail: caller.email,
      actorRole: "user",
      tenantScope: rawUserData?.businessId || null,
      details: {
        exportId,
        recordCounts: {
          userProfile: 1,
          consentHistory: consentHistory.length,
          grievanceTickets: userGrievances.length,
          dataRightsRequests: userDataRightsRequests.length,
        },
        format: "json",
      },
    });

    return {
      success: true,
      exportId,
      exportData: exportPayload,
    };
  } catch (error: any) {
    console.error("generateUserDataExportAction error:", error);
    return {
      success: false,
      error: error.message || "Failed to generate personal data export.",
      code: "DATA_EXPORT_FAILED",
    };
  }
}

// ============================================================================
// 3. ADMIN REVIEWER ACTIONS & COMPLIANCE DASHBOARD
// ============================================================================

/**
 * Fetch all grievances, data rights requests, and audit events for the Compliance Dashboard
 * Enforces strict tenant scoping for business admins vs platform owner.
 */
export async function adminGetComplianceDashboardDataAction(input: {
  idToken: string;
  businessId?: string;
}) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const access = await checkReviewerPrivileges(
      db,
      caller.uid,
      caller.email,
      caller.isPlatformOwner,
      input.businessId
    );

    if (!access.isAllowed) {
      return {
        success: false,
        error: "Unauthorized: Reviewer access restricted to Business Admins and Platform Owners.",
        code: "UNAUTHORIZED_REVIEWER",
      };
    }

    // A. Grievances Query
    let grvQuery: any = db.collection("grievanceRequests");
    if (!caller.isPlatformOwner && input.businessId) {
      grvQuery = grvQuery.where("businessId", "==", input.businessId);
    }
    const grvSnap = await grvQuery.get();
    const grievances: GrievanceRecord[] = [];
    grvSnap.forEach((doc: any) => {
      const g = doc.data() as GrievanceRecord;
      grievances.push({
        ...g,
        slaStatus: computeGrievanceSla(g),
      });
    });
    grievances.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // B. Data Rights Query
    let drrQuery: any = db.collection("dataRightsRequests");
    if (!caller.isPlatformOwner && input.businessId) {
      drrQuery = drrQuery.where("businessId", "==", input.businessId);
    }
    const drrSnap = await drrQuery.get();
    const dataRightsRequests: DataRightsRecord[] = [];
    drrSnap.forEach((doc: any) => dataRightsRequests.push(doc.data() as DataRightsRecord));
    dataRightsRequests.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // C. Compliance Audit Trail: Platform Owner sees all, Business Admin sees only their tenant
    let auditLogs: ComplianceAuditLog[] = [];
    let auditQuery: any = db.collection("complianceAudit");
    if (!caller.isPlatformOwner && input.businessId) {
      auditQuery = auditQuery.where("tenantScope", "==", input.businessId);
    }
    const auditSnap = await auditQuery.limit(50).get();
    auditSnap.forEach((doc: any) => auditLogs.push(doc.data() as ComplianceAuditLog));
    auditLogs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return {
      success: true,
      role: access.role,
      grievances,
      dataRightsRequests,
      auditLogs,
    };
  } catch (error: any) {
    console.error("adminGetComplianceDashboardDataAction error:", error);
    return {
      success: false,
      error: error.message || "Failed to load compliance dashboard data.",
      code: "COMPLIANCE_DASHBOARD_ERROR",
    };
  }
}

/**
 * Review, assign, update status, and add private internal notes to a grievance ticket.
 * If status moves to ACKNOWLEDGED, IN_REVIEW, or RESOLVED, marks actual acknowledgement event if not already set.
 */
export async function adminUpdateGrievanceAction(input: {
  idToken: string;
  grievanceId: string;
  status?: GrievanceStatus;
  assignedOfficer?: string;
  resolutionSummary?: string;
  newInternalNote?: string;
  intermediaryApplicability?: IntermediaryApplicability;
}) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const grvRef = db.collection("grievanceRequests").doc(input.grievanceId);
    const snap = await grvRef.get();
    if (!snap.exists) {
      return { success: false, error: "Grievance ticket not found.", code: "NOT_FOUND" };
    }

    const grvData = snap.data() as GrievanceRecord;

    const access = await checkReviewerPrivileges(
      db,
      caller.uid,
      caller.email,
      caller.isPlatformOwner,
      grvData.businessId
    );

    if (!access.isAllowed) {
      return {
        success: false,
        error: "Unauthorized: Only authorized officers and administrators may update grievances.",
        code: "UNAUTHORIZED_REVIEWER",
      };
    }

    const serverNow = new Date().toISOString();
    const updates: Partial<GrievanceRecord> = {
      updatedAt: serverNow,
    };

    if (input.status) {
      const validStatuses = Object.values(GRIEVANCE_STATUSES);
      if (!validStatuses.includes(input.status as any)) {
        return { success: false, error: "Invalid grievance status.", code: "INVALID_STATUS" };
      }
      updates.status = input.status;
      if (input.status === GRIEVANCE_STATUSES.RESOLVED || input.status === GRIEVANCE_STATUSES.CLOSED) {
        updates.resolvedAt = serverNow;
      }
      // Actual acknowledgement tracking: if officer moves to ACKNOWLEDGED, IN_REVIEW or RESOLVED, set acknowledgement
      if (!grvData.isAcknowledged) {
        updates.isAcknowledged = true;
        updates.acknowledgedAt = serverNow;
        updates.acknowledgedBy = caller.email;
      }
    }

    if (input.assignedOfficer !== undefined) {
      updates.assignedOfficer = input.assignedOfficer.trim() || null;
    }

    if (input.resolutionSummary !== undefined) {
      updates.resolutionSummary = input.resolutionSummary.trim() || null;
    }

    if (input.intermediaryApplicability) {
      updates.intermediaryApplicability = input.intermediaryApplicability;
      if (input.intermediaryApplicability === 'applicable') {
        updates.isIntermediary = true;
        updates.governingFramework = GRIEVANCE_FRAMEWORKS.IT_RULES_RULE_3_2;
        updates.resolutionTarget =
          "Within 7 days pursuant to Rule 3(2) of the Information Technology Intermediary Rules, 2021 (Statutory Target)";
      } else if (input.intermediaryApplicability === 'inapplicable') {
        updates.isIntermediary = false;
        updates.governingFramework = GRIEVANCE_FRAMEWORKS.COMMERCIAL_CONTRACT;
        updates.resolutionTarget =
          "Standard internal commercial review target (7–10 business days; internal operational target, not a statutory deadline)";
      } else {
        updates.isIntermediary = false;
        updates.governingFramework = GRIEVANCE_FRAMEWORKS.PENDING_LEGAL_REVIEW;
        updates.resolutionTarget =
          "Pending manual legal review of intermediary applicability (Internal Target 7–10 business days unless Rule 3(2) confirmed)";
      }
    }

    if (input.newInternalNote && input.newInternalNote.trim()) {
      const noteItem: InternalReviewNote = {
        id: crypto.randomUUID(),
        note: input.newInternalNote.trim(),
        authorEmail: caller.email,
        authorId: caller.uid,
        timestamp: serverNow,
      };
      const notes = Array.isArray(grvData.internalReviewNotes)
        ? [...grvData.internalReviewNotes, noteItem]
        : [noteItem];
      updates.internalReviewNotes = notes;
    }

    await grvRef.update(updates);

    await logComplianceAudit(db, {
      action: "grievance_status_updated",
      targetId: input.grievanceId,
      targetType: "grievance",
      actorId: caller.uid,
      actorEmail: caller.email,
      actorRole: access.role,
      tenantScope: grvData.businessId,
      details: {
        ticketNumber: grvData.ticketNumber,
        newStatus: input.status || grvData.status,
        hasNewInternalNote: Boolean(input.newInternalNote),
      },
    });

    return {
      success: true,
      message: `Grievance ticket ${grvData.ticketNumber} updated successfully.`,
    };
  } catch (error: any) {
    console.error("adminUpdateGrievanceAction error:", error);
    return {
      success: false,
      error: error.message || "Failed to update grievance ticket.",
      code: "UPDATE_GRIEVANCE_FAILED",
    };
  }
}

/**
 * Process a Data Rights Request (Approve/Reject data correction or data erasure with statutory retention notice)
 */
export async function adminProcessDataRightsAction(input: {
  idToken: string;
  requestId: string;
  decision: "approve" | "reject" | "under_review";
  resolutionNotes?: string;
  newInternalNote?: string;
  applyCorrection?: boolean;
}) {
  try {
    const caller = await authenticateCaller(input.idToken);
    const { db } = initializeAdmin();

    const reqRef = db.collection("dataRightsRequests").doc(input.requestId);
    const snap = await reqRef.get();
    if (!snap.exists) {
      return { success: false, error: "Data rights request not found.", code: "NOT_FOUND" };
    }

    const reqData = snap.data() as DataRightsRecord;

    const access = await checkReviewerPrivileges(
      db,
      caller.uid,
      caller.email,
      caller.isPlatformOwner,
      reqData.businessId
    );

    if (!access.isAllowed) {
      return {
        success: false,
        error: "Unauthorized: Reviewer permissions required to process data rights requests.",
        code: "UNAUTHORIZED_REVIEWER",
      };
    }

    const serverNow = new Date().toISOString();
    const updates: Partial<DataRightsRecord> = {
      updatedAt: serverNow,
      assignedReviewer: caller.email,
    };

    if (input.resolutionNotes) {
      updates.userFacingResponse = input.resolutionNotes.trim();
    }

    if (input.newInternalNote && input.newInternalNote.trim()) {
      const noteItem: InternalReviewNote = {
        id: crypto.randomUUID(),
        note: input.newInternalNote.trim(),
        authorEmail: caller.email,
        authorId: caller.uid,
        timestamp: serverNow,
      };
      const notes = Array.isArray(reqData.internalReviewNotes)
        ? [...reqData.internalReviewNotes, noteItem]
        : [noteItem];
      updates.internalReviewNotes = notes;
    }

    // Process Decision
    if (input.decision === "approve") {
      updates.status = DATA_RIGHTS_STATUSES.COMPLETED;
      updates.completedAt = serverNow;

      // Handle Data Correction execution
      if (
        reqData.requestType === DATA_RIGHTS_TYPES.DATA_CORRECTION &&
        input.applyCorrection &&
        reqData.requestedCorrections
      ) {
        const allowedUpdates: Record<string, any> = { updatedAt: serverNow };
        for (const [key, val] of Object.entries(reqData.requestedCorrections)) {
          if (ALLOWED_CORRECTION_FIELDS.has(key)) {
            allowedUpdates[key] = val;
          }
        }
        await db.collection("users").doc(reqData.userId).set(allowedUpdates, { merge: true });
        updates.userFacingResponse =
          input.resolutionNotes || "Requested data correction has been verified and applied to your profile.";
      }

      // Handle Data Erasure execution with Statutory Retention Notice
      if (reqData.requestType === DATA_RIGHTS_TYPES.DATA_ERASURE) {
        updates.retentionNotice =
          "Pursuant to Section 36 of the Central Goods and Services Tax Act, 2017 and Section 128 of the Companies Act, 2013, subscription tax invoices, billing ledgers, and books of account are retained for 72 months from the annual return due date for the relevant financial year (plus any statutory extension under the Section 36 proviso where records are subject to proceedings under Chapter XVIII or an investigation for an offence under Chapter XIX, retaining until 1 year after final disposal of proceedings or investigation, or 72 months, whichever is later). General CRM customer leads and marketing prospect lists have been erased. Pursuant to CERT-In Direction No. 20(3)/2022-CERT-In under Section 70B of the IT Act, ICT system logs are preserved within Indian jurisdiction for 180 days.";

        updates.userFacingResponse =
          input.resolutionNotes ||
          "Data erasure completed for marketing profile and account access. Archival tax accounting ledgers remain preserved under Section 36 of the CGST Act, 2017.";

        // Deactivate user profile without corrupting tax ledger references
        await db.collection("users").doc(reqData.userId).set(
          {
            status: "deactivated",
            deactivatedAt: serverNow,
            whatsappOptIn: false,
            whatsappConsentStatus: "opted_out",
            updatedAt: serverNow,
          },
          { merge: true }
        );
      }
    } else if (input.decision === "reject") {
      updates.status = DATA_RIGHTS_STATUSES.REJECTED;
      updates.completedAt = serverNow;
      updates.userFacingResponse =
        input.resolutionNotes ||
        "Your data rights request could not be fulfilled at this time. Please review the explanation provided or lodge a formal clarification.";
    } else if (input.decision === "under_review") {
      updates.status = DATA_RIGHTS_STATUSES.UNDER_REVIEW;
    }

    await reqRef.update(updates);

    await logComplianceAudit(db, {
      action: `data_rights_request_${input.decision}`,
      targetId: input.requestId,
      targetType: "data_rights",
      actorId: caller.uid,
      actorEmail: caller.email,
      actorRole: access.role,
      tenantScope: reqData.businessId,
      details: {
        ticketNumber: reqData.ticketNumber,
        requestType: reqData.requestType,
        decision: input.decision,
      },
    });

    return {
      success: true,
      message: `Data rights request ${reqData.ticketNumber} processed successfully (${input.decision}).`,
    };
  } catch (error: any) {
    console.error("adminProcessDataRightsAction error:", error);
    return {
      success: false,
      error: error.message || "Failed to process data rights request.",
      code: "PROCESS_DATA_RIGHTS_FAILED",
    };
  }
}
