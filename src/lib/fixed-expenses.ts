import { FixedExpense } from "./mock-db";
import { escapeCsvCell } from "./staff-payroll";

export const DEFAULT_FIXED_EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Internet',
  'Salary',
  'Subscription',
  'Insurance',
  'EMI',
  'Other'
];

export function resolveFixedExpenseCategories(categories?: string[]): string[] {
  if (Array.isArray(categories) && categories.length > 0) {
    const cleaned = categories
      .map(c => (typeof c === 'string' ? c.trim() : ''))
      .filter(Boolean);
    if (cleaned.length > 0) {
      return Array.from(new Set(cleaned));
    }
  }
  return DEFAULT_FIXED_EXPENSE_CATEGORIES;
}

/**
 * Calculates next billing cycle due date
 */
export function advanceDueDate(currentDueDateStr: string, frequency: FixedExpense['frequency']): string {
  const base = new Date(currentDueDateStr || new Date().toISOString().split('T')[0]);
  const date = isNaN(base.getTime()) ? new Date() : new Date(base);
  
  if (frequency === 'Weekly') {
    date.setDate(date.getDate() + 7);
  } else if (frequency === 'Quarterly') {
    date.setMonth(date.getMonth() + 3);
  } else if (frequency === 'Yearly') {
    date.setFullYear(date.getFullYear() + 1);
  } else {
    // Monthly
    date.setMonth(date.getMonth() + 1);
  }
  return date.toISOString().split('T')[0];
}

/**
 * Checks whether an expense was paid in the current active cycle
 */
export function isPaidInCurrentCycle(exp: FixedExpense, today = new Date()): boolean {
  if (!exp.lastPaidDate) return false;
  const paid = new Date(exp.lastPaidDate);
  if (isNaN(paid.getTime())) return false;

  if (exp.frequency === 'Weekly') {
    const diffMs = today.getTime() - paid.getTime();
    return diffMs >= 0 && diffMs <= 7 * 86400000;
  } else if (exp.frequency === 'Quarterly') {
    const diffMs = today.getTime() - paid.getTime();
    return diffMs >= 0 && diffMs <= 92 * 86400000;
  } else if (exp.frequency === 'Yearly') {
    return paid.getFullYear() === today.getFullYear();
  } else {
    // Monthly
    return paid.getFullYear() === today.getFullYear() && paid.getMonth() === today.getMonth();
  }
}

export type LifecycleStatus = 'paid' | 'overdue' | 'due_soon' | 'scheduled' | 'paused';

/**
 * Determines expense lifecycle status
 */
