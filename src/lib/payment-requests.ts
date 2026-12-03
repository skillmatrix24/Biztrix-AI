/**
 * Enterprise Payment Requests Engine & Voucher Utilities
 * Handles multi-tier approvals, partial settlements, UPI deep-linking, and audit vouchers.
 */

export type PaymentRequestPriority = "low" | "normal" | "urgent";

export type PaymentRequestStatus = "pending" | "approved" | "partially_approved" | "rejected" | "cancelled";

export type PaymentMode = "Cash" | "UPI / QR" | "Bank Transfer (IMPS/NEFT)" | "Cheque";

export const PAYMENT_MODES: PaymentMode[] = [
  "Cash",
  "UPI / QR",
  "Bank Transfer (IMPS/NEFT)",
  "Cheque",
];

export const DEFAULT_DISBURSEMENT_ACCOUNTS = [
  "Cash in Hand (गल्ला / Petty Cash)",
  "Primary Current A/c (HDFC)",
  "SBI Business Account",
  "Business UPI QR",
  "ICICI Bank A/c",
];

export const EXPENSE_DEPARTMENTS = [
  "General Overhead & Utilities",
  "Kitchen & Pantry Supplies",
  "Store Maintenance & Repair",
  "Marketing & Customer Outreach",
  "Raw Materials & Inventory",
  "Staff Welfare & Petty Cash",
];

export type StaffRequestCategory =
  | "salary_advance"
  | "reimbursement"
  | "operational"
  | "other";

export const STAFF_REQUEST_CATEGORIES: {
  id: StaffRequestCategory;
  label: string;
  hindiLabel: string;
  description: string;
}[] = [
  {
    id: "salary_advance",
    label: "Salary Advance",
    hindiLabel: "वेतन अग्रिम (Advance)",
    description: "Advance payout against monthly wage, auto-deducted at payroll",
  },
  {
    id: "reimbursement",
    label: "Expense Reimbursement",
    hindiLabel: "खर्च प्रतिपूर्ति (Bill Claim)",
    description: "Claim company fuel, travel, tea/snacks, or client expenses",
  },
  {
    id: "operational",
    label: "Operational Fund",
    hindiLabel: "दैनिक कार्य फंड (Daily Cash)",
    description: "Emergency petty cash or urgent store operational expense",
  },
  {
    id: "other",
    label: "General Payment",
    hindiLabel: "अन्य भुगतान",
    description: "Other approved payment request to admin",
  },
];

export function getRequestCategoryLabel(category?: StaffRequestCategory | string): string {
  if (!category) return "General Payment";
  const found = STAFF_REQUEST_CATEGORIES.find((c) => c.id === category);
  return found ? found.label : "General Payment";
}

export interface PaymentRequestAuditEntry {
  action: "created" | "approved" | "partially_approved" | "rejected" | "updated" | "cancelled" | "deleted";
  byName: string;
  byUid: string;
  timestamp: string;
  note?: string;
  amount?: number;
  utr?: string;
}

export interface PaymentRequestItem {
  id: string;
  businessId: string;
  requesterId: string;
  requesterName: string;
  recipientType: "staff" | "vendor" | "direct_purchase";
  recipientId?: string;
  recipientName: string;
  recipientUpiId?: string;
  recipientBankDetails?: string;
  requestCategory?: StaffRequestCategory;
  amount: number;
  approvedAmount?: number;
  remainingAmount?: number;
  purpose: string;
  department?: string;
  priority: PaymentRequestPriority;
  preferredPaymentMode?: PaymentMode;
  disbursementAccount?: string;
  actualPaymentMode?: PaymentMode;
  utrNumber?: string;
  attachmentUrl?: string; // Base64 or cloud receipt photo
  attachmentName?: string;
  status: PaymentRequestStatus;
  createdAt: any;
  processedBy?: string;
  processedByName?: string;
  processedAt?: any;
  approvalNote?: string;
  auditTrail?: PaymentRequestAuditEntry[];
}

/**
 * Formats a clean deterministic Voucher Number (e.g. PV-2026-8F29A)
 */
export function generateVoucherNumber(id?: string, dateStr?: string): string {
  const year = dateStr ? new Date(dateStr).getFullYear() : new Date().getFullYear();
  const safeId = (id || "NEW").replace(/[^a-zA-Z0-9]/g, "").slice(-5).toUpperCase();
  return `PV-${year}-${safeId.padStart(5, "0")}`;
}

