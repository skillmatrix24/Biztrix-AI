export interface CashbookTypeConfig {
  name: string;
  impact: 'increase' | 'decrease' | 'none';
  color?: string;
  stockImpact?: 'increase' | 'decrease' | 'none';
}

export const DEFAULT_CASHBOOK_TYPES: CashbookTypeConfig[] = [
  {
    name: "Credit",
    impact: "increase",
    color: JSON.stringify({
      name: "Emerald",
      badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
      dot: "bg-emerald-500",
      border: "border-l-emerald-500",
    }),
    stockImpact: "decrease",
  },
  {
    name: "Debit",
    impact: "decrease",
    color: JSON.stringify({
      name: "Rose",
      badge: "bg-rose-50 text-rose-700 border-rose-200",
      dot: "bg-rose-500",
      border: "border-l-rose-500",
    }),
    stockImpact: "increase",
  },
  {
    name: "NC",
    impact: "decrease",
    color: JSON.stringify({
      name: "Amber",
      badge: "bg-amber-50 text-amber-700 border-amber-200",
      dot: "bg-amber-500",
      border: "border-l-amber-500",
    }),
    stockImpact: "decrease",
  },
  {
    name: "Due",
    impact: "decrease",
    color: JSON.stringify({
      name: "Indigo",
      badge: "bg-blue-50 text-blue-700 border-blue-200",
      dot: "bg-blue-500",
      border: "border-l-blue-500",
    }),
    stockImpact: "none",
  },
];

/**
 * Resolves cashbook types for any tenant:
 * Guarantees Credit (increase), Debit (decrease), NC (decrease), and Due (decrease)
 * are present as defaults for all tenants, while seamlessly preserving any custom
 * types the tenant has configured.
 */
export function resolveTenantCashbookTypes(rawTypes?: any[]): CashbookTypeConfig[] {
  if (!rawTypes || !Array.isArray(rawTypes) || rawTypes.length === 0) {
    return [...DEFAULT_CASHBOOK_TYPES];
  }

  // Normalize existing items into CashbookTypeConfig objects
  const normalized: CashbookTypeConfig[] = rawTypes.map((t) => {
    if (typeof t === "string") {
      const matchDefault = DEFAULT_CASHBOOK_TYPES.find(
        (d) => d.name.toLowerCase() === t.toLowerCase()
      );
      if (matchDefault) {
        return { ...matchDefault };
      }
      return {
        name: t,
        impact: "none",
      };
    }
    // Object item: ensure impact and stockImpact fallback
    const matchDefault = DEFAULT_CASHBOOK_TYPES.find(
      (d) => d.name.toLowerCase() === (t.name || "").toLowerCase()
    );
    return {
      name: t.name || "Custom",
      impact: t.impact || matchDefault?.impact || "none",
      color: t.color || matchDefault?.color,
      stockImpact: t.stockImpact || matchDefault?.stockImpact || "none",
    };
  });

  // Ensure all 4 defaults (Credit, Debit, NC, Due) are present in the list
  const result = [...normalized];
  for (const def of DEFAULT_CASHBOOK_TYPES) {
    const exists = result.some(
      (item) => item.name.toLowerCase() === def.name.toLowerCase()
    );
    if (!exists) {
      result.push({ ...def });
    }
  }

  return result;
}

/**
 * Determines whether a given transaction entry type or category represents
 * a Debit/Purchase transaction where "Purchased By (स्टाफ/खरीददार)" should be displayed.
 */
export function isDebitOrPurchaseEntry(
  type: string,
  category?: string,
  cashbookTypes?: any[]
): boolean {
  const lcType = (type || "").trim().toLowerCase();
  const lcCat = (category || "").trim().toLowerCase();

  if (lcType === "debit" || lcCat === "purchase" || lcType.includes("purchase")) {
    return true;
  }

  // Also match any custom debit/expense types configured by the user
  if (cashbookTypes && Array.isArray(cashbookTypes)) {
    const match = cashbookTypes.find((ct) => {
      const name = typeof ct === "string" ? ct : ct?.name;
      return (name || "").toLowerCase() === lcType;
    });
    if (match && typeof match !== "string" && match.impact === "decrease") {
      // If it's a decrease type other than credit/nc/due, or specifically marked debit/purchase
      if (lcType === "debit" || lcType.includes("debit") || lcType.includes("purchase")) {
        return true;
      }
    }
  }

  return false;
}