export function getExpenseLifecycle(exp: FixedExpense, today = new Date()): {
  status: LifecycleStatus;
  label: string;
  badgeTone: 'default' | 'positive' | 'warning' | 'danger' | 'secondary';
  diffDays: number;
} {
  if (exp.status === 'Paused') {
    return { status: 'paused', label: 'Paused', badgeTone: 'secondary', diffDays: 0 };
  }

  if (isPaidInCurrentCycle(exp, today)) {
    return { status: 'paid', label: 'Paid this Month', badgeTone: 'positive', diffDays: 0 };
  }

  const todayStr = today.toISOString().split('T')[0];
  const due = new Date(exp.nextDueDate || todayStr);
  const current = new Date(todayStr);
  const diffDays = Math.ceil((due.getTime() - current.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return {
      status: 'overdue',
      label: `Overdue (${Math.abs(diffDays)}d ago)`,
      badgeTone: 'danger',
      diffDays,
    };
  } else if (diffDays <= 7) {
    return {
      status: 'due_soon',
      label: diffDays === 0 ? 'Due Today' : `Due in ${diffDays}d`,
      badgeTone: 'warning',
      diffDays,
    };
  } else {
    return {
      status: 'scheduled',
      label: `Due ${exp.nextDueDate}`,
      badgeTone: 'default',
      diffDays,
    };
  }
}

/**
 * Computes monthly normalized commitment for an expense
 */
export function computeMonthlyNormalized(amount: number, frequency: FixedExpense['frequency']): number {
  if (frequency === 'Weekly') return amount * 4.33;
  if (frequency === 'Quarterly') return amount / 3;
  if (frequency === 'Yearly') return amount / 12;
  return amount;
}

/**
 * Computes daily burn rate and break-even sales target
 */
export function computeFixedOverheadAnalytics(expenses: FixedExpense[], marginPct = 25, today = new Date()) {
  let monthlySum = 0;
  let paidSum = 0;
  let pendingSum = 0;
  let pCount = 0;
  let pendCount = 0;
  let pausedCount = 0;
  const overdue: FixedExpense[] = [];
  const dueSoon: FixedExpense[] = [];

  expenses.forEach((e) => {
    if (e.status === 'Paused') {
      pausedCount++;
      return;
    }

    const monthlyPortion = computeMonthlyNormalized(e.amount, e.frequency);
    monthlySum += monthlyPortion;

    const lifecycle = getExpenseLifecycle(e, today);
    if (lifecycle.status === 'paid') {
      paidSum += monthlyPortion;
      pCount++;
    } else {
      pendingSum += monthlyPortion;
      pendCount++;
      if (lifecycle.status === 'overdue') {
        overdue.push(e);
      } else if (lifecycle.status === 'due_soon') {
        dueSoon.push(e);
      }
    }
  });

  const totalMonthly = Math.round(monthlySum);
  const dailyBurnRate = Math.round(totalMonthly / 30);
  const marginRatio = Math.max(0.05, marginPct / 100);
  const breakEvenDailySales = Math.round(dailyBurnRate / marginRatio);

  return {
    totalMonthly,
    totalPaidThisMonth: Math.round(paidSum),
    totalPendingThisMonth: Math.round(pendingSum),
    paidCount: pCount,
    pendingCount: pendCount,
    activeCount: expenses.length - pausedCount,
    pausedCount,
    overdueExpenses: overdue,
    dueSoonExpenses: dueSoon,
    dailyBurnRate,
    breakEvenDailySales,
  };
}

export interface CategoryBreakdownItem {
  id: string;
  name: string;
  hindiLabel: string;
  amount: number;
  percentage: number;
  count: number;
  color: string;
  iconName: string;
}

/**
 * Groups fixed expenses into key visual categories for Pie Chart and budget distribution
 */
export function computeCategoryBreakdown(expenses: FixedExpense[]): CategoryBreakdownItem[] {
  const groups: Record<string, { name: string; hindiLabel: string; amount: number; count: number; color: string; iconName: string }> = {
    rent: { name: 'Rent & Facilities', hindiLabel: 'किराया व मेंटेनेंस', amount: 0, count: 0, color: '#3b82f6', iconName: 'Building2' },
    utilities: { name: 'Utilities', hindiLabel: 'बिजली, वाई-फाई व पानी', amount: 0, count: 0, color: '#f59e0b', iconName: 'Zap' },
    salaries: { name: 'Salaries & Retainers', hindiLabel: 'नियमित वेतन', amount: 0, count: 0, color: '#10b981', iconName: 'Briefcase' },
    emi_insurance: { name: 'EMIs & Insurance', hindiLabel: 'कर्ज़ और बीमा', amount: 0, count: 0, color: '#ec4899', iconName: 'Coins' },
    subscriptions: { name: 'Software & Subscriptions', hindiLabel: 'सॉफ्टवेयर व टूल्स', amount: 0, count: 0, color: '#8b5cf6', iconName: 'CreditCard' },
    other: { name: 'Other Overheads', hindiLabel: 'अन्य नियमित खर्च', amount: 0, count: 0, color: '#64748b', iconName: 'Notebook' },
  };

  let totalMonthly = 0;

  expenses.forEach(e => {
    if (e.status === 'Paused') return;
    const monthlyPortion = computeMonthlyNormalized(e.amount, e.frequency);
    totalMonthly += monthlyPortion;

    if (e.category === 'Rent') {
      groups.rent.amount += monthlyPortion;
      groups.rent.count++;
    } else if (e.category === 'Electricity' || e.category === 'Internet') {
      groups.utilities.amount += monthlyPortion;
      groups.utilities.count++;
    } else if (e.category === 'Salary') {
      groups.salaries.amount += monthlyPortion;
      groups.salaries.count++;
    } else if (e.category === 'EMI' || e.category === 'Insurance') {
      groups.emi_insurance.amount += monthlyPortion;
      groups.emi_insurance.count++;
    } else if (e.category === 'Subscription') {
      groups.subscriptions.amount += monthlyPortion;
      groups.subscriptions.count++;
    } else {
      groups.other.amount += monthlyPortion;
      groups.other.count++;
    }
  });

  return Object.entries(groups)
    .map(([id, g]) => ({
      id,
      name: g.name,
      hindiLabel: g.hindiLabel,
      amount: Math.round(g.amount),
      percentage: totalMonthly > 0 ? Math.round((g.amount / totalMonthly) * 100) : 0,
      count: g.count,
      color: g.color,
      iconName: g.iconName,
    }))
    .filter(g => g.count > 0 || g.amount > 0);
}

/**
 * Detects expenses that are configured for auto-posting and are pending for the current cycle
 */
export function getPendingAutoPostExpenses(expenses: FixedExpense[], today = new Date()): FixedExpense[] {
  return expenses.filter(e => {
    if (e.status === 'Paused' || !e.autoPost) return false;
    return !isPaidInCurrentCycle(e, today);
  });
}

/**
 * Builds a standardized, formula-safe CSV for Fixed Overhead Recurring Commitments
 */
export function buildFixedExpensesCsv(
  expenses: FixedExpense[],
  currencySymbol = "₹",
  today = new Date()
): string {
  const headers = [
    "Expense Name",
    "Category",
    `Amount (${currencySymbol})`,
    "Billing Frequency",
    `Monthly Normalized (${currencySymbol})`,
    "Cycle Status",
    "Next Due Date",
    "Payee / Vendor Name",
    "Payee Mobile",
    "Linked Bank Account",
    "Reference / Bill No",
    "Auto-Post",
    "Last Paid Date",
    "Notes"
  ];

  const rows = (expenses || []).map(exp => {
    const lifecycle = getExpenseLifecycle(exp, today);
    const monthlyNormalized = computeMonthlyNormalized(exp.amount, exp.frequency);

    return [
      exp.name || "",
      exp.category || "Other",
      Number(exp.amount || 0),
      exp.frequency || "Monthly",
      monthlyNormalized,
      lifecycle.label,
      exp.nextDueDate || "",
      exp.payeeName || "",
      exp.payeePhone || "",
      exp.bankAccountName || "Cash Counter",
      exp.referenceNo || "",
      exp.autoPost ? "Enabled (Auto)" : "Disabled (Manual)",
      exp.lastPaidDate || "Unpaid",
      exp.notes || ""
    ].map(escapeCsvCell).join(",");
  });

  const totalMonthly = (expenses || [])
    .filter(e => e.status !== "Paused")
    .reduce((sum, e) => sum + computeMonthlyNormalized(e.amount, e.frequency), 0);

  const totalPaid = (expenses || [])
    .filter(e => e.status !== "Paused" && isPaidInCurrentCycle(e, today))
    .reduce((sum, e) => sum + computeMonthlyNormalized(e.amount, e.frequency), 0);

  const summaryRow = [
    "TOTAL ACTIVE MONTHLY OUTFLOW",
    "",
    "",
    "",
    totalMonthly,
    `Paid: ${currencySymbol}${totalPaid} | Pending: ${currencySymbol}${totalMonthly - totalPaid}`,
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    ""
  ].map(escapeCsvCell).join(",");

  return [headers.map(escapeCsvCell).join(","), ...rows, "", summaryRow].join("\n");
}

