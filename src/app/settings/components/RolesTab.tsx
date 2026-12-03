"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Plus,
  X,
  Users,
  Check,
  Lock,
  ArrowRight,
  Info,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sliders,
  Table as TableIcon,
  ChevronDown,
  Percent,
  Sparkles,
  Eye,
  EyeOff,
  DollarSign,
  PhoneOff,
  FileSpreadsheet,
  Trash2,
  Package,
  Receipt,
  BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { SectionCard } from "@/components/ui/editorial";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { updateDocumentNonBlocking } from "@/firebase";
import { toast } from "@/hooks/use-toast";
import {
  getDynamicRoleOptions,
  DEFAULT_RBAC_MATRIX,
  isRbacRoleLocked,
  normalizeRoleKey,
  resolveAccessLevel,
  resolveEffectivePermission,
  updateRbacAccessLevel,
  RbacAccessLevel,
  RBAC_ACCESS_LEVELS,
  RbacMatrixStore,
  RbacDeepRules,
  RbacDeepRulesStore,
  resolveDeepRules,
  updateRbacDeepRule,
} from "@/lib/staff-payroll";
import { cn } from "@/lib/utils";
import { useRoleAccess } from "@/hooks/use-role-access";

interface RolesTabProps {
  business: any;
  businessRef: any;
  businessUsers: any[];
  isAdmin: boolean;
  isTrialExpired: boolean;
}

