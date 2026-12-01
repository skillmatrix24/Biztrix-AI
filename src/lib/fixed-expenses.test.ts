import test from "node:test";
import assert from "node:assert/strict";
import { 
  advanceDueDate, 
  isPaidInCurrentCycle, 
  getExpenseLifecycle, 
  computeMonthlyNormalized, 
  computeFixedOverheadAnalytics,
  computeCategoryBreakdown,
  resolveFixedExpenseCategories,
  buildFixedExpensesCsv
} from "./fixed-expenses";
import { FixedExpense } from "./mock-db";

test("Fixed Expenses: advanceDueDate handles all frequencies accurately", () => {
  // Weekly
  assert.equal(advanceDueDate("2024-03-01", "Weekly"), "2024-03-08");
  // Monthly
  assert.equal(advanceDueDate("2024-03-05", "Monthly"), "2024-04-05");
  // Quarterly
  assert.equal(advanceDueDate("2024-01-15", "Quarterly"), "2024-04-15");
  // Yearly
  assert.equal(advanceDueDate("2024-02-10", "Yearly"), "2025-02-10");
});

test("Fixed Expenses: isPaidInCurrentCycle detects payments correctly", () => {
  const referenceDate = new Date("2024-03-15T12:00:00Z");

  const monthlyPaid: FixedExpense = {
    id: "fe1",
    tenantId: "t1",
    name: "Shop Rent",
    amount: 25000,
    category: "Rent",
    frequency: "Monthly",
    startDate: "2024-01-01",
    nextDueDate: "2024-04-01",
    status: "Active",
    lastPaidDate: "2024-03-02",
  };
  assert.equal(isPaidInCurrentCycle(monthlyPaid, referenceDate), true);

  const monthlyUnpaid: FixedExpense = {
    ...monthlyPaid,
    lastPaidDate: "2024-02-02",
  };
  assert.equal(isPaidInCurrentCycle(monthlyUnpaid, referenceDate), false);

  const weeklyPaid: FixedExpense = {
    id: "fe2",
    tenantId: "t1",
    name: "Staff Chai & Snacks",
    amount: 1500,
    category: "Other",
    frequency: "Weekly",
    startDate: "2024-01-01",
    nextDueDate: "2024-03-20",
    status: "Active",
    lastPaidDate: "2024-03-12", // 3 days ago
  };
  assert.equal(isPaidInCurrentCycle(weeklyPaid, referenceDate), true);
});

test("Fixed Expenses: getExpenseLifecycle identifies overdue, due soon, and scheduled", () => {
  const referenceDate = new Date("2024-03-15T00:00:00Z");

  // Overdue
  const overdueExp: FixedExpense = {
    id: "fe-overdue",
    tenantId: "t1",
    name: "Commercial Electricity",
    amount: 5000,
    category: "Electricity",
    frequency: "Monthly",
    startDate: "2024-01-01",
    nextDueDate: "2024-03-10", // 5 days past
    status: "Active",
  };
  const overdueLifecycle = getExpenseLifecycle(overdueExp, referenceDate);
  assert.equal(overdueLifecycle.status, "overdue");
  assert.equal(overdueLifecycle.badgeTone, "danger");

  // Due Soon (within 7 days)
  const dueSoonExp: FixedExpense = {
    id: "fe-duesoon",
    tenantId: "t1",
    name: "Fiber Internet",
    amount: 1200,
    category: "Internet",
    frequency: "Monthly",
    startDate: "2024-01-01",
    nextDueDate: "2024-03-18", // 3 days away
    status: "Active",
  };
  const dueSoonLifecycle = getExpenseLifecycle(dueSoonExp, referenceDate);
  assert.equal(dueSoonLifecycle.status, "due_soon");
  assert.equal(dueSoonLifecycle.badgeTone, "warning");

  // Paused
  const pausedExp: FixedExpense = {
    ...dueSoonExp,
    status: "Paused",
  };
  assert.equal(getExpenseLifecycle(pausedExp, referenceDate).status, "paused");
});

test("Fixed Expenses: computeFixedOverheadAnalytics computes burn rate and break-even sales", () => {
  const referenceDate = new Date("2024-03-15T00:00:00Z");

  const sampleExpenses: FixedExpense[] = [
    {
      id: "fe1",
      tenantId: "t1",
      name: "Shop Rent",
      amount: 30000,
      category: "Rent",
      frequency: "Monthly",
      startDate: "2024-01-01",
      nextDueDate: "2024-04-01",
      status: "Active",
      lastPaidDate: "2024-03-01", // Paid this month
    },
    {
      id: "fe2",
      tenantId: "t1",
      name: "Insurance",
      amount: 12000, // 12000 / 12 = 1000/mo
      category: "Insurance",
      frequency: "Yearly",
      startDate: "2024-01-01",
      nextDueDate: "2024-03-10", // Overdue
      status: "Active",
    },
  ];

  const analytics = computeFixedOverheadAnalytics(sampleExpenses, 25, referenceDate);

  // Total monthly = 30000 + 1000 = 31000
  assert.equal(analytics.totalMonthly, 31000);
  assert.equal(analytics.paidCount, 1);
  assert.equal(analytics.pendingCount, 1);
  assert.equal(analytics.overdueExpenses.length, 1);

  // Daily burn rate = 31000 / 30 = 1033
  assert.equal(analytics.dailyBurnRate, 1033);

  // Break even daily sales at 25% margin = 1033 / 0.25 = 4132
  assert.equal(analytics.breakEvenDailySales, 4132);
});

