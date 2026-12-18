"use server";

import { initializeAdmin } from "@/firebase/admin";
import { FieldValue } from "firebase-admin/firestore";
import { headers } from "next/headers";
import { extractClientIp, sharedRateLimitAllows, RATE_LIMIT_POLICIES } from "@/lib/server/rate-limit";

// --- IN-MEMORY RATE LIMITING, DEDUPLICATION & VERIFICATION LOCKOUT (Zero Cost - Single Instance Protection) ---
// Architecture Note: This zero-cost in-memory mechanism protects the current container instance
// against CPU starvation and burst flooding at ₹0 cost. It is single-instance local:
// in multi-instance horizontally scaled deployments, counters are independent per instance and
// reset upon container cold-starts.

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const duplicateSubmissionMap = new Map<string, number>();
const verificationAttemptsMap = new Map<string, { count: number; lockoutUntil: number }>();

export async function resetRateLimitStateForTesting(): Promise<void> {
  // Server actions are public endpoints: never let a browser wipe production rate limits.
  if (process.env.NODE_ENV === 'production') return;
  rateLimitMap.clear();
  duplicateSubmissionMap.clear();
  verificationAttemptsMap.clear();
}

export async function createIsolatedRateLimiterInstance() {
  const localMap = new Map<string, { count: number; resetAt: number }>();
  return {
    check: (key: string, maxRequests: number, windowMs: number) => {
      const now = Date.now();
      const record = localMap.get(key);
      if (!record || record.resetAt <= now) {
        localMap.set(key, { count: 1, resetAt: now + windowMs });
        return true;
      }
      if (record.count >= maxRequests) return false;
      record.count += 1;
      return true;
    },
    clear: () => localMap.clear(),
  };
}

/** Shared (multi-instance) limits: the per-contact key plus a per-IP burst cap, since contacts can be varied freely. */
async function sharedPublicFormLimitAllows(key: string, policy: { maxRequests: number; windowMs: number }): Promise<boolean> {
  let ip = "unknown_ip";
  try {
    const h = await headers();
    ip = extractClientIp(() => Object.fromEntries(h.entries()));
  } catch {
    // headers() is unavailable outside a request (e.g. tests)
  }
  const ipOk = ip === "unknown_ip" || (await sharedRateLimitAllows("public_form_ip", ip, RATE_LIMIT_POLICIES.IP_BURST));
  return ipOk && (await sharedRateLimitAllows("public_form", key, policy));
}

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const record = rateLimitMap.get(key);
  if (!record || record.resetAt <= now) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (record.count >= maxRequests) {
    return false;
  }
  record.count += 1;
  return true;
}

function checkDuplicateSubmission(fingerprint: string, windowMs = 30000): boolean {
  const now = Date.now();
  const lastTime = duplicateSubmissionMap.get(fingerprint);
  if (lastTime && now - lastTime < windowMs) {
    return true; // is duplicate
  }
  duplicateSubmissionMap.set(fingerprint, now);
  if (duplicateSubmissionMap.size > 2000) {
    for (const [k, v] of duplicateSubmissionMap.entries()) {
      if (now - v > 60000) duplicateSubmissionMap.delete(k);
    }
  }
  return false;
}

function checkVerificationLockout(key: string, maxAttempts = 5, lockoutMs = 15 * 60 * 1000): { locked: boolean; remainingAttempts: number } {
  const now = Date.now();
  const record = verificationAttemptsMap.get(key);
  if (!record) return { locked: false, remainingAttempts: maxAttempts };
  if (record.lockoutUntil > now) {
    return { locked: true, remainingAttempts: 0 };
  }
  if (record.count >= maxAttempts) {
    record.lockoutUntil = now + lockoutMs;
    return { locked: true, remainingAttempts: 0 };
  }
  return { locked: false, remainingAttempts: maxAttempts - record.count };
}

function recordFailedVerification(key: string, maxAttempts = 5, lockoutMs = 15 * 60 * 1000) {
  const now = Date.now();
  const record = verificationAttemptsMap.get(key) || { count: 0, lockoutUntil: 0 };
  record.count += 1;
  if (record.count >= maxAttempts) {
    record.lockoutUntil = now + lockoutMs;
  }
  verificationAttemptsMap.set(key, record);
}

function clearVerificationAttempts(key: string) {
  verificationAttemptsMap.delete(key);
}

function isValidHttpUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function sanitizePublicParticulars(rawParticulars: string): string {
  if (!rawParticulars || typeof rawParticulars !== "string") {
    return "Verified Payment Received";
  }
  const lower = rawParticulars.toLowerCase().trim();
  if (lower.includes("advance") || lower.includes("booking") || lower.includes("initial")) {
    return "Advance Payment";
  }
  if (lower.includes("milestone") || lower.includes("stage") || lower.includes("phase") || lower.includes("installment")) {
    return "Milestone Payment";
  }
  if (lower.includes("final") || lower.includes("settlement") || lower.includes("balance") || lower.includes("completion")) {
    return "Final Settlement Payment";
  }
  if (lower.includes("material") || lower.includes("supply") || lower.includes("hardware") || lower.includes("procurement")) {
    return "Procurement Milestone Payment";
  }
  // Strip sequences of 5 or more digits to prevent leaking phone/account numbers
  const stripped = rawParticulars.replace(/\b\d{5,}\b/g, "").replace(/\s+/g, " ").trim();
  if (stripped.length > 50) {
    return stripped.slice(0, 50).trim() + "...";
  }
  return stripped || "Verified Payment Received";
}

