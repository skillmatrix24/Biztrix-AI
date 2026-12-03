import test from "node:test";
import assert from "node:assert/strict";
import {
  generateVoucherNumber,
  buildUpiDeepLink,
  validateDisbursementInput,
  computePaymentRequestAnalytics,
  buildPaymentRequestsCsv,
  getRequestCategoryLabel,
  isStaffSelfRequest,
  filterRequestsForUser,
  canUserManagePaymentRequest,
} from "./payment-requests";

test("generateVoucherNumber: generates clean uppercase year voucher numbers", () => {
  const v1 = generateVoucherNumber("req_abc123", "2026-05-10T10:00:00Z");
  assert.equal(v1, "PV-2026-BC123");

  const v2 = generateVoucherNumber("789");
  assert.equal(v2, `PV-${new Date().getFullYear()}-00789`);
});

test("buildUpiDeepLink: builds encoded intent link or empty string if invalid", () => {
  const link = buildUpiDeepLink({
    upiId: "vendor@oksbi",
    payeeName: "Sharma Traders",
    amount: 15400.5,
    note: "Advance Cement Bill",
  });
  assert.match(link, /^upi:\/\/pay\?/);
  assert.match(link, /pa=vendor%40oksbi/);
  assert.match(link, /am=15400.50/);
  assert.match(link, /cu=INR/);

  // Invalid upiId without @
  const empty = buildUpiDeepLink({
    upiId: "invalid-id",
    payeeName: "Test",
    amount: 100,
  });
  assert.equal(empty, "");
});

test("validateDisbursementInput: handles full approval, partial approval, and overflow validation", () => {
  // Full approval
  const full = validateDisbursementInput({
    requestedAmount: 10000,
    approveAmount: 10000,
  });
  assert.equal(full.valid, true);
  assert.equal(full.status, "approved");
  assert.equal(full.approvedAmount, 10000);
  assert.equal(full.remainingAmount, 0);

  // Partial approval
  const partial = validateDisbursementInput({
    requestedAmount: 10000,
    approveAmount: 4000,
  });
  assert.equal(partial.valid, true);
  assert.equal(partial.status, "partially_approved");
  assert.equal(partial.approvedAmount, 4000);
  assert.equal(partial.remainingAmount, 6000);

  // Over-limit error
  const overflow = validateDisbursementInput({
    requestedAmount: 10000,
    approveAmount: 12000,
  });
  assert.equal(overflow.valid, false);
  assert.match(overflow.error || "", /cannot exceed/);

  // Negative/zero
  const zero = validateDisbursementInput({
    requestedAmount: 10000,
    approveAmount: 0,
  });
  assert.equal(zero.valid, false);
});

test("computePaymentRequestAnalytics: accurately calculates breakdown across statuses", () => {
  const sampleData = [
    { amount: 5000, status: "pending", priority: "urgent" },
    { amount: 3000, status: "pending", priority: "normal" },
    { amount: 10000, approvedAmount: 10000, status: "approved", priority: "normal" },
    { amount: 8000, approvedAmount: 5000, remainingAmount: 3000, status: "partially_approved", priority: "urgent" },
    { amount: 2000, status: "rejected", priority: "low" },
  ];

  const stats = computePaymentRequestAnalytics(sampleData);
  assert.equal(stats.totalCount, 5);
  assert.equal(stats.totalRequestedAmount, 28000);
  assert.equal(stats.pendingCount, 2);
  assert.equal(stats.pendingAmount, 8000);
  assert.equal(stats.approvedCount, 1);
  assert.equal(stats.partiallyApprovedCount, 1);
  assert.equal(stats.approvedAmount, 15000); // 10000 + 5000
  assert.equal(stats.partialRemainingAmount, 3000);
  assert.equal(stats.rejectedCount, 1);
  assert.equal(stats.rejectedAmount, 2000);
  assert.equal(stats.urgentCount, 1); // pending urgent only
});

test("buildPaymentRequestsCsv: neutralizes formulas and generates clean header rows", () => {
  const sample = [
    {
      id: "req_1",
      requesterName: "=SUM(A1:A10)",
      requestCategory: "salary_advance",
      recipientType: "staff",
      recipientName: "Safe Staff",
      department: "Kitchen Supplies",
      priority: "urgent",
      amount: 4500,
      approvedAmount: 4500,
      status: "approved",
      disbursementAccount: "Primary Current A/c (HDFC)",
      actualPaymentMode: "UPI / QR",
      utrNumber: "UPI1234567890",
      purpose: "Advance against salary",
      processedByName: "Admin",
    },
  ];

  const csv = buildPaymentRequestsCsv(sample, "₹");
  assert.match(csv, /Voucher No,Request Date,Requester,Category,Payee Type/);
  assert.match(csv, /"'=SUM\(A1:A10\)"/); // Formula injection neutralized
  assert.match(csv, /"Salary Advance"/);
  assert.match(csv, /"Safe Staff"/);
  assert.match(csv, /"UPI1234567890"/);
});

