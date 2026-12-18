"use client";

import { getClientIdToken } from "@/firebase";
import {
  cancelModuleAction,
  createModuleSubscriptionAction,
  startModuleTrialAction,
} from "@/app/actions/billing-actions";
import type { MarketplaceBillingCycle } from "@/lib/marketplace-catalog";

/** Browser side of platform billing: free trial, "Buy now" (Razorpay autopay checkout), turn off. */
export type BillingResult = { ok: true; pending?: boolean } | { ok: false; error: string };

const toResult = (res: { success: boolean; error?: string }): BillingResult =>
  res.success ? { ok: true } : { ok: false, error: res.error === "UNAUTHORIZED" ? "Only the owner or an admin can do this." : res.error || "Request failed." };

export async function startModuleTrial(businessId: string, moduleId: string): Promise<BillingResult> {
  return toResult(await startModuleTrialAction(await getClientIdToken(), businessId, moduleId));
}

export async function turnOffModule(businessId: string, moduleId: string): Promise<BillingResult> {
  return toResult(await cancelModuleAction(await getClientIdToken(), businessId, moduleId));
}

function loadCheckout(): Promise<void> {
  if ((window as any).Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load Razorpay checkout. Check your connection."));
    document.body.appendChild(s);
  });
}

/** Creates the autopay subscription on the server, then lets the user approve the mandate in Checkout. */
export async function buyModule(
  businessId: string,
  moduleId: string,
  cycle: MarketplaceBillingCycle,
  opts: { moduleName: string; email?: string | null; name?: string | null }
): Promise<BillingResult> {
  const res = await createModuleSubscriptionAction(await getClientIdToken(), businessId, moduleId, cycle);
  if (!res.success) return toResult(res);
  try {
    await loadCheckout();
  } catch (err: any) {
    return { ok: false, error: err.message };
  }
  return new Promise((resolve) => {
    const rzp = new (window as any).Razorpay({
      key: res.data.keyId,
      subscription_id: res.data.subscriptionId,
      name: "Biztrix AI",
      description: `${opts.moduleName} · ${cycle === "yearly" ? "yearly" : "monthly"} autopay`,
      prefill: { email: opts.email || undefined, name: opts.name || undefined },
      theme: { color: "#0C83B3" },
      handler: async (resp: Record<string, string>) => {
        const out = await fetch("/api/billing/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(resp),
        })
          .then((r) => r.json())
          .catch(() => null);
        // The webhook settles it anyway, so a slow verify is "pending", not a failure.
        resolve({ ok: true, pending: !out?.applied });
      },
      modal: { ondismiss: () => resolve({ ok: false, error: "Checkout closed before payment." }) },
    });
    rzp.open();
  });
}
