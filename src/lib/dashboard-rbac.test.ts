import { test } from "node:test";
import assert from "node:assert/strict";
import {
  resolveDashboardTier,
  resolveDashboardVisibleSections,
  normalizeDashboardRole,
  isGroundStaffRole,
  type DashboardRoleContext,
} from "./dashboard-rbac";

test("normalizeDashboardRole: cleans and lowercases role strings", () => {
  assert.equal(normalizeDashboardRole("Store Keeper"), "storekeeper");
  assert.equal(normalizeDashboardRole("Sales Executive "), "salesexecutive");
  assert.equal(normalizeDashboardRole("CH_COMMIS_1"), "chcommis1");
  assert.equal(normalizeDashboardRole(null), "staff");
});

test("isGroundStaffRole: identifies worker and kitchen staff correctly", () => {
  assert.equal(isGroundStaffRole("Indian Chef"), true);
  assert.equal(isGroundStaffRole("Cook"), true);
  assert.equal(isGroundStaffRole("Panipuri Helper"), true);
  assert.equal(isGroundStaffRole("Technician"), true);
  assert.equal(isGroundStaffRole("Member"), true);
  assert.equal(isGroundStaffRole("Housekeeping"), true);
  assert.equal(isGroundStaffRole("Admin"), false);
  assert.equal(isGroundStaffRole("Storekeeper"), false);
  assert.equal(isGroundStaffRole("Accountant"), false);
});

test("resolveDashboardTier: resolves Admin, MD, and Owners as Executive (Tier A)", () => {
  const adminCtx: DashboardRoleContext = {
    activeRole: "admin",
    isAdmin: true,
    getAccessLevel: () => "full",
    canAccess: () => true,
  };
  assert.equal(resolveDashboardTier(adminCtx), "executive");

  const mdCtx: DashboardRoleContext = {
    activeRole: "MD",
    isAdmin: false,
    getAccessLevel: () => "full",
    canAccess: () => true,
  };
  assert.equal(resolveDashboardTier(mdCtx), "executive");

  const ownerCtx: DashboardRoleContext = {
    activeRole: "custom_owner",
    isAdmin: false,
    isBusinessOwner: true,
    getAccessLevel: () => "full",
    canAccess: () => true,
  };
  assert.equal(resolveDashboardTier(ownerCtx), "executive");
});

test("resolveDashboardTier: resolves department managers as Operational (Tier B)", () => {
  // Storekeeper has inventory access and dashboard read
  const storekeeperCtx: DashboardRoleContext = {
    activeRole: "storekeeper",
    isAdmin: false,
    getAccessLevel: (mod) =>
      mod === "Dashboard & Executive KPIs" ? "read" : mod === "Inventory & Stock Adjustments" ? "write" : "none",
    canAccess: (mod) => mod === "Inventory & Stock Adjustments" || mod === "Dashboard & Executive KPIs",
  };
  assert.equal(resolveDashboardTier(storekeeperCtx), "operational");

  // Sales executive has CRM and Quotes access
  const salesCtx: DashboardRoleContext = {
    activeRole: "sales_executive",
    isAdmin: false,
    getAccessLevel: (mod) =>
      mod === "Dashboard & Executive KPIs" ? "read" : mod === "Sales CRM & Lead Pipeline" ? "write" : "none",
    canAccess: (mod) =>
      mod === "Sales CRM & Lead Pipeline" || mod === "Quotations & Estimates" || mod === "Dashboard & Executive KPIs",
  };
  assert.equal(resolveDashboardTier(salesCtx), "operational");
});

test("resolveDashboardTier: resolves ground staff / member with no management as Self-Service (Tier C)", () => {
  const staffCtx: DashboardRoleContext = {
    activeRole: "staff",
    isAdmin: false,
    getAccessLevel: (mod) => (mod === "Staff Attendance & Daily Entries" ? "read" : "none"),
    canAccess: (mod) => mod === "Staff Attendance & Daily Entries",
  };
  assert.equal(resolveDashboardTier(staffCtx), "self_service");

  const helperCtx: DashboardRoleContext = {
    activeRole: "Conti Helper",
    isAdmin: false,
    getAccessLevel: () => "none",
    canAccess: () => false,
  };
  assert.equal(resolveDashboardTier(helperCtx), "self_service");

  const memberCtx: DashboardRoleContext = {
    activeRole: "Member",
    isAdmin: false,
    getAccessLevel: () => "none",
    canAccess: () => false,
  };
  assert.equal(resolveDashboardTier(memberCtx), "self_service");
});

test("resolveDashboardVisibleSections: respects deep rules like hideProfitMargin and hideDailyRevenue", () => {
  // Operational manager with Accounting access BUT hideProfitMargin enabled
  const managerCtx: DashboardRoleContext = {
    activeRole: "manager",
    isAdmin: false,
    getAccessLevel: () => "write",
    canAccess: () => true,
    deepRules: {
      hideProfitMargin: true,
      hideDailyRevenue: true,
      hideCostPrice: true,
    },
  };

  const sections = resolveDashboardVisibleSections("operational", managerCtx);
  assert.equal(sections.canViewProfitAndMargin, false, "Profit margin must be hidden when deep rule is set");
  assert.equal(sections.canViewRevenue, false, "Revenue must be hidden when deep rule is set");
  assert.equal(sections.canViewCostPrice, false, "Cost price must be hidden when deep rule is set");
  assert.equal(sections.canViewExecutiveBrief, false, "Executive brief must be false for operational tier");
  assert.equal(sections.canViewInventory, true);
  assert.equal(sections.canViewCrm, true);
});

test("resolveDashboardVisibleSections: self_service tier hides all financial and inventory data", () => {
  const staffCtx: DashboardRoleContext = {
    activeRole: "staff",
    isAdmin: false,
    getAccessLevel: () => "none",
    canAccess: () => false,
  };

  const sections = resolveDashboardVisibleSections("self_service", staffCtx);
  assert.equal(sections.canViewExecutiveBrief, false);
  assert.equal(sections.canViewTeamPulse, false);
  assert.equal(sections.canViewRevenue, false);
  assert.equal(sections.canViewProfitAndMargin, false);
  assert.equal(sections.canViewCashbookAndBalances, false);
  assert.equal(sections.canViewInventory, false);
  assert.equal(sections.canViewSalesAndOrders, false);
  assert.equal(sections.canViewCrm, false);
  assert.equal(sections.canViewOperationsTasks, true); // own tasks
});