/**
 * Builds a universal UPI intent / deep link URI for instant Indian UPI payouts
 */
export function buildUpiDeepLink(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note?: string;
}): string {
  const { upiId, payeeName, amount, note = "Payment Payout" } = params;
  if (!upiId || !upiId.includes("@")) return "";
  const cleanAmount = Math.max(0, Number(amount) || 0).toFixed(2);
  const pa = encodeURIComponent(upiId.trim());
  const pn = encodeURIComponent(payeeName.trim() || "Recipient");
  const tn = encodeURIComponent(note.trim().slice(0, 50));
  return `upi://pay?pa=${pa}&pn=${pn}&am=${cleanAmount}&cu=INR&tn=${tn}`;
}

/**
 * Validates partial or full disbursement inputs
 */
export function validateDisbursementInput(params: {
  requestedAmount: number;
  approveAmount: number;
  paymentMode?: string;
  disbursementAccount?: string;
}): {
  valid: boolean;
  error?: string;
  status: "approved" | "partially_approved";
  approvedAmount: number;
  remainingAmount: number;
} {
  const { requestedAmount, approveAmount } = params;
  const cleanRequested = Math.max(0, Number(requestedAmount) || 0);
  const cleanApprove = Math.max(0, Number(approveAmount) || 0);

  if (cleanRequested <= 0) {
    return {
      valid: false,
      error: "Requested amount must be greater than zero.",
      status: "approved",
      approvedAmount: 0,
      remainingAmount: 0,
    };
  }

  if (cleanApprove <= 0) {
    return {
      valid: false,
      error: "Disbursement amount must be greater than zero.",
      status: "approved",
      approvedAmount: 0,
      remainingAmount: cleanRequested,
    };
  }

  if (cleanApprove > cleanRequested) {
    return {
      valid: false,
      error: `Disbursement amount cannot exceed requested amount (${cleanRequested}).`,
      status: "approved",
      approvedAmount: cleanRequested,
      remainingAmount: 0,
    };
  }

  const remaining = Math.max(0, cleanRequested - cleanApprove);
  const status: "approved" | "partially_approved" =
    remaining === 0 ? "approved" : "partially_approved";

  return {
    valid: true,
    status,
    approvedAmount: cleanApprove,
    remainingAmount: remaining,
  };
}

/**
 * Computes high-level KPI and financial statistics for Payment Requests
 */
export function computePaymentRequestAnalytics(requests: any[]): {
  totalCount: number;
  totalRequestedAmount: number;
  pendingCount: number;
  pendingAmount: number;
  approvedCount: number;
  approvedAmount: number;
  partiallyApprovedCount: number;
  partialRemainingAmount: number;
  rejectedCount: number;
  rejectedAmount: number;
  urgentCount: number;
} {
  const safeList = Array.isArray(requests) ? requests : [];

  let totalRequestedAmount = 0;
  let pendingCount = 0;
  let pendingAmount = 0;
  let approvedCount = 0;
  let approvedAmount = 0;
  let partiallyApprovedCount = 0;
  let partialRemainingAmount = 0;
  let rejectedCount = 0;
  let rejectedAmount = 0;
  let urgentCount = 0;

  for (const r of safeList) {
    const rawAmt = Math.max(0, Number(r.amount) || 0);
    const approvedAmt = Math.max(0, Number(r.approvedAmount ?? (r.status === "approved" ? rawAmt : 0)));
    const remainingAmt = Math.max(0, Number(r.remainingAmount ?? (r.status === "partially_approved" ? rawAmt - approvedAmt : 0)));

    totalRequestedAmount += rawAmt;

    if (r.priority === "urgent" && r.status === "pending") {
      urgentCount += 1;
    }

    if (r.status === "pending") {
      pendingCount += 1;
      pendingAmount += rawAmt;
    } else if (r.status === "approved") {
      approvedCount += 1;
      approvedAmount += approvedAmt > 0 ? approvedAmt : rawAmt;
    } else if (r.status === "partially_approved") {
      partiallyApprovedCount += 1;
      approvedAmount += approvedAmt;
      partialRemainingAmount += remainingAmt;
    } else if (r.status === "rejected") {
      rejectedCount += 1;
      rejectedAmount += rawAmt;
    }
  }

  return {
    totalCount: safeList.length,
    totalRequestedAmount,
    pendingCount,
    pendingAmount,
    approvedCount,
    approvedAmount,
    partiallyApprovedCount,
    partialRemainingAmount,
    rejectedCount,
    rejectedAmount,
    urgentCount,
  };
}