// --- TASK 1: LOYALTY MEMBERSHIP PRIVACY ---

/**
 * Server Action: Fetch verified loyalty membership details.
 * Requires cryptographically verified Firebase ID token matching customer phone or UID.
 * Unauthenticated users and cross-tenant callers are strictly rejected.
 */
export async function getVerifiedLoyaltyMembershipAction(input: {
  businessId: string;
  membershipId: string;
  idToken?: string;
}): Promise<{
  success: boolean;
  member?: {
    id: string;
    cardNumber: string;
    customerName: string;
    tier: string;
    rewardPoints: number;
    walletBalance: number;
    status: string;
    startDate?: string;
    expiryDate?: string;
  };
  error?: string;
}> {
  const cleanBizId = String(input.businessId || "").trim();
  const cleanMemId = String(input.membershipId || "").trim();

  if (!cleanBizId || !cleanMemId) {
    return { success: false, error: "Missing business or membership identifier." };
  }

  if (!input.idToken) {
    return { success: false, error: "UNAUTHORIZED: Authentication required to view membership card." };
  }

  try {
    const { admin, db } = initializeAdmin();
    const decoded = await admin.auth().verifyIdToken(input.idToken, true);
    const tokenPhone = (decoded.phone_number || "").replace(/\D/g, "").slice(-10);
    const tokenUid = decoded.uid;

    if (!tokenPhone && !tokenUid) {
      return { success: false, error: "UNAUTHORIZED: Invalid authentication token." };
    }

    const memSnap = await db
      .collection("businesses")
      .doc(cleanBizId)
      .collection("memberships")
      .doc(cleanMemId)
      .get();

    if (!memSnap.exists) {
      return { success: false, error: "Membership not found." };
    }

    const memData = memSnap.data() || {};

    let custPhone = "";
    let custUid = "";

    if (memData.customerId) {
      const custSnap = await db
        .collection("businesses")
        .doc(cleanBizId)
        .collection("customers")
        .doc(memData.customerId)
        .get();
      if (custSnap.exists) {
        const custData = custSnap.data() || {};
        custPhone = String(custData.phone || "").replace(/\D/g, "").slice(-10);
        custUid = custData.userId || "";
      }
    }

    const memPhone = String(memData.phone || "").replace(/\D/g, "").slice(-10);
    const isOwner =
      (tokenPhone && (tokenPhone === custPhone || tokenPhone === memPhone)) ||
      (tokenUid && (tokenUid === custUid || tokenUid === memData.userId));

    if (!isOwner) {
      return { success: false, error: "FORBIDDEN: You do not have permission to view this membership." };
    }

    return {
      success: true,
      member: {
        id: memSnap.id,
        cardNumber: String(memData.cardNumber || "Pending"),
        customerName: String(memData.customerName || "Valued Member"),
        tier: String(memData.tier || "Standard"),
        rewardPoints: Number(memData.rewardPoints) || 0,
        walletBalance: Number(memData.walletBalance) || 0,
        status: String(memData.status || "active"),
        startDate: memData.startDate || undefined,
        expiryDate: memData.expiryDate || undefined,
      },
    };
  } catch (err: any) {
    console.error("[getVerifiedLoyaltyMembershipAction] Error:", err);
    return { success: false, error: err.message || "Authentication error." };
  }
}

// --- TASK 2: COMPLAINT TRACKING PRIVACY & AUTHENTICATION ---

/**
 * Server Action: Verify customer ownership via Firebase ID token and track customer complaint securely.
 * Private fields are strictly gated behind cryptographically verified Firebase ID token checks.
 * A client-supplied phone number alone is NEVER accepted as proof of ownership.
 */
