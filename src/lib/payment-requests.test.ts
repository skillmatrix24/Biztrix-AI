import test from "node:test";
import assert from "node:assert/strict";
import {
  generateVoucherNumber,
  buildUpiDeepLink,
  validateDisbursementInput,
  computePaymentRequestAnalytics,
  buildPaymentRequestsCsv,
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
      recipientType: "vendor",
      recipientName: "Safe Vendor",
      department: "Kitchen Supplies",
      priority: "urgent",
      amount: 4500,
      approvedAmount: 4500,
      status: "approved",
      disbursementAccount: "Primary Current A/c (HDFC)",
      actualPaymentMode: "UPI / QR",
      utrNumber: "UPI1234567890",
      purpose: "Urgent Gas Cylinders",
      processedByName: "Admin",
    },
  ];

  const csv = buildPaymentRequestsCsv(sample, "₹");
  assert.match(csv, /Voucher No,Request Date/);
  assert.match(csv, /"'=SUM\(A1:A10\)"/); // Formula injection neutralized
  assert.match(csv, /"Safe Vendor"/);
  assert.match(csv, /"UPI1234567890"/);
});