/**
 * Neutralizes Excel formula injection characters (=, +, -, @, \t, \r)
 */
function escapeCsvValue(val: unknown): string {
  if (val === null || val === undefined) return '""';
  let str = String(val).trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Builds downloadable CSV ledger of all payment requests
 */
export function buildPaymentRequestsCsv(requests: any[], currencySymbol = "₹"): string {
  const headers = [
    "Voucher No",
    "Request Date",
    "Requester",
    "Category",
    "Payee Type",
    "Payee Name",
    "Department",
    "Priority",
    `Requested Amount (${currencySymbol})`,
    `Approved Amount (${currencySymbol})`,
    `Remaining Balance (${currencySymbol})`,
    "Status",
    "Disbursed From Account",
    "Payment Mode",
    "UTR / Ref No",
    "Purpose / Note",
    "Processed By",
  ];

  const rows = (requests || []).map((req) => {
    const voucherNo = generateVoucherNumber(req.id, req.createdAt?.toDate?.()?.toISOString());
    const dateStr = req.createdAt?.toDate?.()
      ? req.createdAt.toDate().toLocaleDateString("en-IN")
      : "Recently";
    const statusLabel =
      req.status === "approved"
        ? "Settled (Approved)"
        : req.status === "partially_approved"
        ? "Partially Paid"
        : req.status === "rejected"
        ? "Rejected"
        : req.status === "cancelled"
        ? "Cancelled"
        : "Pending Approval";

    return [
      escapeCsvValue(voucherNo),
      escapeCsvValue(dateStr),
      escapeCsvValue(req.requesterName || "Team"),
      escapeCsvValue(getRequestCategoryLabel(req.requestCategory)),
      escapeCsvValue(req.recipientType?.replace("_", " ") || "Direct"),
      escapeCsvValue(req.recipientName || "Unknown"),
      escapeCsvValue(req.department || "General"),
      escapeCsvValue(req.priority || "normal"),
      escapeCsvValue(Number(req.amount || 0).toFixed(2)),
      escapeCsvValue(Number(req.approvedAmount ?? (req.status === "approved" ? req.amount : 0)).toFixed(2)),
      escapeCsvValue(Number(req.remainingAmount || 0).toFixed(2)),
      escapeCsvValue(statusLabel),
      escapeCsvValue(req.disbursementAccount || "-"),
      escapeCsvValue(req.actualPaymentMode || req.preferredPaymentMode || "-"),
      escapeCsvValue(req.utrNumber || "-"),
      escapeCsvValue(req.purpose || ""),
      escapeCsvValue(req.processedByName || "-"),
    ].join(",");
  });

  return [headers.join(","), ...rows].join("\n");
}

/**
 * Checks if a payment request belongs to the current user (either as requester or recipient)
 */
export function isStaffSelfRequest(req: any, currentUserId?: string | null): boolean {
  if (!currentUserId || !req) return false;
  return req.requesterId === currentUserId || req.recipientId === currentUserId;
}

/**
 * Strict row-level data isolation:
 * - Admin or authorized executive sees all requests across the organization.
 * - Regular staff or members see ONLY their own requests (where they requested or are recipient).
 */
export function filterRequestsForUser(
  requests: any[],
  isAdmin: boolean,
  currentUserId?: string | null
): any[] {
  const safeList = Array.isArray(requests) ? requests : [];
  if (isAdmin) return safeList;
  if (!currentUserId) return [];
  return safeList.filter((r) => isStaffSelfRequest(r, currentUserId));
}

/**
 * Access permissions check for managing a payment request:
 * - Admin can approve/reject any pending request, and delete any request.
 * - Staff can cancel/withdraw their own pending request.
 */
export function canUserManagePaymentRequest(
  isAdmin: boolean,
  req: any,
  currentUserId?: string | null
): {
  canApprove: boolean;
  canReject: boolean;
  canDelete: boolean;
  canCancel: boolean;
} {
  if (!req) {
    return {
      canApprove: false,
      canReject: false,
      canDelete: false,
      canCancel: false,
    };
  }

  const isPending = req.status === "pending";
  const isSelf = isStaffSelfRequest(req, currentUserId);

  return {
    canApprove: isAdmin && isPending,
    canReject: isAdmin && isPending,
    canDelete: isAdmin,
    canCancel: isSelf && isPending,
  };
}