export async function verifyAndTrackComplaintAction(input: {
  businessId: string;
  ticketId: string;
  idToken?: string;
  phone?: string;
}): Promise<{
  success: boolean;
  ticket?: {
    id: string;
    ticketId: string;
    customerName: string;
    subject: string;
    description: string;
    category: string;
    priority: string;
    branchLocation: string;
    status: string;
    mediaUrls: string[];
    rating?: number;
    feedback?: string;
    createdAt?: string;
    updatedAt?: string;
  };
  timeline?: Array<{
    id: string;
    action: string;
    note?: string;
    by?: string;
    timestamp?: string;
    role?: string;
  }>;
  assignedMembers?: Array<{
    id: string;
    name: string;
    role: string;
  }>;
  error?: string;
}> {
  const cleanBizId = String(input.businessId || "").trim();
  const cleanTicketId = String(input.ticketId || "").trim();

  if (!cleanBizId || !cleanTicketId) {
    return { success: false, error: "Missing business or ticket identifier." };
  }

  // Cryptographic token requirement: client-supplied phone alone is never proof of ownership
  if (!input.idToken) {
    return {
      success: false,
      error: "UNAUTHORIZED: Cryptographically verified Firebase ID token required to access ticket.",
    };
  }

  const lockoutKey = `complaint:${cleanBizId}:${cleanTicketId}`;
  const lockoutStatus = checkVerificationLockout(lockoutKey, 5, 15 * 60 * 1000);
  if (lockoutStatus.locked) {
    return { success: false, error: "Too many failed verification attempts. Please try again in 15 minutes." };
  }

  try {
    const { admin, db } = initializeAdmin();
    const decoded = await admin.auth().verifyIdToken(input.idToken, true);
    const tokenPhone = (decoded.phone_number || "").replace(/\D/g, "").slice(-10);
    const tokenUid = decoded.uid;

    if (!tokenPhone && !tokenUid) {
      recordFailedVerification(lockoutKey);
      return { success: false, error: "UNAUTHORIZED: Invalid authentication token claims." };
    }

    let docSnap = await db
      .collection("businesses")
      .doc(cleanBizId)
      .collection("complaints")
      .doc(cleanTicketId)
      .get();

    if (!docSnap.exists) {
      const qSnap = await db
        .collection("businesses")
        .doc(cleanBizId)
        .collection("complaints")
        .where("ticketId", "==", cleanTicketId)
        .limit(1)
        .get();
      if (!qSnap.empty) {
        docSnap = qSnap.docs[0];
      }
    }

    if (!docSnap.exists) {
      recordFailedVerification(lockoutKey);
      return { success: false, error: "Complaint ticket not found." };
    }

    const data = docSnap.data() || {};
    const recordPhone = String(data.customerPhone || "").replace(/\D/g, "").slice(-10);
    const recordUid = data.customerId || data.userId || "";

    const isOwner =
      (tokenPhone && recordPhone && tokenPhone === recordPhone) ||
      (tokenUid && recordUid && tokenUid === recordUid);

    if (!isOwner) {
      recordFailedVerification(lockoutKey);
      return { success: false, error: "FORBIDDEN: You do not have permission to view this complaint ticket." };
    }

    clearVerificationAttempts(lockoutKey);

    const timelineSnap = await db
      .collection("businesses")
      .doc(cleanBizId)
      .collection("complaints")
      .doc(docSnap.id)
      .collection("timeline")
      .orderBy("timestamp", "asc")
      .get()
      .catch(() => ({ docs: [] } as any));

    const timeline = timelineSnap.docs.map((d: any) => {
      const td = d.data();
      return {
        id: d.id,
        action: String(td.action || "Update"),
        note: td.note ? String(td.note) : undefined,
        by: td.by ? String(td.by) : undefined,
        timestamp: td.timestamp?.toDate ? td.timestamp.toDate().toISOString() : String(td.timestamp || ""),
        role: td.role ? String(td.role) : undefined,
      };
    });

    const assignedIds = Array.isArray(data.assignedTo)
      ? data.assignedTo
      : typeof data.assignedTo === "string"
        ? [data.assignedTo]
        : [];

    let assignedMembers: Array<{ id: string; name: string; role: string }> = [];
    if (assignedIds.length > 0) {
      try {
        const userDocs = await Promise.all(
          assignedIds.slice(0, 5).map((uid: string) =>
            db.collection("users").doc(uid).get()
          )
        );
        assignedMembers = userDocs
          .filter((u) => u.exists)
          .map((u) => {
            const ud = u.data() || {};
            return {
              id: u.id,
              name: String(ud.name || ud.displayName || "Specialist"),
              role: String(ud.role || "Resolution Specialist"),
            };
          });
      } catch {
        assignedMembers = [];
      }
    }

    return {
      success: true,
      ticket: {
        id: docSnap.id,
        ticketId: String(data.ticketId || cleanTicketId),
        customerName: String(data.customerName || "Customer"),
        subject: String(data.subject || ""),
        description: String(data.description || ""),
        category: String(data.category || "Service"),
        priority: String(data.priority || "medium"),
        branchLocation: String(data.branchLocation || "Main"),
        status: String(data.status || "new"),
        mediaUrls: Array.isArray(data.mediaUrls) ? data.mediaUrls : [],
        rating: typeof data.rating === "number" ? data.rating : undefined,
        feedback: data.feedback ? String(data.feedback) : undefined,
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : undefined,
        updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : undefined,
      },
      timeline,
      assignedMembers,
    };
  } catch (err: any) {
    console.error("[verifyAndTrackComplaintAction] Error:", err);
    return { success: false, error: err.message || "Failed to verify ticket." };
  }
}

/**
 * Server Action: Submit customer message on complaint ticket.
 * Requires cryptographically verified Firebase ID token matching the complaint's customer identity.
 */
