import { MARKETPLACE_META } from "@/lib/marketplace-catalog";

/** What unlocks a nav item or route. Empty = core (always available). */
export interface ModuleRequirement {
  suiteId?: string;
  addonId?: string;
  altAddonId?: string;
}

/**
 * Same rule the sidebar has always used, plus the catalog's own "included in suites"
 * list (the rule the server already uses for WhatsApp), so a suite unlocks every module it sells.
 */
export function isModuleUnlocked(
  activeAddonIds: string[],
  businessStatus: string | undefined,
  req: ModuleRequirement
): boolean {
  const { suiteId, addonId, altAddonId } = req;
  if (!suiteId && !addonId && !altAddonId) return true;
  const has = (id?: string) => Boolean(id) && activeAddonIds.includes(id as string);
  if (has("suite_enterprise") || (businessStatus || "").toLowerCase() === "pro") return true;
  if (has(suiteId) || has(addonId) || has(altAddonId)) return true;

  const combo =
    (has("suite_ecommerce") &&
      (suiteId === "suite_growth" || ["feat_store", "feat_whatsapp", "feat_marketing_roi", "feat_scan"].includes(addonId || ""))) ||
    (has("suite_operations") && ["feat_staff", "feat_tasks", "feat_payments"].includes(addonId || "")) ||
    (has("suite_finance") && ["feat_accounting", "feat_eway_gst", "feat_billing_pro", "feat_scan"].includes(addonId || ""));
  if (combo) return true;

  return [addonId, altAddonId].some((id) =>
    (id && MARKETPLACE_META[id]?.includedInSuites || []).some((s) => activeAddonIds.includes(s))
  );
}

/** Paid workspace routes. Longest prefix wins; an entry with no ids marks a core page inside a paid area. */
const PAID_ROUTES: Array<ModuleRequirement & { prefix: string; moduleId: string }> = [
  { prefix: "/accounting", moduleId: "feat_accounting", suiteId: "suite_backoffice", addonId: "feat_accounting" },
  { prefix: "/accounting/gst", moduleId: "" },
  { prefix: "/payment-requests", moduleId: "feat_payments", suiteId: "suite_backoffice", addonId: "feat_payments" },
  { prefix: "/projects", moduleId: "feat_projects", suiteId: "suite_backoffice", addonId: "feat_projects" },
  { prefix: "/staff", moduleId: "feat_staff", suiteId: "suite_backoffice", addonId: "feat_staff" },
  { prefix: "/notes", moduleId: "feat_tasks", suiteId: "suite_backoffice", addonId: "feat_tasks" },
  { prefix: "/ai-insights", moduleId: "feat_intelligence", suiteId: "suite_intelligence", addonId: "feat_intelligence" },
  { prefix: "/marketing", moduleId: "feat_marketing_roi", suiteId: "suite_growth", addonId: "feat_marketing_roi" },
  { prefix: "/whatsapp-automation", moduleId: "feat_whatsapp", suiteId: "suite_growth", addonId: "feat_whatsapp" },
  { prefix: "/whatsapp-automation/chat", moduleId: "suite_growth", suiteId: "suite_growth" },
  { prefix: "/whatsapp-automation/contacts", moduleId: "suite_growth", suiteId: "suite_growth" },
  { prefix: "/whatsapp-automation/config", moduleId: "suite_growth", suiteId: "suite_growth" },
  { prefix: "/whatsapp-automation/campaigns", moduleId: "feat_meta", suiteId: "suite_growth", addonId: "feat_meta" },
  { prefix: "/settings/whatsapp-templates", moduleId: "suite_growth", suiteId: "suite_growth" },
  { prefix: "/website", moduleId: "feat_store", addonId: "feat_store" },
  { prefix: "/properties", moduleId: "feat_re_catalog", suiteId: "suite_property", addonId: "feat_re_catalog", altAddonId: "feat_realestate_catalog" },
  { prefix: "/properties/leads", moduleId: "suite_property", suiteId: "suite_property" },
  { prefix: "/properties/rewards", moduleId: "suite_property", suiteId: "suite_property" },
  { prefix: "/loyalty", moduleId: "suite_loyalty", suiteId: "suite_loyalty" },
  { prefix: "/solar", moduleId: "suite_solar", suiteId: "suite_solar" },
  { prefix: "/support", moduleId: "suite_support", suiteId: "suite_support" },
  { prefix: "/complaints", moduleId: "suite_support", suiteId: "suite_support" },
  { prefix: "/feedback", moduleId: "feat_feedback", addonId: "feat_feedback" },
  { prefix: "/inventory/scanner", moduleId: "feat_scan", suiteId: "suite_intelligence", addonId: "feat_scan" },
];

/** The paid module a workspace route belongs to, or null for core pages. Public portals are handled before this runs. */
export function paidModuleForRoute(pathname: string | null | undefined): (ModuleRequirement & { moduleId: string }) | null {
  if (!pathname) return null;
  let best: (typeof PAID_ROUTES)[number] | null = null;
  for (const r of PAID_ROUTES) {
    if ((pathname === r.prefix || pathname.startsWith(`${r.prefix}/`)) && (!best || r.prefix.length > best.prefix.length)) {
      best = r;
    }
  }
  return best && best.moduleId ? best : null;
}