test("Fixed Expenses: computeCategoryBreakdown maps categories to visual groups", () => {
  const sampleExpenses: FixedExpense[] = [
    { id: "1", tenantId: "t1", name: "Shop Rent", amount: 20000, category: "Rent", frequency: "Monthly", startDate: "2024-01-01", nextDueDate: "2024-04-01", status: "Active" },
    { id: "2", tenantId: "t1", name: "Power", amount: 3000, category: "Electricity", frequency: "Monthly", startDate: "2024-01-01", nextDueDate: "2024-04-01", status: "Active" },
    { id: "3", tenantId: "t1", name: "SaaS", amount: 2000, category: "Subscription", frequency: "Monthly", startDate: "2024-01-01", nextDueDate: "2024-04-01", status: "Active" },
  ];

  const breakdown = computeCategoryBreakdown(sampleExpenses);
  assert.equal(breakdown.length, 3);
  const rentGroup = breakdown.find(b => b.id === "rent");
  assert.ok(rentGroup);
  assert.equal(rentGroup.amount, 20000);
  // Total = 25000, rent% = 20000/25000 = 80%
  assert.equal(rentGroup.percentage, 80);
});

test("Fixed Expenses: resolveFixedExpenseCategories falls back to defaults or returns custom unique categories", () => {
  const fallback = resolveFixedExpenseCategories();
  assert.equal(fallback.length, 8);
  assert.ok(fallback.includes("Rent"));
  assert.ok(fallback.includes("Other"));

  const custom = resolveFixedExpenseCategories(["Rent", "Marketing", "Legal", "Rent", ""]);
  assert.deepEqual(custom, ["Rent", "Marketing", "Legal"]);
});

test("Fixed Expenses: buildFixedExpensesCsv generates formula-safe CSV with columns and totals", () => {
  const sampleExpenses: FixedExpense[] = [
    {
      id: "fe1",
      tenantId: "t1",
      name: 'Main "HQ" Rent',
      amount: 40000,
      category: "Rent",
      frequency: "Monthly",
      startDate: "2024-01-01",
      nextDueDate: "2024-04-01",
      status: "Active",
      payeeName: "Mr. Sharma",
      payeePhone: "9876543210",
      bankAccountName: "HDFC Current",
      referenceNo: "AGR-101",
      autoPost: true,
    },
    {
      id: "fe2",
      tenantId: "t1",
      name: "=SUM(A1:A5)",
      amount: 5000,
      category: "Electricity",
      frequency: "Monthly",
      startDate: "2024-01-01",
      nextDueDate: "2024-04-01",
      status: "Active",
    }
  ];

  const csv = buildFixedExpensesCsv(sampleExpenses, "₹");
  assert.match(csv, /Expense Name,Category/);
  assert.match(csv, /"Main ""HQ"" Rent"/);
  // Formula injection check: =SUM should be prefixed with single quote
  assert.match(csv, /'=SUM\(A1:A5\)/);
  assert.match(csv, /TOTAL ACTIVE MONTHLY OUTFLOW/);
});

test("Fixed Expenses: detectRecurringCandidates extracts real cashbook commitments", () => {
  const { detectRecurringCandidates } = require("./fixed-expenses");

  const cashbookDebits = [
    {
      id: "cb1",
      type: "debit",
      amount: 25000,
      particulars: "Shop Rent (Ground Floor)",
      category: "Rent",
      paymentMode: "Bank Transfer",
      bankAccount: "HDFC Current",
      date: "2024-03-05"
    },
    {
      id: "cb2",
      type: "debit",
      amount: 4200,
      particulars: "Commercial Electricity Bill",
      category: "Electricity",
      paymentMode: "UPI",
      date: "2024-03-10"
    },
    {
      id: "cb3",
      type: "credit",
      amount: 50000,
      particulars: "Customer Payment - Amit",
      category: "Sales"
    },
    {
      id: "cb4",
      type: "debit",
      amount: 1500,
      particulars: "Office Airtel Fiber Internet",
      category: "Internet",
      paymentMode: "UPI",
      date: "2024-03-12"
    }
  ];

  // If Shop Rent already exists in overheads, it should be excluded
  const existing = [
    {
      id: "fe1",
      name: "Shop Rent",
      amount: 25000,
      category: "Rent",
      frequency: "Monthly",
      startDate: "2024-01-01",
      nextDueDate: "2024-04-01",
      status: "Active"
    }
  ];

  const candidates = detectRecurringCandidates(cashbookDebits, existing);
  assert.equal(candidates.length, 2);
  const names = candidates.map((c: any) => c.name);
  assert.ok(names.includes("Commercial Electricity Bill"));
  assert.ok(names.includes("Office Airtel Fiber Internet"));
  assert.ok(!names.includes("Shop Rent"));
});