export async function submitComplaintChatAction(input: {
  businessId: string;
  ticketId: string;
  idToken?: string;
  phone?: string;
  message: string;
}): Promise<{ success: boolean; error?: string }> {
  const cleanBizId = String(input.businessId || "").trim();
  const cleanTicketId = String(input.ticketId || "").trim();
  const cleanMessage = String(input.message || "").trim();

  if (!cleanBizId || !cleanTicketId || !cleanMessage) {
    return { success: false, error: "Missing required chat parameters." };
  }

  if (!input.idToken) {
    return { success: false, error: "UNAUTHORIZED: Cryptographically verified authentication required to post messages." };
  }

  if (cleanMessage.length > 500) {
    return { success: false, error: "Message must not exceed 500 characters." };
  }

  try {
    const { admin, db } = initializeAdmin();
    const decoded = await admin.auth().verifyIdToken(input.idToken, true);
    const tokenPhone = (decoded.phone_number || "").replace(/\D/g, "").slice(-10);
    const tokenUid = decoded.uid;

    let docRef = db.collection("businesses").doc(cleanBizId).collection("complaints").doc(cleanTicketId);
    let docSnap = await docRef.get();

    if (!docSnap.exists) {
      const qSnap = await db
        .collection("businesses")
        .doc(cleanBizId)
        .collection("complaints")
        .where("ticketId", "==", cleanTicketId)
        .limit(1)
        .get();
      if (!qSnap.empty) {
        docSnap = qSnap.docs[0];
        docRef = docSnap.ref as any;
      }
    }

    if (!docSnap.exists) {
      return { success: false, error: "Ticket not found." };
    }

    const data = docSnap.data() || {};
    const recordPhone = String(data.customerPhone || "").replace(/\D/g, "").slice(-10);
    const recordUid = data.customerId || data.userId || "";

    const isOwner =
      (tokenPhone && recordPhone && tokenPhone === recordPhone) ||
      (tokenUid && recordUid && tokenUid === recordUid);

    if (!isOwner) {
      return { success: false, error: "FORBIDDEN: You do not have permission to post messages on this ticket." };
    }

    await docRef.collection("timeline").add({
      action: cleanMessage,
      by: data.customerName || decoded.phone_number || "Customer",
      role: "customer",
      timestamp: FieldValue.serverTimestamp(),
    });

    await docRef.update({
      updatedAt: FieldValue.serverTimestamp(),
    });

    const assignedIds = Array.isArray(data.assignedTo)
      ? data.assignedTo
      : typeof data.assignedTo === "string"
        ? [data.assignedTo]
        : [];

    for (const uid of assignedIds) {
      if (!uid) continue;
      await db
        .collection("businesses")
        .doc(cleanBizId)
        .collection("notifications")
        .add({
          businessId: cleanBizId,
          recipientId: uid,
          title: `Update on Ticket ${data.ticketId || cleanTicketId}`,
          message: `${data.customerName || "Customer"}: ${cleanMessage.substring(0, 80)}`,
          type: "message",
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }

    return { success: true };
  } catch (err: any) {
    console.error("[submitComplaintChatAction] Error:", err);
    return { success: false, error: err.message || "Failed to post message." };
  }
}

/**
 * Server Action: Submit customer resolution feedback on complaint ticket.
 * Requires cryptographically verified Firebase ID token matching the complaint's customer identity.
 */
export async function submitComplaintFeedbackAction(input: {
  businessId: string;
  ticketId: string;
  idToken?: string;
  phone?: string;
  rating: number;
  feedbackText?: string;
}): Promise<{ success: boolean; error?: string }> {
  const cleanBizId = String(input.businessId || "").trim();
  const cleanTicketId = String(input.ticketId || "").trim();
  const ratingNum = Math.min(5, Math.max(1, Number(input.rating) || 5));
  const cleanFeedback = String(input.feedbackText || "").trim().slice(0, 500);

  if (!cleanBizId || !cleanTicketId) {
    return { success: false, error: "Missing required feedback parameters." };
  }

  if (!input.idToken) {
    return { success: false, error: "UNAUTHORIZED: Cryptographically verified authentication required to submit feedback." };
  }

  try {
    const { admin, db } = initializeAdmin();
    const decoded = await admin.auth().verifyIdToken(input.idToken, true);
    const tokenPhone = (decoded.phone_number || "").replace(/\D/g, "").slice(-10);
    const tokenUid = decoded.uid;

    let docRef = db.collection("businesses").doc(cleanBizId).collection("complaints").doc(cleanTicketId);
    let docSnap = await docRef.get();

    if (!docSnap.exists) {
      const qSnap = await db
        .collection("businesses")
        .doc(cleanBizId)
        .collection("complaints")
        .where("ticketId", "==", cleanTicketId)
        .limit(1)
        .get();
      if (!qSnap.empty) {
        docSnap = qSnap.docs[0];
        docRef = docSnap.ref as any;
      }
    }

    if (!docSnap.exists) {
      return { success: false, error: "Ticket not found." };
    }

    const data = docSnap.data() || {};
    const recordPhone = String(data.customerPhone || "").replace(/\D/g, "").slice(-10);
    const recordUid = data.customerId || data.userId || "";

    const isOwner =
      (tokenPhone && recordPhone && tokenPhone === recordPhone) ||
      (tokenUid && recordUid && tokenUid === recordUid);

    if (!isOwner) {
      return { success: false, error: "FORBIDDEN: You do not have permission to rate this ticket." };
    }

    await docRef.update({
      rating: ratingNum,
      feedback: cleanFeedback,
      feedbackAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { success: true };
  } catch (err: any) {
    console.error("[submitComplaintFeedbackAction] Error:", err);
    return { success: false, error: err.message || "Failed to record feedback." };
  }
}

// --- TASK 3: FEEDBACK TRACKING PRIVACY & AUTHENTICATION ---

/**
 * Server Action: Track customer feedback securely without leaking customerContact.
 * Requires cryptographically verified Firebase ID token matching the stored contact or customer identity.
 * Client-supplied contact string is never accepted as proof of ownership.
 */
export async function getVerifiedFeedbackTrackingAction(input: {
  businessId: string;
  feedbackId: string;
  idToken?: string;
  customerContact?: string;
}): Promise<{
  success: boolean;
  feedback?: {
    id: string;
    customerName: string;
    category: string;
    rating: number;
    data: Record<string, any>;
    status: string;
    replies: any[];
    createdAt?: string;
  };
  requiresAuthentication?: boolean;
  requiresContactVerification?: boolean;
  error?: string;
}> {
  const cleanBizId = String(input.businessId || "").trim();
  const cleanFeedbackId = String(input.feedbackId || "").trim();

  if (!cleanBizId || !cleanFeedbackId) {
    return { success: false, error: "Missing business or feedback identifier." };
  }

  if (!input.idToken) {
    return {
      success: false,
      requiresAuthentication: true,
      requiresContactVerification: true,
      error: "UNAUTHORIZED: Cryptographically verified authentication required to view feedback history.",
    };
  }

  try {
    const { admin, db } = initializeAdmin();
    const decoded = await admin.auth().verifyIdToken(input.idToken, true);
    const tokenPhone = (decoded.phone_number || "").replace(/\D/g, "").slice(-10);
    const tokenEmail = decoded.email_verified ? (decoded.email || "").toLowerCase().trim() : "";
    const tokenUid = decoded.uid;

    if (!tokenPhone && !tokenEmail && !tokenUid) {
      return { success: false, error: "UNAUTHORIZED: Invalid token claims." };
    }

    const docSnap = await db
      .collection("businesses")
      .doc(cleanBizId)
      .collection("feedback")
      .doc(cleanFeedbackId)
      .get();

    if (!docSnap.exists) {
      return { success: false, error: "Feedback ticket not found." };
    }

    const data = docSnap.data() || {};
    const storedContact = String(data.customerContact || "").trim();
    const storedPhone = storedContact.replace(/\D/g, "").slice(-10);
    const storedEmail = storedContact.includes("@") ? storedContact.toLowerCase().trim() : "";
    const storedUid = data.customerId || data.userId || "";

    const isOwner =
      (tokenPhone && storedPhone && tokenPhone === storedPhone) ||
      (tokenEmail && storedEmail && tokenEmail === storedEmail) ||
      (tokenUid && storedUid && tokenUid === storedUid);

    if (!isOwner) {
      return {
        success: false,
        error: "FORBIDDEN: You do not have permission to view this feedback ticket.",
      };
    }

    return {
      success: true,
      feedback: {
        id: docSnap.id,
        customerName: String(data.customerName || "Customer"),
        category: String(data.category || "General"),
        rating: Number(data.rating) || 5,
        data: data.data && typeof data.data === "object" ? data.data : {},
        status: String(data.status || "new"),
        replies: Array.isArray(data.replies) ? data.replies : [],
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : undefined,
      },
    };
  } catch (err: any) {
    console.error("[getVerifiedFeedbackTrackingAction] Error:", err);
    return { success: false, error: err.message || "Failed to load feedback." };
  }
}

/**
 * Server Action: Submit customer reply to feedback conversation.
 * Requires cryptographically verified Firebase ID token matching the feedback record.
 */
export async function submitFeedbackCustomerReplyAction(input: {
  businessId: string;
  feedbackId: string;
  replyText: string;
  idToken?: string;
  authorName?: string;
  customerContact?: string;
}): Promise<{ success: boolean; error?: string }> {
  const cleanBizId = String(input.businessId || "").trim();
  const cleanFeedbackId = String(input.feedbackId || "").trim();
  const cleanReply = String(input.replyText || "").trim();

  if (!cleanBizId || !cleanFeedbackId || !cleanReply) {
    return { success: false, error: "Missing reply content." };
  }

  if (!input.idToken) {
    return { success: false, error: "UNAUTHORIZED: Cryptographically verified authentication required to reply." };
  }

  if (cleanReply.length > 500) {
    return { success: false, error: "Reply must not exceed 500 characters." };
  }

  try {
    const { admin, db } = initializeAdmin();
    const decoded = await admin.auth().verifyIdToken(input.idToken, true);
    const tokenPhone = (decoded.phone_number || "").replace(/\D/g, "").slice(-10);
    const tokenEmail = decoded.email_verified ? (decoded.email || "").toLowerCase().trim() : "";
    const tokenUid = decoded.uid;

    const docRef = db.collection("businesses").doc(cleanBizId).collection("feedback").doc(cleanFeedbackId);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return { success: false, error: "Feedback ticket not found." };
    }

    const data = docSnap.data() || {};
    const storedContact = String(data.customerContact || "").trim();
    const storedPhone = storedContact.replace(/\D/g, "").slice(-10);
    const storedEmail = storedContact.includes("@") ? storedContact.toLowerCase().trim() : "";
    const storedUid = data.customerId || data.userId || "";

    const isOwner =
      (tokenPhone && storedPhone && tokenPhone === storedPhone) ||
      (tokenEmail && storedEmail && tokenEmail === storedEmail) ||
      (tokenUid && storedUid && tokenUid === storedUid);

    if (!isOwner) {
      return { success: false, error: "FORBIDDEN: You do not have permission to reply to this feedback ticket." };
    }

    const existingReplies = Array.isArray(data.replies) ? data.replies : [];
    const verifiedAuthor = data.customerName || decoded.phone_number || "Verified Customer";

    const newReply = {
      text: cleanReply,
      author: verifiedAuthor,
      timestamp: new Date().toISOString(),
      role: "customer",
    };

    await docRef.update({
      replies: [...existingReplies, newReply],
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { success: true };
  } catch (err: any) {
    console.error("[submitFeedbackCustomerReplyAction] Error:", err);
    return { success: false, error: err.message || "Failed to save reply." };
  }
}

// --- TASK 4: SOLAR SERVICE REQUEST AUTHORIZATION ---

/**
 * Server Action: Submit public Solar customer service request securely.
 * Cryptographically verifies caller Firebase ID token and validates installation ownership.
 */
export async function submitSolarServiceRequestAction(input: {
  idToken: string;
  businessId: string;
  installationId: string;
  category: string;
  description: string;
  priority?: string;
}): Promise<{
  success: boolean;
  requestId?: string;
  error?: string;
}> {
  const cleanBizId = String(input.businessId || "").trim();
  const cleanInstallId = String(input.installationId || "").trim();
  const cleanCategory = String(input.category || "").trim();
  const cleanDesc = String(input.description || "").trim();

  if (!input.idToken) {
    return { success: false, error: "UNAUTHORIZED: Authentication token required." };
  }

  if (!cleanBizId || !cleanInstallId || !cleanCategory) {
    return { success: false, error: "Missing required service parameters." };
  }

  if (cleanDesc.length > 2000) {
    return { success: false, error: "Description must not exceed 2000 characters." };
  }

  try {
    const { admin, db } = initializeAdmin();
    const decoded = await admin.auth().verifyIdToken(input.idToken, true);
    const callerPhone = (decoded.phone_number || "").replace(/\D/g, "").slice(-10);
    const callerUid = decoded.uid;

    if (!callerPhone && !callerUid) {
      return { success: false, error: "UNAUTHORIZED: Invalid token claims." };
    }

    const bizSnap = await db.collection("businesses").doc(cleanBizId).get();
    if (!bizSnap.exists) {
      return { success: false, error: "Business not found." };
    }
    const bizData = bizSnap.data() || {};

    const installSnap = await db
      .collection("businesses")
      .doc(cleanBizId)
      .collection("solarInstallations")
      .doc(cleanInstallId)
      .get();

    if (!installSnap.exists) {
      return { success: false, error: "Solar installation not found." };
    }

    const installData = installSnap.data() || {};
    if (installData.businessId && installData.businessId !== cleanBizId) {
      return { success: false, error: "Tenant mismatch on solar installation." };
    }

    const targetCustomerId = installData.customerId;
    if (!targetCustomerId) {
      return { success: false, error: "Installation is missing customer association." };
    }

    const custSnap = await db
      .collection("businesses")
      .doc(cleanBizId)
      .collection("customers")
      .doc(targetCustomerId)
      .get();

    if (!custSnap.exists) {
      return { success: false, error: "Customer profile not found." };
    }

    const custData = custSnap.data() || {};
    const customerPhone = String(custData.phone || "").replace(/\D/g, "").slice(-10);
    const customerUid = custData.userId || "";

    const isOwner =
      (callerPhone && callerPhone === customerPhone) ||
      (callerUid && callerUid === customerUid);

    if (!isOwner) {
      return { success: false, error: "FORBIDDEN: You do not own this solar installation." };
    }

    const priorityVal = ["LOW", "NORMAL", "HIGH", "EMERGENCY"].includes(input.priority || "")
      ? input.priority!
      : "NORMAL";

    const docRef = await db
      .collection("businesses")
      .doc(cleanBizId)
      .collection("solarServiceRequests")
      .add({
        businessId: cleanBizId,
        installationId: cleanInstallId,
        customerId: targetCustomerId,
        customerName: custData.name || "Valued Customer",
        customerPhone: custData.phone || "",
        category: cleanCategory,
        description: cleanDesc,
        priority: priorityVal,
        warrantyId: installData.activeWarrantyId || null,
        status: "OPEN",
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

    if (bizData.ownerId) {
      await db
        .collection("businesses")
        .doc(cleanBizId)
        .collection("notifications")
        .add({
          businessId: cleanBizId,
          recipientId: bizData.ownerId,
          title: "New Customer Service Request",
          message: `${custData.name || "Customer"} raised a solar service ticket for ${cleanCategory}`,
          type: "service",
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }

    return { success: true, requestId: docRef.id };
  } catch (err: any) {
    console.error("[submitSolarServiceRequestAction] Error:", err);
    return { success: false, error: err.message || "Failed to record service request." };
  }
}

// --- TASK 5: PUBLIC FORM ABUSE & PAYLOAD PROTECTIONS ---

/**
 * Server Action: Submit public customer feedback securely.
 * Enforces strict input validation, payload boundaries, rate limiting, and deduplication.
 */
export async function submitPublicFeedbackAction(input: {
  businessId: string;
  formData: {
    customerName: string;
    customerContact?: string;
    rating: number;
    category?: string;
    data?: Record<string, any>;
  };
  isVerified?: boolean;
}): Promise<{
  success: boolean;
  submissionId?: string;
  error?: string;
}> {
  const cleanBizId = String(input.businessId || "").trim();
  if (!cleanBizId) {
    return { success: false, error: "Missing business identifier." };
  }

  const { customerName, rating, customerContact, category, data } = input.formData || {};

  if (!customerName || typeof customerName !== "string" || !customerName.trim()) {
    return { success: false, error: "Please provide your name." };
  }
  const cleanName = customerName.trim();
  if (cleanName.length < 2 || cleanName.length > 100) {
    return { success: false, error: "Name must be between 2 and 100 characters." };
  }

  const cleanContact = customerContact ? String(customerContact).trim().slice(0, 50) : "";
  if (typeof rating !== "number" || isNaN(rating) || rating < 1 || rating > 5) {
    return { success: false, error: "Rating must be between 1 and 5." };
  }
  const ratingNum = Math.round(rating);
  const cleanCategory = String(category || "General").trim().slice(0, 50);

  const sanitizedData: Record<string, any> = {};
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const entries = Object.entries(data).slice(0, 20);
    for (const [k, v] of entries) {
      const cleanKey = String(k).trim().slice(0, 50);
      if (typeof v === "string") {
        sanitizedData[cleanKey] = v.trim().slice(0, 200);
      } else if (typeof v === "number" || typeof v === "boolean") {
        sanitizedData[cleanKey] = v;
      } else if (Array.isArray(v)) {
        sanitizedData[cleanKey] = v.slice(0, 10).map((item) => String(item).trim().slice(0, 100));
      }
    }
  }

  const rateLimitKey = `fb:${cleanBizId}:${cleanContact || cleanName}`;
  if (
    !checkRateLimit(rateLimitKey, 10, 5 * 60 * 1000) ||
    !(await sharedPublicFormLimitAllows(rateLimitKey, { maxRequests: 10, windowMs: 5 * 60 * 1000 }))
  ) {
    return { success: false, error: "Too many submissions. Please wait a few minutes before submitting again." };
  }

  const duplicateKey = `fb:${cleanBizId}:${cleanName}:${cleanCategory}:${ratingNum}`;
  if (checkDuplicateSubmission(duplicateKey, 30000)) {
    return { success: false, error: "Duplicate feedback submission detected. Please wait." };
  }

  try {
    const { db } = initializeAdmin();
    const bizSnap = await db.collection("businesses").doc(cleanBizId).get();
    if (!bizSnap.exists) {
      return { success: false, error: "Business not found." };
    }

    const bizData = bizSnap.data() || {};
    const feedbackPayload = {
      customerName: cleanName,
      customerContact: cleanContact,
      rating: ratingNum,
      category: cleanCategory,
      data: sanitizedData,
      businessId: cleanBizId,
      status: "new",
      replies: [],
      isVerified: Boolean(input.isVerified),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    const docRef = await db
      .collection("businesses")
      .doc(cleanBizId)
      .collection("feedback")
      .add(feedbackPayload);

    if (bizData.ownerId) {
      await db
        .collection("businesses")
        .doc(cleanBizId)
        .collection("notifications")
        .add({
          businessId: cleanBizId,
          recipientId: bizData.ownerId,
          title: "New Feedback Received",
          message: `${cleanName} submitted ${ratingNum}★ feedback for ${cleanCategory}`,
          type: "message",
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }

    return { success: true, submissionId: docRef.id };
  } catch (err: any) {
    console.error("[submitPublicFeedbackAction] Error:", err);
    return { success: false, error: err.message || "Failed to submit feedback." };
  }
}

/**
 * Server Action: Submit public customer complaint / support ticket securely.
 * Enforces strict input validation, payload boundaries, rate limiting, and deduplication.
 */
export async function submitPublicComplaintAction(input: {
  businessId: string;
  formData: {
    customerName: string;
    customerPhone: string;
    subject: string;
    description: string;
    category?: string;
    priority?: string;
    branchLocation?: string;
    mediaUrls?: string[];
  };
}): Promise<{
  success: boolean;
  ticketId?: string;
  docId?: string;
  error?: string;
}> {
  const cleanBizId = String(input.businessId || "").trim();
  if (!cleanBizId) {
    return { success: false, error: "Missing business identifier." };
  }

  const { customerName, customerPhone, subject, description, category, priority, branchLocation, mediaUrls } =
    input.formData || {};

  const cleanName = String(customerName || "").trim();
  const cleanPhone = String(customerPhone || "").trim();
  const cleanSubject = String(subject || "").trim();
  const cleanDesc = String(description || "").trim();

  if (!cleanName || cleanName.length < 2 || cleanName.length > 100) {
    return { success: false, error: "Customer name must be between 2 and 100 characters." };
  }
  if (!cleanPhone || cleanPhone.length < 7 || cleanPhone.length > 20) {
    return { success: false, error: "Customer phone must be between 7 and 20 digits." };
  }
  if (!cleanSubject || cleanSubject.length < 3 || cleanSubject.length > 150) {
    return { success: false, error: "Subject must be between 3 and 150 characters." };
  }
  if (cleanDesc.length > 2000) {
    return { success: false, error: "Description must not exceed 2000 characters." };
  }

  const sanitizedMediaUrls: string[] = [];
  if (Array.isArray(mediaUrls)) {
    for (const url of mediaUrls.slice(0, 5)) {
      if (typeof url === "string") {
        if (!isValidHttpUrl(url)) {
          return { success: false, error: "Invalid media attachment URL. Only HTTP/HTTPS URLs are allowed." };
        }
        if (url.length <= 500) {
          sanitizedMediaUrls.push(url.trim());
        }
      }
    }
  }

  const rateLimitKey = `comp:${cleanBizId}:${cleanPhone}`;
  if (
    !checkRateLimit(rateLimitKey, 5, 10 * 60 * 1000) ||
    !(await sharedPublicFormLimitAllows(rateLimitKey, { maxRequests: 5, windowMs: 10 * 60 * 1000 }))
  ) {
    return { success: false, error: "Too many ticket submissions. Please wait before creating another ticket." };
  }

  const duplicateKey = `comp:${cleanBizId}:${cleanPhone}:${cleanSubject}`;
  if (checkDuplicateSubmission(duplicateKey, 30000)) {
    return { success: false, error: "Duplicate ticket submission detected. Please wait." };
  }

  try {
    const { db } = initializeAdmin();
    const bizSnap = await db.collection("businesses").doc(cleanBizId).get();
    if (!bizSnap.exists) {
      return { success: false, error: "Business not found." };
    }

    const bizData = bizSnap.data() || {};
    const formattedTicketId = `TKT-${Date.now().toString().slice(-6)}`;

    const complaintPayload = {
      ticketId: formattedTicketId,
      customerName: cleanName,
      customerPhone: cleanPhone,
      subject: cleanSubject,
      description: cleanDesc,
      category: String(category || "Service").trim().slice(0, 50),
      priority: String(priority || "medium").trim().slice(0, 20),
      branchLocation: String(branchLocation || "Main").trim().slice(0, 50),
      mediaUrls: sanitizedMediaUrls,
      businessId: cleanBizId,
      status: "new",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    const docRef = await db
      .collection("businesses")
      .doc(cleanBizId)
      .collection("complaints")
      .add(complaintPayload);

    await docRef.collection("timeline").add({
      action: "Ticket Created",
      note: "Customer submitted ticket via public support portal",
      by: cleanName,
      role: "customer",
      timestamp: FieldValue.serverTimestamp(),
    });

    if (bizData.ownerId) {
      await db
        .collection("businesses")
        .doc(cleanBizId)
        .collection("notifications")
        .add({
          businessId: cleanBizId,
          recipientId: bizData.ownerId,
          title: `New Ticket: ${formattedTicketId}`,
          message: `${cleanName}: ${cleanSubject.substring(0, 80)}`,
          type: "alert",
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }

    return { success: true, ticketId: formattedTicketId, docId: docRef.id };
  } catch (err: any) {
    console.error("[submitPublicComplaintAction] Error:", err);
    return { success: false, error: err.message || "Failed to submit complaint." };
  }
}

// --- TASK 6: PROJECT FINANCIAL SUMMARY PRIVACY ---

/**
 * Server Action: Fetch sanitized public project financial summary.
 * Strictly verifies that project has sharePublic == true.
 * Returns only aggregated customer revenue paid (credits) and sanitized milestone descriptions.
 * Never exposes debit expenses, staff payroll, vendor notes, or merchant cashbook entries.
 */
export async function getPublicProjectFinancialSummaryAction(input: {
  businessId: string;
  projectId: string;
}): Promise<{
  success: boolean;
  revenue?: number;
  creditTransactions?: Array<{ id: string; date: string; particulars: string; amount: number }>;
  error?: string;
}> {
  const cleanBizId = String(input.businessId || "").trim();
  const cleanProjId = String(input.projectId || "").trim();

  if (!cleanBizId || !cleanProjId) {
    return { success: false, error: "Missing business or project ID." };
  }

  try {
    const { db } = initializeAdmin();
    const projSnap = await db
      .collection("businesses")
      .doc(cleanBizId)
      .collection("projects")
      .doc(cleanProjId)
      .get();

    if (!projSnap.exists) {
      return { success: false, error: "Project not found." };
    }

    const projData = projSnap.data() || {};
    if (projData.sharePublic !== true) {
      return { success: false, error: "Project tracking is private." };
    }

    const cbSnap = await db
      .collection("businesses")
      .doc(cleanBizId)
      .collection("cashbook")
      .where("projectId", "==", cleanProjId)
      .where("type", "==", "credit")
      .get();

    let revenue = 0;
    const creditTransactions: Array<{ id: string; date: string; particulars: string; amount: number }> = [];
    for (const doc of cbSnap.docs) {
      const data = doc.data();
      const amt = parseFloat(data.amount);
      if (!isNaN(amt)) {
        revenue += amt;
      }
      creditTransactions.push({
        id: doc.id,
        date: String(data.date || ""),
        particulars: sanitizePublicParticulars(data.particulars),
        amount: isNaN(amt) ? 0 : amt,
      });
    }

    return { success: true, revenue, creditTransactions };
  } catch (err: any) {
    console.error("[getPublicProjectFinancialSummaryAction] Error:", err);
    return { success: false, error: err.message || "Failed to load financial summary." };
  }
}