test("getRequestCategoryLabel: returns formatted label for known and unknown categories", () => {
  assert.equal(getRequestCategoryLabel("salary_advance"), "Salary Advance");
  assert.equal(getRequestCategoryLabel("reimbursement"), "Expense Reimbursement");
  assert.equal(getRequestCategoryLabel("operational"), "Operational Fund");
  assert.equal(getRequestCategoryLabel("other"), "General Payment");
  assert.equal(getRequestCategoryLabel(undefined), "General Payment");
});

test("isStaffSelfRequest: matches either requesterId or recipientId", () => {
  const req1 = { requesterId: "user_123", recipientId: "user_456" };
  assert.equal(isStaffSelfRequest(req1, "user_123"), true);
  assert.equal(isStaffSelfRequest(req1, "user_456"), true);
  assert.equal(isStaffSelfRequest(req1, "user_789"), false);
  assert.equal(isStaffSelfRequest(req1, null), false);
  assert.equal(isStaffSelfRequest(null, "user_123"), false);
});

test("filterRequestsForUser: admin sees all, regular staff sees only self requests", () => {
  const requests = [
    { id: "r1", requesterId: "staff_1", recipientId: "staff_1" },
    { id: "r2", requesterId: "staff_2", recipientId: "staff_2" },
    { id: "r3", requesterId: "admin_1", recipientId: "vendor_1" },
  ];

  // Admin sees all 3
  const adminView = filterRequestsForUser(requests, true, "admin_1");
  assert.equal(adminView.length, 3);

  // Staff 1 sees only r1
  const staff1View = filterRequestsForUser(requests, false, "staff_1");
  assert.equal(staff1View.length, 1);
  assert.equal(staff1View[0].id, "r1");

  // Staff 2 sees only r2
  const staff2View = filterRequestsForUser(requests, false, "staff_2");
  assert.equal(staff2View.length, 1);
  assert.equal(staff2View[0].id, "r2");

  // Unauthenticated sees empty
  const unauthView = filterRequestsForUser(requests, false, null);
  assert.equal(unauthView.length, 0);
});

test("canUserManagePaymentRequest: verifies role-based permissions for approve, reject, delete and cancel", () => {
  const pendingSelf = { id: "p1", status: "pending", requesterId: "staff_1", recipientId: "staff_1" };
  const approvedSelf = { id: "p2", status: "approved", requesterId: "staff_1", recipientId: "staff_1" };
  const otherPending = { id: "p3", status: "pending", requesterId: "staff_2", recipientId: "staff_2" };

  // Admin on pending: can approve, can reject, can delete, cannot cancel as non-self
  const adminPerms = canUserManagePaymentRequest(true, pendingSelf, "admin_1");
  assert.equal(adminPerms.canApprove, true);
  assert.equal(adminPerms.canReject, true);
  assert.equal(adminPerms.canDelete, true);
  assert.equal(adminPerms.canCancel, false);

  // Admin on approved: cannot approve/reject, can delete
  const adminApprovedPerms = canUserManagePaymentRequest(true, approvedSelf, "admin_1");
  assert.equal(adminApprovedPerms.canApprove, false);
  assert.equal(adminApprovedPerms.canReject, false);
  assert.equal(adminApprovedPerms.canDelete, true);

  // Staff on own pending: cannot approve, cannot reject, cannot delete, CAN cancel
  const staffSelfPerms = canUserManagePaymentRequest(false, pendingSelf, "staff_1");
  assert.equal(staffSelfPerms.canApprove, false);
  assert.equal(staffSelfPerms.canReject, false);
  assert.equal(staffSelfPerms.canDelete, false);
  assert.equal(staffSelfPerms.canCancel, true);

  // Staff on own approved: CANNOT cancel or delete
  const staffApprovedPerms = canUserManagePaymentRequest(false, approvedSelf, "staff_1");
  assert.equal(staffApprovedPerms.canCancel, false);
  assert.equal(staffApprovedPerms.canDelete, false);

  // Staff on colleague's request: CANNOT cancel
  const staffOtherPerms = canUserManagePaymentRequest(false, otherPending, "staff_1");
  assert.equal(staffOtherPerms.canCancel, false);
  assert.equal(staffOtherPerms.canDelete, false);
});
