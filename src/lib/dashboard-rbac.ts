/**
 * Dashboard RBAC Tier Resolution & Widget Visibility Engine
 * 
 * Classifies dashboard access into 3 distinct operational tiers:
 * - 'executive' (Tier A): Full business oversight (Admin, Owner, MD, General Manager).
 * - 'operational' (Tier B): Departmental managers (Storekeeper, Sales Manager, Cashier, Supervisor)
 *   filtered strictly by their permitted modules and deep rules.
 * - 'self_service' (Tier C): Ground staff, cooks, helpers, technicians, and members who only see
 *   their personal workspace (Attendance, Assigned Tasks, My Payment Requests).
 */

import type { RbacAccessLevel, RbacDeepRules } from "./staff-payroll";

export type DashboardTier = "executive" | "operational" | "self_service";

export interface DashboardRoleContext {
  activeRole: string;
  isAdmin: boolean;
  isPlatformOwner?: boolean;
  isBusinessOwner?: boolean;
  getAccessLevel: (moduleName: string) => RbacAccessLevel;
  canAccess: (moduleName: string) => boolean;
  deepRules?: Partial<RbacDeepRules> | null;
}

export interface DashboardVisibleSections {
  canViewExecutiveBrief: boolean;
  canViewTeamPulse: boolean;
  canViewRevenue: boolean;
  canViewProfitAndMargin: boolean;
  canViewCashbookAndBalances: boolean;
  canViewInventory: boolean;
  canViewCostPrice: boolean;
  canViewSalesAndOrders: boolean;
  canViewCrm: boolean;
  canViewOperationsTasks: boolean;
  canViewCustomerCare: boolean;
  canViewSolar: boolean;
  canViewProperty: boolean;
}

/**
 * Normalizes role string for comparison
 */
export function normalizeDashboardRole(role?: string | null): string {
  if (!role) return "staff";
  return role.trim().toLowerCase().replace(/[\s_-]+/g, "");
}

/**
 * Determines whether a role is strictly ground staff / self-service only
 */
export function isGroundStaffRole(role?: string | null): boolean {
  const clean = normalizeDashboardRole(role);
  const staffRoleTokens = [
    "staff",
    "member",
    "technician",
    "helper",
    "cook",
    "chef",
    "kitchen",
    "cleaning",
    "housekeeping",
    "utility",
    "delivery",
    "driver",
    "waiter",
    "steward",
    "panipuri",
    "allrounder",
    "chcommis",
    "tnhelper",
    "tncommis",
    "tcdp",
    "chcdp",
    "incdp",
    "southindian",
    "indianchef",
    "chinesechef",
    "contichef",
    "tandoorchef",
  ];

  return staffRoleTokens.some((token) => clean.includes(token));
}

/**
 * Resolves which tier of dashboard should be rendered for the user
 */
export function resolveDashboardTier(context: DashboardRoleContext): DashboardTier {
  const { activeRole, isAdmin, isPlatformOwner, isBusinessOwner, getAccessLevel, canAccess } = context;

  // 1. Direct Admin / Owner privileges always get Tier A (Executive)
  if (isAdmin || isPlatformOwner || isBusinessOwner) {
    return "executive";
  }

  const cleanRole = normalizeDashboardRole(activeRole);
  const executiveRoleKeys = ["admin", "superadmin", "owner", "md", "generalmanager", "gm", "director"];
  if (executiveRoleKeys.includes(cleanRole)) {
    return "executive";
  }

  // 2. Check if user has explicit 'full' access to Executive KPIs and Accounting
  const kpiLevel = getAccessLevel("Dashboard & Executive KPIs");
  const accountingLevel = getAccessLevel("Accounting, Ledgers & Cashbook");

  if (kpiLevel === "full" && accountingLevel !== "none") {
    return "executive";
  }

  // 3. Check if user has managerial access to ANY departmental/operational module
  const hasBillingAccess = canAccess("Billing (POS) & Invoice Checkout");
  const hasInvoicesAccess = canAccess("Invoices, Receipts & E-Way Bills");
  const hasCrmAccess = canAccess("Sales CRM & Lead Pipeline");
  const hasInventoryAccess = canAccess("Inventory & Stock Adjustments");
  const hasAccountingAccess = accountingLevel !== "none";
  const hasPayrollAccess = canAccess("Staff Payroll & Wage Payouts");
  const hasSupportAccess = canAccess("Customer Care & Support Desk");

  const hasAnyOperationalModule =
    hasBillingAccess ||
    hasInvoicesAccess ||
    hasCrmAccess ||
    hasInventoryAccess ||
    hasAccountingAccess ||
    hasPayrollAccess ||
    hasSupportAccess;

  // If role is ground staff and has no managerial module access, default to Tier C (Self-Service)
  if (!hasAnyOperationalModule || kpiLevel === "none") {
    return "self_service";
  }

  // If they have access to at least one operational module and dashboard isn't completely 'none'
  return "operational";
}