export function RolesTab({
  business,
  businessRef,
  businessUsers = [],
  isAdmin,
  isTrialExpired,
}: RolesTabProps) {
  const [newRoleName, setNewRoleName] = useState("");
  const [moduleSearch, setModuleSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [isResetting, setIsResetting] = useState(false);
  const [viewMode, setViewMode] = useState<"inspector" | "matrix">("inspector");
  const roleAccess = useRoleAccess();

  // Dynamic roles defined by user/system
  const dynamicRoles = useMemo(
    () => getDynamicRoleOptions(business?.staffRoles),
    [business?.staffRoles]
  );

  // Active role selected for Deep Inspector view (defaults to Staff or Manager)
  const [selectedRoleKey, setSelectedRoleKey] = useState<string>("staff");

  // Ensure selectedRoleKey remains valid if custom roles change
  const activeRoleName = useMemo(() => {
    const found = dynamicRoles.find(
      (r) => normalizeRoleKey(r) === selectedRoleKey
    );
    return found || dynamicRoles[0] || "Staff";
  }, [dynamicRoles, selectedRoleKey]);

  // Active role columns to render in matrix
  const roleColumns = useMemo(() => {
    return dynamicRoles.map((roleName) => {
      const key = normalizeRoleKey(roleName);
      return {
        key,
        label: roleName,
        isAdmin: key === "admin",
      };
    });
  }, [dynamicRoles]);

  // Member count per role
  const roleMemberCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const u of businessUsers || []) {
      const role = String(u.role || "Staff").trim();
      counts[role] = (counts[role] || 0) + 1;
    }
    return counts;
  }, [businessUsers]);

  // Saved custom matrix and deep rules from business document
  const savedMatrix = (business?.rbacMatrix || null) as RbacMatrixStore | null;
  const savedDeepRules = (business?.rbacDeepRules ||
    null) as RbacDeepRulesStore | null;

  const hasCustomOverrides = Boolean(
    (savedMatrix && Object.keys(savedMatrix).length > 0) ||
      (savedDeepRules && Object.keys(savedDeepRules).length > 0)
  );

  // Handle adding custom operational role
  const handleAddRole = () => {
    if (!isAdmin || isTrialExpired) return;
    const clean = newRoleName.trim();
    if (!clean || !businessRef) return;
    if (dynamicRoles.some((r) => r.toLowerCase() === clean.toLowerCase())) {
      toast({
        variant: "destructive",
        title: "Role already exists",
        description: `"${clean}" is already defined.`,
      });
      return;
    }
    updateDocumentNonBlocking(businessRef, {
      staffRoles: [...dynamicRoles, clean],
    });
    setNewRoleName("");
    setSelectedRoleKey(normalizeRoleKey(clean));
    toast({ title: "Role Added", description: `"${clean}" role created.` });
  };

  // Handle removing custom operational role
  const handleRemoveRole = (roleToRemove: string) => {
    if (!isAdmin || isTrialExpired || !businessRef) return;
    const count = roleMemberCounts[roleToRemove] || 0;
    if (count > 0) {
      toast({
        variant: "destructive",
        title: "Role currently assigned",
        description: `${count} team member${count === 1 ? " is" : "s are"} currently assigned to "${roleToRemove}". Reassign them before removing this role.`,
      });
      return;
    }
    const filtered = dynamicRoles.filter((r) => r !== roleToRemove);
    updateDocumentNonBlocking(businessRef, {
      staffRoles: filtered,
    });
    if (normalizeRoleKey(roleToRemove) === selectedRoleKey) {
      setSelectedRoleKey("staff");
    }
    toast({ title: "Role Removed", description: `"${roleToRemove}" removed.` });
  };

  // Handle setting 4-way access level
  const handleSetAccessLevel = (
    moduleName: string,
    roleKey: string,
    nextLevel: RbacAccessLevel,
    roleLabel: string
  ) => {
    if (!isAdmin || isTrialExpired || !businessRef) {
      toast({
        variant: "destructive",
        title: "Permission Denied",
        description:
          "Only business owners or administrators can edit operational role access.",
      });
      return;
    }

    if (isRbacRoleLocked(moduleName, roleKey)) {
      toast({
        title: "Admin Lockout Protection",
        description:
          "Admin must retain permanent full access to this module to prevent business lockout.",
      });
      return;
    }

    const nextMatrix = updateRbacAccessLevel(
      savedMatrix,
      moduleName,
      roleKey,
      nextLevel
    );

    updateDocumentNonBlocking(businessRef, {
      rbacMatrix: nextMatrix,
    });

    const levelMeta = RBAC_ACCESS_LEVELS[nextLevel];
    toast({
      title: `${levelMeta.badgeEmoji} ${levelMeta.label}`,
      description: `${roleLabel} for "${moduleName}" is now ${levelMeta.label} (${levelMeta.hindiLabel}).`,
    });
  };

  // Handle toggling deep action switch
  const handleToggleDeepRule = <K extends keyof RbacDeepRules>(
    roleKey: string,
    ruleKey: K,
    ruleValue: RbacDeepRules[K],
    ruleLabel: string
  ) => {
    if (!isAdmin || isTrialExpired || !businessRef) {
      toast({
        variant: "destructive",
        title: "Permission Denied",
        description:
          "Only business owners or administrators can edit deep operational controls.",
      });
      return;
    }

    const nextDeepRules = updateRbacDeepRule(
      savedDeepRules,
      roleKey,
      ruleKey,
      ruleValue
    );

    updateDocumentNonBlocking(businessRef, {
      rbacDeepRules: nextDeepRules,
    });

    toast({
      title: "Deep Rule Updated",
      description: `"${ruleLabel}" for ${activeRoleName} updated to ${String(ruleValue)}.`,
    });
  };

  // Handle reset to default system matrix & deep rules
  const handleResetDefaults = () => {
    if (!isAdmin || isTrialExpired || !businessRef) return;
    setIsResetting(true);
    updateDocumentNonBlocking(businessRef, {
      rbacMatrix: null,
      rbacDeepRules: null,
    });
    setTimeout(() => {
      setIsResetting(false);
      toast({
        title: "Reset to Default Policy",
        description:
          "All role operational permissions and deep rules have been restored to Biztrix default settings.",
      });
    }, 200);
  };

  // Filter modules by search and category
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const rule of DEFAULT_RBAC_MATRIX) {
      if (rule.category) set.add(rule.category);
    }
    return ["all", ...Array.from(set)];
  }, []);

  const filteredRules = useMemo(() => {
    const q = moduleSearch.toLowerCase().trim();
    return DEFAULT_RBAC_MATRIX.filter((rule) => {
      const matchesCategory =
        selectedCategory === "all" || rule.category === selectedCategory;
      const matchesQuery =
        !q ||
        rule.module.toLowerCase().includes(q) ||
        (rule.description && rule.description.toLowerCase().includes(q)) ||
        (rule.category && rule.category.toLowerCase().includes(q));
      return matchesCategory && matchesQuery;
    });
  }, [moduleSearch, selectedCategory]);

  // Current active role deep rules
  const activeDeepRules = useMemo(() => {
    return resolveDeepRules(savedDeepRules, selectedRoleKey);
  }, [savedDeepRules, selectedRoleKey]);

  return (
    <div className="space-y-6 text-left">
      {/* Banner linking to Team Directory */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-white border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-indigo-950">
              Manage Team Members & WhatsApp Invites
            </h4>
            <p className="text-xs text-indigo-800 mt-0.5 leading-relaxed">
              Looking to invite staff, export/import CSVs, or send WhatsApp onboarding links? Member
              directory has its own dedicated page.
            </p>
          </div>
        </div>
        <Button
          asChild
          className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Link href="/team">
            Open Team Directory <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>

      {/* Role Definitions Section */}
      <SectionCard
        title="Workspace Role Definitions"
        description="Define custom operational roles for your team. Roles define title badges, payroll records, and system access boundaries."
      >
        <div className="space-y-4">
          <div className="flex gap-2 max-w-md">
            <Input
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAddRole()}
              placeholder="e.g. Supervisor, Cashier, Field Agent"
              disabled={!isAdmin || isTrialExpired}
              className="h-10 rounded-xl bg-white border border-slate-300 text-slate-900 shadow-sm text-sm placeholder:text-slate-400 focus:border-slate-900 focus:ring-1 focus:ring-slate-900 focus-visible:border-slate-900 focus-visible:ring-1 focus-visible:ring-slate-900 focus-visible:outline-none transition-all disabled:opacity-50 disabled:bg-slate-50 disabled:border-slate-200"
            />
            <Button
              type="button"
              disabled={!newRoleName.trim() || !isAdmin || isTrialExpired}
              onClick={handleAddRole}
              className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Add Role
            </Button>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            {dynamicRoles.map((r: string) => {
              const assignedCount = roleMemberCounts[r] || 0;
              const isDefaultProtected = [
                "Admin",
                "Manager",
                "Staff",
                "Accountant",
                "Storekeeper",
              ].includes(r);
              const rKey = normalizeRoleKey(r);
              const isSelected = selectedRoleKey === rKey;

              return (
                <div
                  key={r}
                  onClick={() => setSelectedRoleKey(rKey)}
                  className={cn(
                    "inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-all shadow-xs",
                    isSelected
                      ? "bg-slate-900 text-white border-slate-900 ring-2 ring-slate-900/20"
                      : "bg-white text-slate-800 border-slate-200 hover:bg-slate-50 hover:border-slate-300"
                  )}
                >
                  <span className="font-semibold">{r}</span>
                  <span
                    className={cn(
                      "text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md",
                      isSelected
                        ? "bg-slate-800 text-slate-200"
                        : "bg-slate-100 text-slate-500"
                    )}
                  >
                    {assignedCount}
                  </span>
                  {!isDefaultProtected && isAdmin && !isTrialExpired && (
                    <button
                      type="button"
                      aria-label={`Remove ${r} role`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveRole(r);
                      }}
                      className={cn(
                        "transition-colors ml-0.5",
                        isSelected
                          ? "text-slate-400 hover:text-rose-300"
                          : "text-slate-400 hover:text-rose-600"
                      )}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </SectionCard>

      {/* Role-Based Access Control (RBAC) with 4-Way Selector & Deep Rules */}
      <SectionCard
        title="Role-Wise Operational Access & Deep Controls"
        description="Har module ke samne 4-way access selector (🔴 No Access, 🔵 Read Only, 🟢 Read & Write, 🟣 Full Access) aur deep action switches se poora control rakhein."
        headerRight={
          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Toggle */}
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80">
              <button
                type="button"
                onClick={() => setViewMode("inspector")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
                  viewMode === "inspector"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>Deep Inspector</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("matrix")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
                  viewMode === "matrix"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <TableIcon className="h-3.5 w-3.5" />
                <span>All-Roles Matrix</span>
              </button>
            </div>

            {hasCustomOverrides && (
              <Badge
                variant="outline"
                className="bg-indigo-50 text-indigo-700 border-indigo-200 text-[11px] font-medium px-2 py-0.5"
              >
                Custom Active
              </Badge>
            )}

            {hasCustomOverrides && isAdmin && !isTrialExpired && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isResetting}
                onClick={handleResetDefaults}
                className="h-8 px-2.5 rounded-lg border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                Reset Defaults
              </Button>
            )}
          </div>
        }
        bodyClassName="p-0"
      >
        {/* Controls Toolbar: Role Pills + Search + Category Filter */}
        <div className="p-3.5 sm:p-4 bg-slate-50/70 border-b border-slate-200 space-y-3">
          {/* Role Quick Selector Bar */}
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide py-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1 shrink-0">
                Active Role:
              </span>
              {dynamicRoles.map((r) => {
                const rKey = normalizeRoleKey(r);
                const isSelected = selectedRoleKey === rKey;
                const isSuper = rKey === "admin";

                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setSelectedRoleKey(rKey)}
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5",
                      isSelected
                        ? "bg-slate-900 text-white shadow-xs scale-[1.02]"
                        : "bg-white border border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                    )}
                  >
                    <span>{r}</span>
                    {isSuper && (
                      <span className="text-[10px] text-amber-400 font-mono">
                        👑
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Quick Helper Badge & Test Mode Button */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Info className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                <span>
                  Configuring for <strong className="text-slate-800">{activeRoleName}</strong>
                </span>
              </div>

              <Button
                type="button"
                size="sm"
                onClick={() => {
                  if (roleAccess.isSimulating && roleAccess.activeRole === selectedRoleKey) {
                    roleAccess.stopSimulation();
                    toast({
                      title: "Test Mode Exited",
                      description: "Returned to standard administrator view.",
                    });
                  } else {
                    roleAccess.startSimulation(selectedRoleKey);
                    toast({
                      title: `Testing as "${activeRoleName}" Active!`,
                      description: `Role policies and deep controls for "${activeRoleName}" are now live in your browser. Open Billing, Inventory, Customers or Cashbook to test!`,
                    });
                  }
                }}
                className={cn(
                  "h-7 px-2.5 rounded-lg text-xs font-bold gap-1.5 transition-all shadow-xs",
                  roleAccess.isSimulating && roleAccess.activeRole === selectedRoleKey
                    ? "bg-amber-500 text-slate-950 hover:bg-amber-400 border border-amber-600"
                    : "bg-slate-900 text-white hover:bg-slate-800"
                )}
              >
                <Eye className="h-3.5 w-3.5" />
                {roleAccess.isSimulating && roleAccess.activeRole === selectedRoleKey
                  ? `Active Test: "${activeRoleName}" (Click to Exit)`
                  : `Test "${activeRoleName}" in App`}
              </Button>
            </div>
          </div>

          {/* Search & Category Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={moduleSearch}
                onChange={(e) => setModuleSearch(e.target.value)}
                placeholder="Search business modules..."
                className="pl-8 h-8 rounded-lg bg-white border-slate-200 text-xs"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
              <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400 shrink-0 mr-1" />
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap",
                    selectedCategory === cat
                      ? "bg-slate-900 text-white shadow-xs"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  )}
                >
                  {cat === "all" ? "All Modules" : cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* VIEW 1: ROLE DEEP INSPECTOR (CARDS + 4-WAY BADGES + DEEP RULES) */}
        {viewMode === "inspector" && (
          <div className="divide-y divide-slate-100 p-3 sm:p-5 space-y-4">
            {filteredRules.length === 0 ? (
              <div className="py-12 text-center text-slate-500 text-xs">
                No modules match &quot;{moduleSearch}&quot;
              </div>
            ) : (
              filteredRules.map((rule) => {
                const currentLevel = resolveAccessLevel(
                  savedMatrix,
                  rule.module,
                  selectedRoleKey
                );
                const isLocked = isRbacRoleLocked(rule.module, selectedRoleKey);
                const isDisabled = isLocked || !isAdmin || isTrialExpired;

                // Identify deep control types relevant for this module
                const isBillingModule = rule.module.includes("Billing");
                const isInventoryModule = rule.module.includes("Inventory");
                const isCustomerModule = rule.module.includes("Customer");
                const isCashbookModule =
                  rule.module.includes("Attendance") ||
                  rule.module.includes("Accounting");

                const hasDeepControls =
                  currentLevel !== "none" &&
                  (isBillingModule ||
                    isInventoryModule ||
                    isCustomerModule ||
                    isCashbookModule);

                return (
                  <div
                    key={rule.module}
                    className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-all shadow-xs space-y-3.5"
                  >
                    {/* Top Row: Module Info + 4-Way Access Selector */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
                      <div className="space-y-1 max-w-xl">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">
                            {rule.module}
                          </span>
                          {rule.category && (
                            <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-bold">
                              {rule.category}
                            </span>
                          )}
                          {isLocked && (
                            <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                              <Lock className="h-3 w-3" /> Admin Protected
                            </span>
                          )}
                        </div>
                        {rule.description && (
                          <p className="text-xs text-slate-500 leading-relaxed">
                            {rule.description}
                          </p>
                        )}
                      </div>

                      {/* 4-Way Selector Badges Group */}
                      <div className="shrink-0">
                        {isLocked ? (
                          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-800 text-xs font-semibold">
                            <span>🟣 Full Access</span>
                            <span className="text-[10px] text-purple-600 bg-white px-1.5 py-0.5 rounded border border-purple-200">
                              Locked
                            </span>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100/90 rounded-xl border border-slate-200">
                            {(["none", "read", "write", "full"] as const).map(
                              (lvl) => {
                                const meta = RBAC_ACCESS_LEVELS[lvl];
                                const isCurrent = currentLevel === lvl;

                                return (
                                  <button
                                    key={lvl}
                                    type="button"
                                    disabled={isDisabled}
                                    onClick={() =>
                                      handleSetAccessLevel(
                                        rule.module,
                                        selectedRoleKey,
                                        lvl,
                                        activeRoleName
                                      )
                                    }
                                    title={`${meta.label}: ${meta.hindiLabel}\n${meta.description}`}
                                    className={cn(
                                      "flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all select-none cursor-pointer",
                                      isCurrent
                                        ? meta.activeClass
                                        : "text-slate-600 hover:text-slate-900 hover:bg-white/70",
                                      isDisabled &&
                                        "opacity-50 cursor-not-allowed hover:bg-transparent"
                                    )}
                                  >
                                    <span className="text-xs leading-none">
                                      {meta.badgeEmoji}
                                    </span>
                                    <span className="whitespace-nowrap">
                                      {meta.label}
                                    </span>
                                  </button>
                                );
                              }
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Sub-Panel: Style Deep Action Controls */}
                    {hasDeepControls && (
                      <div className="mt-2 rounded-xl bg-slate-50/80 border border-slate-200 p-3.5 space-y-3">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                          <div className="flex items-center gap-2">
                            <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
                            <span className="text-xs font-bold text-slate-800">
                              Deep Action Controls for {activeRoleName}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-500 font-medium">
                            Granular switches for fraud prevention & privacy
                          </span>
                        </div>

                        {/* Deep Controls for Billing */}
                        {isBillingModule && (
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                            {/* Allow Discount */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Allow Discounts (छूट देने की अनुमति)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Can apply order discount at POS counter
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.canApplyDiscount}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "canApplyDiscount",
                                    val,
                                    "Allow Discounts"
                                  )
                                }
                              />
                            </div>

                            {/* Max Discount % Cap */}
                            <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-slate-900">
                                  Max Discount Cap % (अधिकतम छूट सीमा)
                                </span>
                                <span className="font-mono font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded text-[11px]">
                                  {activeDeepRules.maxDiscountPercent}%
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {[0, 5, 10, 15, 25, 50, 100].map((pct) => (
                                  <button
                                    key={pct}
                                    type="button"
                                    disabled={!isAdmin || isTrialExpired}
                                    onClick={() =>
                                      handleToggleDeepRule(
                                        selectedRoleKey,
                                        "maxDiscountPercent",
                                        pct,
                                        "Max Discount Cap"
                                      )
                                    }
                                    className={cn(
                                      "px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors",
                                      activeDeepRules.maxDiscountPercent === pct
                                        ? "bg-indigo-600 text-white"
                                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                    )}
                                  >
                                    {pct}%
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Allow Price Override */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Price Override (रेट बदलने की अनुमति)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Can modify unit selling price during checkout
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.canEditPrice}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "canEditPrice",
                                    val,
                                    "Price Override"
                                  )
                                }
                              />
                            </div>

                            {/* Allow Freebies/Gifted */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Allow Free/Gifted Items (फ्री आइटम)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Can issue promotional free samples or gifts
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.canGiveFreebie}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "canGiveFreebie",
                                    val,
                                    "Allow Free Items"
                                  )
                                }
                              />
                            </div>

                            {/* Allow Void Bill */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Allow Void Bill (बिल रद्द करने की अनुमति)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Can cancel printed bills or void invoices
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.canVoidBill}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "canVoidBill",
                                    val,
                                    "Void Bill"
                                  )
                                }
                              />
                            </div>

                            {/* Allow Udhaar Billing */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Allow Udhaar Billing (उधार बिलिंग)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Can checkout unpaid orders as customer credit
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.canAllowUdhaar}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "canAllowUdhaar",
                                    val,
                                    "Allow Udhaar"
                                  )
                                }
                              />
                            </div>
                          </div>
                        )}

                        {/* Deep Controls for Inventory */}
                        {isInventoryModule && (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                            {/* Hide Cost Price */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Hide Cost Price (खरीद मूल्य छुपाएं)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Hide supplier buy rates & profit margins
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.hideCostPrice}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "hideCostPrice",
                                    val,
                                    "Hide Cost Price"
                                  )
                                }
                              />
                            </div>

                            {/* Allow Adjust Stock */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Adjust Stock (स्टॉक सुधार की अनुमति)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Can manually correct stock counts
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.canAdjustStock}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "canAdjustStock",
                                    val,
                                    "Adjust Stock"
                                  )
                                }
                              />
                            </div>

                            {/* Allow Record Wastage */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Record Wastage (नुकसान दर्ज करें)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Can log expired or damaged stock entries
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.canRecordWastage}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "canRecordWastage",
                                    val,
                                    "Record Wastage"
                                  )
                                }
                              />
                            </div>
                          </div>
                        )}

                        {/* Deep Controls for Customer Directory */}
                        {isCustomerModule && (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                            {/* Mask Customer Phone */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Mask Phone (फोन नंबर छुपाएं)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Protect customer numbers (e.g. 98765*****)
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.maskCustomerPhone}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "maskCustomerPhone",
                                    val,
                                    "Mask Customer Phone"
                                  )
                                }
                              />
                            </div>

                            {/* Restrict Customer Export */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Disable CSV Export (डेटा डाउनलोड बंद)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Stop bulk exporting client directory to CSV
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.restrictCustomerExport}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "restrictCustomerExport",
                                    val,
                                    "Disable CSV Export"
                                  )
                                }
                              />
                            </div>

                            {/* Allow Waiving Udhaar */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Waive Udhaar (उधार माफ़ करने की अनुमति)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Can write-off balance or grant bad-debt waiver
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.canWaiveUdhaar}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "canWaiveUdhaar",
                                    val,
                                    "Waive Udhaar"
                                  )
                                }
                              />
                            </div>
                          </div>
                        )}

                        {/* Deep Controls for Cashbook & Accounting */}
                        {isCashbookModule && (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                            {/* Hide Daily Revenue */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Hide Revenue (दिन का गल्ला छुपाएं)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Hide total net cash in hand from staff
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.hideDailyRevenue}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "hideDailyRevenue",
                                    val,
                                    "Hide Daily Revenue"
                                  )
                                }
                              />
                            </div>

                            {/* Hide Profit Margin */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Hide Profit (मुनाफ़ा और मार्जिन छुपाएं)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Mask business profitability figures
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.hideProfitMargin}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "hideProfitMargin",
                                    val,
                                    "Hide Profit Margin"
                                  )
                                }
                              />
                            </div>

                            {/* Prevent Cashbook Delete */}
                            <div className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-lg border border-slate-200">
                              <div>
                                <span className="font-semibold text-slate-900 block">
                                  Prevent Delete (कैशबुक डिलीट बंद)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Block deleting cash transactions
                                </span>
                              </div>
                              <Switch
                                checked={activeDeepRules.restrictCashbookDelete}
                                disabled={!isAdmin || isTrialExpired}
                                onCheckedChange={(val) =>
                                  handleToggleDeepRule(
                                    selectedRoleKey,
                                    "restrictCashbookDelete",
                                    val,
                                    "Prevent Cashbook Delete"
                                  )
                                }
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* VIEW 2: ALL-ROLES MASTER MATRIX (TABLE GRID) */}
        {viewMode === "matrix" && (
          <div className="overflow-x-auto scrollbar-hide">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                  <th className="py-3.5 px-4 sm:px-6 min-w-[240px] sticky left-0 bg-slate-50 z-20 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">
                    Business Module
                  </th>
                  {roleColumns.map((col) => (
                    <th
                      key={col.key}
                      className="py-3 px-3 text-center whitespace-nowrap min-w-[140px]"
                    >
                      <div className="flex flex-col items-center">
                        <span className="text-slate-900 font-bold">
                          {col.label}
                        </span>
                        <div className="flex items-center gap-1 mt-0.5">
                          {col.isAdmin ? (
                            <span className="text-[10px] text-amber-600 font-medium">
                              👑 Super Admin
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedRoleKey(col.key);
                                setViewMode("inspector");
                              }}
                              className="text-[10px] text-indigo-600 hover:text-indigo-800 hover:underline"
                            >
                              Inspect Deep Rules →
                            </button>
                          )}
                        </div>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredRules.length === 0 ? (
                  <tr>
                    <td
                      colSpan={roleColumns.length + 1}
                      className="py-8 text-center text-slate-500 text-xs"
                    >
                      No modules match &quot;{moduleSearch}&quot;
                    </td>
                  </tr>
                ) : (
                  filteredRules.map((rule) => (
                    <tr
                      key={rule.module}
                      className="group hover:bg-slate-50/60 transition-colors"
                    >
                      <td className="py-3 px-4 sm:px-6 sticky left-0 bg-white group-hover:bg-slate-50/90 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)] transition-colors">
                        <div className="flex items-start gap-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-slate-900">
                                {rule.module}
                              </span>
                              {rule.category && (
                                <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-semibold">
                                  {rule.category}
                                </span>
                              )}
                            </div>
                            {rule.description && (
                              <p className="text-[11px] text-slate-500 leading-normal line-clamp-1">
                                {rule.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      {roleColumns.map((col) => {
                        const currentLevel = resolveAccessLevel(
                          savedMatrix,
                          rule.module,
                          col.key
                        );
                        const isLocked = isRbacRoleLocked(rule.module, col.key);
                        const isDisabled =
                          isLocked || !isAdmin || isTrialExpired;
                        const meta = RBAC_ACCESS_LEVELS[currentLevel];

                        return (
                          <td key={col.key} className="py-2.5 px-3 text-center">
                            {isLocked ? (
                              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-100/80 text-purple-800 text-[11px] font-semibold">
                                <span>🟣</span>
                                <span>Full</span>
                                <Lock className="h-3 w-3 ml-0.5 text-purple-600" />
                              </div>
                            ) : (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <button
                                    type="button"
                                    disabled={isDisabled}
                                    className={cn(
                                      "inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-all shadow-2xs hover:scale-105 active:scale-95",
                                      meta.badgeClass,
                                      isDisabled &&
                                        "opacity-50 cursor-not-allowed hover:scale-100"
                                    )}
                                  >
                                    <span>{meta.badgeEmoji}</span>
                                    <span>{meta.label}</span>
                                    <ChevronDown className="h-3 w-3 opacity-60 ml-0.5" />
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  align="center"
                                  className="w-48 p-1 rounded-xl shadow-lg border-slate-200"
                                >
                                  {(
                                    ["none", "read", "write", "full"] as const
                                  ).map((lvl) => {
                                    const optMeta = RBAC_ACCESS_LEVELS[lvl];
                                    const isSelected = currentLevel === lvl;

                                    return (
                                      <DropdownMenuItem
                                        key={lvl}
                                        onClick={() =>
                                          handleSetAccessLevel(
                                            rule.module,
                                            col.key,
                                            lvl,
                                            col.label
                                          )
                                        }
                                        className={cn(
                                          "flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer",
                                          isSelected
                                            ? "bg-slate-100 text-slate-900 font-semibold"
                                            : "text-slate-700 hover:bg-slate-50"
                                        )}
                                      >
                                        <div className="flex items-center gap-2">
                                          <span>{optMeta.badgeEmoji}</span>
                                          <div>
                                            <span>{optMeta.label}</span>
                                            <span className="text-[10px] text-slate-400 block font-normal">
                                              {optMeta.hindiLabel}
                                            </span>
                                          </div>
                                        </div>
                                        {isSelected && (
                                          <Check className="h-3.5 w-3.5 text-slate-900 stroke-[2.5]" />
                                        )}
                                      </DropdownMenuItem>
                                    );
                                  })}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Matrix Legend & Guidance Bar */}
        <div className="p-3 sm:p-4 bg-slate-50/70 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-3">
            {(["none", "read", "write", "full"] as const).map((lvl) => {
              const meta = RBAC_ACCESS_LEVELS[lvl];
              return (
                <div key={lvl} className="inline-flex items-center gap-1.5">
                  <span className="text-sm">{meta.badgeEmoji}</span>
                  <span className="text-slate-800 font-semibold">
                    {meta.label}
                  </span>
                  <span className="text-[10px] text-slate-400 font-normal">
                    ({meta.hindiLabel})
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-1 text-[11px] text-slate-500">
            <Info className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
            <span>Changes auto-save instantly to your business policy.</span>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