/**
 * Resolves section-level visibility flags for Tier A and Tier B
 */
export function resolveDashboardVisibleSections(
  tier: DashboardTier,
  context: DashboardRoleContext
): DashboardVisibleSections {
  const { canAccess, deepRules } = context;

  if (tier === "executive") {
    return {
      canViewExecutiveBrief: true,
      canViewTeamPulse: true,
      canViewRevenue: !deepRules?.hideDailyRevenue,
      canViewProfitAndMargin: !deepRules?.hideProfitMargin,
      canViewCashbookAndBalances: true,
      canViewInventory: true,
      canViewCostPrice: !deepRules?.hideCostPrice,
      canViewSalesAndOrders: true,
      canViewCrm: true,
      canViewOperationsTasks: true,
      canViewCustomerCare: true,
      canViewSolar: true,
      canViewProperty: true,
    };
  }

  if (tier === "self_service") {
    return {
      canViewExecutiveBrief: false,
      canViewTeamPulse: false,
      canViewRevenue: false,
      canViewProfitAndMargin: false,
      canViewCashbookAndBalances: false,
      canViewInventory: false,
      canViewCostPrice: false,
      canViewSalesAndOrders: false,
      canViewCrm: false,
      canViewOperationsTasks: true, // Only own tasks
      canViewCustomerCare: false,
      canViewSolar: false,
      canViewProperty: false,
    };
  }

  // Tier B: Departmental Operational View
  const hasAccounting = canAccess("Accounting, Ledgers & Cashbook");
  const hasBilling = canAccess("Billing (POS) & Invoice Checkout");
  const hasInvoices = canAccess("Invoices, Receipts & E-Way Bills");
  const hasQuotes = canAccess("Quotations & Estimates");
  const hasInventory = canAccess("Inventory & Stock Adjustments");
  const hasCrm = canAccess("Sales CRM & Lead Pipeline");
  const hasPayroll = canAccess("Staff Payroll & Wage Payouts");
  const hasSupport = canAccess("Customer Care & Support Desk");

  return {
    canViewExecutiveBrief: false, // Managers see KPIs but no high-level strategic executive brief
    canViewTeamPulse: hasPayroll,
    canViewRevenue: (hasBilling || hasInvoices || hasAccounting) && !deepRules?.hideDailyRevenue,
    canViewProfitAndMargin: hasAccounting && !deepRules?.hideProfitMargin,
    canViewCashbookAndBalances: hasAccounting,
    canViewInventory: hasInventory,
    canViewCostPrice: hasInventory && !deepRules?.hideCostPrice,
    canViewSalesAndOrders: hasBilling || hasInvoices || hasQuotes,
    canViewCrm: hasCrm,
    canViewOperationsTasks: true,
    canViewCustomerCare: hasSupport,
    canViewSolar: true,
    canViewProperty: true,
  };
}
